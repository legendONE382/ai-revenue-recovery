import "server-only";
import { and, asc, desc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentExecutionLogs, agentTasks } from "@/db/schema";
import { withTimeout } from "./queue";
import { runWorker, scheduleRecurring } from "./worker";

const LEASE_KEY = "worker:lease";
const DEFAULT_LEASE_SEC = 10;

/**
 * Cross-instance lease backed by Postgres, so opportunistic runs never stampede.
 * Returns true only for the caller that acquired the lease.
 */
export async function tryAcquireLease(key: string, ttlSec = DEFAULT_LEASE_SEC): Promise<boolean> {
  const res = await db.execute<{ key: string }>(sql`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update
      set window_start = now(), count = rate_limits.count + 1
      where rate_limits.window_start < now() - make_interval(secs => ${ttlSec})
    returning key`);
  return res.rows.length > 0;
}

export type WorkerRun = { ran: boolean; processed: number; failed: number; deferred: number; error?: string };

export async function recordHeartbeat(status: "ok" | "error", output: Record<string, unknown>) {
  await db.insert(agentExecutionLogs).values({
    workspaceId: null,
    agent: "system:scheduler",
    status,
    output,
    durationMs: typeof output.durationMs === "number" ? Math.round(output.durationMs) : null,
  });
}

export async function lastHeartbeat(): Promise<Date | null> {
  const [row] = await db
    .select({ at: agentExecutionLogs.createdAt })
    .from(agentExecutionLogs)
    .where(eq(agentExecutionLogs.agent, "system:scheduler"))
    .orderBy(desc(agentExecutionLogs.createdAt))
    .limit(1);
  return row?.at ?? null;
}

/**
 * Opportunistic background work. Safe to call from any request: lease-guarded, bounded by
 * `budgetMs`, and never throws. Keeps the pipeline moving on serverless hosts where the
 * scheduler is missing, delayed, or capped.
 */
export async function kickWorker(opts: { budgetMs?: number; schedule?: boolean; key?: string; ttlSec?: number } = {}): Promise<WorkerRun> {
  const key = opts.key ?? LEASE_KEY;
  if (!(await tryAcquireLease(key, opts.ttlSec ?? DEFAULT_LEASE_SEC))) return { ran: false, processed: 0, failed: 0, deferred: 0 };
  const started = Date.now();
  try {
    if (opts.schedule !== false) {
      // Scheduling is best-effort; never let it eat the worker's slice.
      try {
        await withTimeout(scheduleRecurring(), 2_000, "scheduleRecurring");
      } catch (e) {
        console.warn("[worker] scheduleRecurring:", e instanceof Error ? e.message : e);
      }
    }
    const result = await runWorker({ budgetMs: opts.budgetMs ?? 5_000 });
    await recordHeartbeat("ok", { ...result, source: opts.schedule === false ? "kick" : "kick+schedule", durationMs: Date.now() - started });
    return { ran: true, ...result };
  } catch (e) {
    const error = e instanceof Error ? e.message : "worker failed";
    console.error("[worker] run failed:", error);
    await recordHeartbeat("error", { error, durationMs: Date.now() - started }).catch(() => undefined);
    return { ran: true, processed: 0, failed: 0, deferred: 0, error };
  }
}

export type SchedulerHealth = {
  lastRunAt: Date | null;
  lastRunStatus: string | null;
  lastRunOutput: Record<string, unknown> | null;
  stale: boolean;
  queue: {
    pending: number;
    running: number;
    failed: number;
    dead: number;
    succeeded: number;
    oldestQueuedAt: Date | null;
    lastCompletedAt: Date | null;
  };
};

const STALE_MS = 5 * 60_000;

export async function schedulerHealth(workspaceId: string): Promise<SchedulerHealth> {
  const scope = or(eq(agentTasks.workspaceId, workspaceId), isNull(agentTasks.workspaceId));
  const [hb] = await db
    .select({ at: agentExecutionLogs.createdAt, status: agentExecutionLogs.status, output: agentExecutionLogs.output })
    .from(agentExecutionLogs)
    .where(eq(agentExecutionLogs.agent, "system:scheduler"))
    .orderBy(desc(agentExecutionLogs.createdAt))
    .limit(1);
  const rows = await db.select({ status: agentTasks.status, n: sql<number>`count(*)::int` }).from(agentTasks).where(scope).groupBy(agentTasks.status);
  const counts = new Map(rows.map((r) => [r.status, Number(r.n)]));
  const [oldest] = await db
    .select({ at: agentTasks.runAfter })
    .from(agentTasks)
    .where(and(scope, eq(agentTasks.status, "queued")))
    .orderBy(asc(agentTasks.runAfter))
    .limit(1);
  const [done] = await db
    .select({ at: agentTasks.completedAt })
    .from(agentTasks)
    .where(and(scope, eq(agentTasks.status, "succeeded")))
    .orderBy(desc(agentTasks.completedAt))
    .limit(1);
  return {
    lastRunAt: hb?.at ?? null,
    lastRunStatus: hb?.status ?? null,
    lastRunOutput: hb?.output ?? null,
    stale: !hb || Date.now() - hb.at.getTime() > STALE_MS,
    queue: {
      pending: counts.get("queued") ?? 0,
      running: counts.get("running") ?? 0,
      failed: counts.get("failed") ?? 0,
      dead: counts.get("dead") ?? 0,
      succeeded: counts.get("succeeded") ?? 0,
      oldestQueuedAt: oldest?.at ?? null,
      lastCompletedAt: done?.at ?? null,
    },
  };
}

export type AiHealth = {
  lastSuccess: { provider: string; model: string | null; at: Date } | null;
  lastError: { agent: string; error: string; at: Date } | null;
};

const AI_AGENTS = ["assistant", "recovery", "email_understanding_ai", "email_intelligence_ai"];

export async function aiHealth(workspaceId: string): Promise<AiHealth> {
  const [ok] = await db
    .select({ provider: agentExecutionLogs.provider, model: agentExecutionLogs.model, at: agentExecutionLogs.createdAt })
    .from(agentExecutionLogs)
    .where(and(eq(agentExecutionLogs.workspaceId, workspaceId), eq(agentExecutionLogs.status, "ok"), isNotNull(agentExecutionLogs.provider)))
    .orderBy(desc(agentExecutionLogs.createdAt))
    .limit(1);
  const [bad] = await db
    .select({ agent: agentExecutionLogs.agent, error: agentExecutionLogs.error, at: agentExecutionLogs.createdAt })
    .from(agentExecutionLogs)
    .where(and(eq(agentExecutionLogs.workspaceId, workspaceId), eq(agentExecutionLogs.status, "error"), inArray(agentExecutionLogs.agent, AI_AGENTS)))
    .orderBy(desc(agentExecutionLogs.createdAt))
    .limit(1);
  return {
    lastSuccess: ok?.provider ? { provider: ok.provider, model: ok.model, at: ok.at } : null,
    lastError: bad?.error ? { agent: bad.agent, error: bad.error, at: bad.at } : null,
  };
}

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { agentTasks, emailThreads, opportunities } from "@/db/schema";
import { listAccounts } from "@/lib/data";
import { json, withAuth } from "@/lib/http";
import { kickWorker, lastHeartbeat, type WorkerRun } from "@/lib/jobs/scheduler";

/**
 * Connection + synchronisation status for progress UIs (polled by the client).
 * Also opportunistically runs a small slice of background work when jobs are waiting or the
 * scheduler has gone quiet, so the pipeline progresses even without an external cron.
 */
export const GET = withAuth(async (_req, auth) => {
  const ws = auth.workspace.id;
  const [before] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(agentTasks)
    .where(and(eq(agentTasks.workspaceId, ws), sql`${agentTasks.status} in ('queued','running')`));
  const pendingBefore = before?.n ?? 0;
  const heartbeat = await lastHeartbeat();
  const idle = !heartbeat || Date.now() - heartbeat.getTime() > 60_000;

  let worker: WorkerRun | null = null;
  if (pendingBefore > 0 || idle) {
    worker = await kickWorker({ budgetMs: pendingBefore > 0 ? 3_500 : 2_000 });
  }
  const lastRun = worker?.ran ? await lastHeartbeat() : heartbeat;

  const accounts = await listAccounts(ws);
  const [threads] = await db.select({ total: sql<number>`count(*)::int`, analysed: sql<number>`count(${emailThreads.analysedAt})::int` }).from(emailThreads).where(eq(emailThreads.workspaceId, ws));
  const [opps] = await db.select({ n: sql<number>`count(*)::int` }).from(opportunities).where(and(eq(opportunities.workspaceId, ws), eq(opportunities.status, "open")));
  const [queue] = await db.select({ n: sql<number>`count(*)::int` }).from(agentTasks).where(and(eq(agentTasks.workspaceId, ws), sql`${agentTasks.status} in ('queued','running')`));
  return json({
    accounts: accounts.map(({ account, sync }) => ({ id: account.id, provider: account.provider, email: account.email, status: account.status, statusMessage: account.statusMessage, phase: sync?.phase ?? "idle", messagesSynced: sync?.messagesSynced ?? 0, lastSyncAt: sync?.lastSyncAt, lastError: sync?.lastError })),
    threads: threads ?? { total: 0, analysed: 0 },
    openOpportunities: opps?.n ?? 0,
    pendingJobs: queue?.n ?? 0,
    worker,
    scheduler: { lastRunAt: lastRun?.toISOString() ?? null },
  });
});

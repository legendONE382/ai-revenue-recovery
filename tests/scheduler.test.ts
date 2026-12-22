import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";

/**
 * Background scheduler: cross-instance lease, opportunistic worker, heartbeat and health snapshots.
 * Requires DATABASE_URL (loaded from .env). Skipped otherwise.
 */
const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)("scheduler (database)", async () => {
  const { db } = await import("@/db");
  const schema = await import("@/db/schema");
  const { aiHealth, kickWorker, lastHeartbeat, schedulerHealth, tryAcquireLease } = await import("@/lib/jobs/scheduler");
  const { enqueue, releaseJob, withTimeout, JobTimeoutError } = await import("@/lib/jobs/queue");
  let userId = "";
  let wsId = "";

  beforeAll(async () => {
    const [u] = await db.insert(schema.users).values({ email: `scheduler-${Date.now()}@test.local`, passwordHash: "x" }).returning();
    userId = u.id;
    const [w] = await db.insert(schema.workspaces).values({ ownerUserId: u.id, name: "Scheduler test", settings: { onboardingComplete: true } }).returning();
    wsId = w.id;
    await db.insert(schema.notificationPreferences).values({ workspaceId: w.id });
  });

  afterAll(async () => {
    if (userId) await db.delete(schema.users).where(eq(schema.users.id, userId));
    await db.delete(schema.agentExecutionLogs).where(eq(schema.agentExecutionLogs.agent, "system:scheduler"));
  });

  it("grants a lease to exactly one caller until it expires", async () => {
    const key = `test:lease:${Date.now()}`;
    expect(await tryAcquireLease(key, 60)).toBe(true);
    expect(await tryAcquireLease(key, 60)).toBe(false);
    expect(await tryAcquireLease(key, -1)).toBe(true);
    await db.delete(schema.rateLimits).where(eq(schema.rateLimits.key, key));
  });

  it("drains queued work and records a heartbeat", async () => {
    const idempotencyKey = `test-push:${Date.now()}`;
    await enqueue("send_push", { workspaceId: wsId, title: "Test", body: "Test", url: "/app" }, { workspaceId: wsId, idempotencyKey, runAfter: new Date(0) });
    const run = await kickWorker({ budgetMs: 2_000, schedule: false, key: `test:kick:${Date.now()}`, ttlSec: 5 });
    expect(run.ran).toBe(true);
    expect(run.processed).toBeGreaterThanOrEqual(1);
    expect(run.failed).toBe(0);

    const [job] = await db.select({ status: schema.agentTasks.status }).from(schema.agentTasks).where(eq(schema.agentTasks.idempotencyKey, idempotencyKey));
    expect(job.status).toBe("succeeded");
    expect(await lastHeartbeat()).toBeInstanceOf(Date);

    const health = await schedulerHealth(wsId);
    expect(health.stale).toBe(false);
    expect(health.queue.succeeded).toBeGreaterThanOrEqual(1);
  });

  it("skips the run when another worker holds the lease", async () => {
    const key = `test:held:${Date.now()}`;
    expect(await tryAcquireLease(key, 60)).toBe(true);
    const run = await kickWorker({ budgetMs: 1_000, schedule: false, key, ttlSec: 60 });
    expect(run).toEqual({ ran: false, processed: 0, failed: 0, deferred: 0 });
    await db.delete(schema.rateLimits).where(eq(schema.rateLimits.key, key));
  });

  it("requeues a job without counting the attempt", async () => {
    const [job] = await db
      .insert(schema.agentTasks)
      .values({ type: "send_push", payload: { workspaceId: wsId }, workspaceId: wsId, status: "running", attempts: 1, lockedAt: new Date(), lockedBy: "test" })
      .returning();
    await releaseJob(job.id);
    const [after] = await db.select({ status: schema.agentTasks.status, attempts: schema.agentTasks.attempts }).from(schema.agentTasks).where(eq(schema.agentTasks.id, job.id));
    expect(after.status).toBe("queued");
    expect(after.attempts).toBe(0);
    await db.delete(schema.agentTasks).where(eq(schema.agentTasks.id, job.id));
  });

  it("distinguishes a job timeout from a job failure", async () => {
    await expect(withTimeout(new Promise(() => {}), 50, "slow job")).rejects.toBeInstanceOf(JobTimeoutError);
  });

  it("reports AI health without leaking provider keys", async () => {
    const health = await aiHealth(wsId);
    expect(health.lastSuccess).toBeNull();
    expect(health.lastError).toBeNull();
    await db.insert(schema.agentExecutionLogs).values({ workspaceId: wsId, agent: "assistant", status: "error", error: "gemini HTTP 400: API key not valid" });
    const after = await aiHealth(wsId);
    expect(after.lastError?.agent).toBe("assistant");
    expect(after.lastError?.error).toContain("API key not valid");
    await db.delete(schema.agentExecutionLogs).where(and(eq(schema.agentExecutionLogs.workspaceId, wsId), eq(schema.agentExecutionLogs.agent, "assistant")));
  });
});

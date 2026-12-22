import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

// A job that never finishes stands in for a slow Gmail page: the worker must hand it
// back to the queue instead of letting the serverless invocation time out.
vi.mock("@/lib/sync", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/sync")>();
  return { ...actual, runInitialSyncPage: () => new Promise(() => {}) };
});

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)("worker time budget (database)", async () => {
  const { db } = await import("@/db");
  const schema = await import("@/db/schema");
  const { enqueue } = await import("@/lib/jobs/queue");
  const { runWorker } = await import("@/lib/jobs/worker");
  let userId = "";
  let wsId = "";

  beforeAll(async () => {
    const [u] = await db.insert(schema.users).values({ email: `worker-timeout-${Date.now()}@test.local`, passwordHash: "x" }).returning();
    userId = u.id;
    const [w] = await db.insert(schema.workspaces).values({ ownerUserId: u.id, name: "Worker timeout", settings: { onboardingComplete: true } }).returning();
    wsId = w.id;
    await db.delete(schema.agentTasks).where(eq(schema.agentTasks.status, "queued"));
  });

  afterAll(async () => {
    if (userId) await db.delete(schema.users).where(eq(schema.users.id, userId));
  });

  it("requeues a job that cannot finish inside the budget instead of failing it", async () => {
    const key = `timeout-test:${Date.now()}`;
    await enqueue("initial_sync", { accountId: "00000000-0000-0000-0000-000000000000" }, { workspaceId: wsId, idempotencyKey: key, runAfter: new Date(0) });
    const run = await runWorker({ budgetMs: 1_500, workerId: `test-timeout-${Date.now()}` });
    expect(run.deferred).toBe(1);
    expect(run.failed).toBe(0);
    const [job] = await db
      .select({ status: schema.agentTasks.status, attempts: schema.agentTasks.attempts, lastError: schema.agentTasks.lastError })
      .from(schema.agentTasks)
      .where(eq(schema.agentTasks.idempotencyKey, key));
    expect(job.status).toBe("queued");
    expect(job.attempts).toBe(0);
    expect(job.lastError).toBeNull();
    await db.delete(schema.agentTasks).where(eq(schema.agentTasks.idempotencyKey, key));
  });
});

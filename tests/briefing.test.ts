import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)("inbox briefing (database)", async () => {
  const { db } = await import("@/db");
  const schema = await import("@/db/schema");
  const { listBriefing } = await import("@/lib/data");
  let userId = "";
  let wsId = "";

  beforeAll(async () => {
    const [u] = await db.insert(schema.users).values({ email: `briefing-${Date.now()}@test.local`, passwordHash: "x" }).returning();
    userId = u.id;
    const [w] = await db.insert(schema.workspaces).values({ ownerUserId: u.id, name: "Briefing test", settings: { onboardingComplete: true } }).returning();
    wsId = w.id;
  });

  afterAll(async () => {
    if (userId) await db.delete(schema.users).where(eq(schema.users.id, userId));
  });

  it("turns a commercial thread with an amount into a money item", async () => {
    const [acc] = await db.insert(schema.connectedAccounts).values({ workspaceId: wsId, provider: "demo", email: "demo@test.local" }).returning();
    const [contact] = await db.insert(schema.contacts).values({ workspaceId: wsId, email: "priya@test.local", name: "Priya Patel" }).returning();
    const [thread] = await db
      .insert(schema.emailThreads)
      .values({
        workspaceId: wsId,
        accountId: acc.id,
        providerThreadId: "briefing-thread-1",
        subject: "Proposal for the spring campaign",
        primaryContactId: contact.id,
        lastMessageAt: new Date(),
        messageCount: 3,
        classification: "commercial",
        conversationStatus: "awaiting_business",
      })
      .returning();
    await db.insert(schema.opportunities).values({
      workspaceId: wsId,
      threadId: thread.id,
      contactId: contact.id,
      category: "proposal_awaiting",
      title: "Spring campaign proposal",
      summary: "Priya asked for a revised quote and has not heard back.",
      confidence: 0.8,
      priorityScore: 72,
      recommendedAction: "Send the revised quote.",
      amountCents: 850000,
      currency: "USD",
    });

    const items = await listBriefing(wsId);
    expect(items).toHaveLength(1);
    expect(items[0].bucket).toBe("money");
    expect(items[0].contactName).toBe("Priya Patel");
    expect(items[0].amountCents).toBe(850000);
    expect(items[0].summary).toContain("revised quote");
    expect(items[0].action).toBe("Send the revised quote.");
    expect(items[0].importance).toBe("critical");
    expect(items[0].isNew).toBe(true);
  });

  it("returns an empty briefing for a workspace with no recent threads", async () => {
    const [u] = await db.insert(schema.users).values({ email: `briefing-empty-${Date.now()}@test.local`, passwordHash: "x" }).returning();
    const [w] = await db.insert(schema.workspaces).values({ ownerUserId: u.id, name: "Empty", settings: { onboardingComplete: true } }).returning();
    expect(await listBriefing(w.id)).toEqual([]);
    await db.delete(schema.users).where(eq(schema.users.id, u.id));
  });
});

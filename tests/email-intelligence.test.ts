import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)("email intelligence pipeline", async () => {
  const { db } = await import("@/db");
  const schema = await import("@/db/schema");
  const { analyseAndPersistThread } = await import("@/lib/agents/orchestrator");
  let wsId = "";
  let threadId = "";

  let email = "";
  beforeAll(async () => {
    const [u] = await db.insert(schema.users).values({
      email: `intel-${Date.now()}@test.local`,
      passwordHash: "x",
    }).returning();
    email = u.email;
    const [w] = await db.insert(schema.workspaces).values({
      ownerUserId: u.id,
      name: "Intel Test",
      settings: { onboardingComplete: true, aiProcessingAllowed: false },
    }).returning();
    wsId = w.id;
    const [a] = await db.insert(schema.connectedAccounts).values({
      workspaceId: w.id, provider: "demo", email: "owner@biz.com",
    }).returning();
    const [t] = await db.insert(schema.emailThreads).values({
      workspaceId: w.id, accountId: a.id, providerThreadId: "t-intel-1", subject: "Project enquiry",
    }).returning();
    threadId = t.id;
    await db.insert(schema.emailMessages).values([
      {
        workspaceId: w.id, accountId: a.id, threadId: t.id, providerMessageId: "m-intel-in-1",
        fromEmail: "client@acme.com", fromName: "Client", toEmails: ["owner@biz.com"], ccEmails: [],
        subject: "Project enquiry", snippet: "Hi, do you offer web development?",
        bodyText: "Hi, do you offer web development for e-commerce? Budget around $5,000.",
        sentAt: new Date("2025-06-20T09:00:00Z"), direction: "inbound", labels: [], headers: {}, filterCategory: "candidate",
      },
      {
        workspaceId: w.id, accountId: a.id, threadId: t.id, providerMessageId: "m-intel-out-1",
        fromEmail: "owner@biz.com", fromName: "Owner", toEmails: ["client@acme.com"], ccEmails: [],
        subject: "Re: Project enquiry", snippet: "Yes we do e-commerce development.",
        bodyText: "Yes we do e-commerce development. Please see proposal.",
        sentAt: new Date("2025-06-20T10:00:00Z"), direction: "outbound", labels: [], headers: {}, filterCategory: "candidate",
      },
    ]);
  });

  afterAll(async () => {
    if (email) await db.delete(schema.users).where(eq(schema.users.email, email));
  });

  it("creates distinct individual intelligence records per message", async () => {
    await analyseAndPersistThread(threadId);
    const rows = await db.select().from(schema.emailIntelligence).where(eq(schema.emailIntelligence.workspaceId, wsId));
    expect(rows.length).toBeGreaterThanOrEqual(2);
    const categories = rows.map((r) => r.primaryCategory).filter(Boolean);
    expect(new Set(categories).size).toBeGreaterThan(1);
    for (const r of rows) {
      expect(r.analysisStatus).toBe("done");
      expect(r.summary).not.toBeNull();
      expect(r.confidence).toBeGreaterThanOrEqual(0);
      expect(r.evidence).toBeDefined();
    }
    // Re-analysis updates placeholders rather than blocking.
    await analyseAndPersistThread(threadId);
    const again = await db.select().from(schema.emailIntelligence).where(eq(schema.emailIntelligence.workspaceId, wsId));
    expect(again.length).toBe(rows.length);
  });
});

describe("email intelligence unit", () => {
  it("distinguishes importance across message categories", async () => {
    const { prefilter } = await import("@/lib/intel/filter");
    const owner = new Set(["owner@biz.com"]);
    const spam = { from: { email: "spam@x.com" }, labels: ["SPAM"], bodyText: "", headers: {} } as any;
    const newsletter = { from: { email: "news@x.com" }, labels: [], bodyText: "unsubscribe manage preferences", headers: { "list-unsubscribe": "<x>" } } as any;
    expect(prefilter(spam, owner)).toBe("spam");
    expect(prefilter(newsletter, owner)).toBe("newsletter");
  });
});

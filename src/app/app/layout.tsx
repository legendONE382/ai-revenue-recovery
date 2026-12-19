import { and, eq, isNull, sql } from "drizzle-orm";
import { after } from "next/server";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { db } from "@/db";
import { connectedAccounts, notifications, opportunities, syncState } from "@/db/schema";
import { AppNav } from "@/components/app-nav";
import { BackgroundSync } from "@/components/background-sync";
import { requireAuth } from "@/lib/auth";
import { enqueue } from "@/lib/jobs/queue";
import { kickWorker } from "@/lib/jobs/scheduler";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const auth = await requireAuth();
  if (!auth.workspace.settings.onboardingComplete) redirect("/onboarding");
  const [o] = await db.select({ n: sql<number>`count(*)::int` }).from(opportunities).where(and(eq(opportunities.workspaceId, auth.workspace.id), eq(opportunities.status, "open")));
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(notifications).where(and(eq(notifications.workspaceId, auth.workspace.id), isNull(notifications.readAt)));

  // Best-effort background sync on navigation; the client poller below is the reliable path.
  const accounts = await db.select({ id: connectedAccounts.id, ws: connectedAccounts.workspaceId, provider: connectedAccounts.provider }).from(connectedAccounts).where(and(eq(connectedAccounts.workspaceId, auth.workspace.id), eq(connectedAccounts.status, "active")));
  for (const a of accounts) {
    if (a.provider !== "gmail") continue;
    const [state] = await db
      .select({ lastSyncAt: syncState.lastSyncAt, stale: sql<boolean>`${syncState.lastSyncAt} is null or ${syncState.lastSyncAt} < now() - interval '5 minutes'` })
      .from(syncState)
      .where(eq(syncState.connectedAccountId, a.id));
    if (!state || state.stale) {
      await enqueue("incremental_sync", { accountId: a.id }, { workspaceId: a.ws, idempotencyKey: `visit:${a.id}:${state?.lastSyncAt?.getTime() ?? 0}` });
    }
  }
  if (accounts.length > 0) {
    after(() => kickWorker({ budgetMs: 5_000 }).catch(() => undefined));
  }

  return (
    <div className="min-h-screen">
      <AppNav email={auth.user.email} workspace={auth.workspace.name} counts={{ opps: o?.n ?? 0, unread: n?.n ?? 0 }} />
      <main className="lg:pl-60">
        <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 lg:py-10">{children}</div>
      </main>
      <BackgroundSync />
    </div>
  );
}

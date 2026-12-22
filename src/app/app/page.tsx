import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { ConnectDemoButton } from "@/components/integration-actions";
import { NotificationsPanel } from "@/components/notifications-panel";
import { RunJobsButton } from "@/components/run-jobs-button";
import { Badge, Card, CardHeader, CategoryBadge, EmptyState, LinkButton, Money, MoneyByCurrency, PageHeader, Stat, timeAgo } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { analytics, briefingSnapshot, listAccounts, listBriefing, mailboxIntelligence, recentNotifications, type BriefingItem } from "@/lib/data";

export const dynamic = "force-dynamic";

function BriefingRow({ item, showMoney = false }: { item: BriefingItem; showMoney?: boolean }) {
  const who = item.contactName ?? item.contactEmail ?? "Unknown contact";
  const href = item.opportunityId ? `/app/opportunities/${item.opportunityId}` : `/app/conversations/${item.threadId}`;
  return (
    <li className="px-5 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {item.category && <CategoryBadge category={item.category} />}
            <span className="text-sm font-medium text-stone-900">{who}</span>
            <span className="text-xs text-stone-400">{timeAgo(item.lastMessageAt)}</span>
            {item.isNew && <Badge tone="green">new</Badge>}
            {item.importance === "critical" && <Badge tone="red">urgent</Badge>}
          </div>
          <Link href={`/app/conversations/${item.threadId}`} className="mt-1 block truncate text-sm font-medium text-stone-800 hover:underline">
            {item.subject ?? "(no subject)"}
          </Link>
          {item.summary && <p className="mt-1 line-clamp-2 text-sm text-stone-600">{item.summary}</p>}
          {item.action && <p className="mt-1 text-xs text-stone-500">Next: {item.action}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end">
          {showMoney && item.amountCents !== null && <Money cents={item.amountCents} currency={item.currency} className="text-sm font-semibold text-emerald-700" />}
          <LinkButton href={href} size="sm" variant={item.bucket === "reply" ? "primary" : "secondary"}>
            {item.opportunityId ? "Open & draft" : "Open"}
          </LinkButton>
        </div>
      </div>
    </li>
  );
}

function Section({
  title,
  hint,
  href,
  items,
  empty,
  showMoney = false,
}: {
  title: string;
  hint: string;
  href: string;
  items: BriefingItem[];
  empty: string;
  showMoney?: boolean;
}) {
  return (
    <Card>
      <CardHeader
        title={title}
        hint={hint}
        action={
          <Link href={href} className="inline-flex items-center gap-1 text-xs text-stone-500 hover:text-stone-900">
            All <ArrowRight size={12} />
          </Link>
        }
      />
      {items.length === 0 ? (
        <p className="px-5 py-6 text-sm text-stone-500">{empty}</p>
      ) : (
        <ul className="divide-y divide-[var(--color-line)]">
          {items.map((item) => (
            <BriefingRow key={item.threadId} item={item} showMoney={showMoney} />
          ))}
        </ul>
      )}
    </Card>
  );
}

export default async function TodayPage() {
  const auth = await requireAuth();
  const ws = auth.workspace.id;
  const [items, snapshot, accounts, a, mi, notes] = await Promise.all([
    listBriefing(ws, { sinceDays: 7 }),
    briefingSnapshot(ws),
    listAccounts(ws),
    analytics(ws),
    mailboxIntelligence(ws),
    recentNotifications(ws, 12),
  ]);

  const reply = items.filter((i) => i.bucket === "reply");
  const money = items.filter((i) => i.bucket === "money");
  const waiting = items.filter((i) => i.bucket === "waiting");
  const fyi = items.filter((i) => i.bucket === "fyi");
  const moneyTotals: Record<string, number> = {};
  for (const m of money) {
    if (m.amountCents === null) continue;
    const cur = m.currency ?? "USD";
    moneyTotals[cur] = (moneyTotals[cur] ?? 0) + m.amountCents;
  }
  // Keep the sidebar focused on things the user can act on; the full list lives in Inbox intelligence.
  const actionableNotes = notes.filter((n: any) => n.type === "reminder" || n.type === "daily_summary" || n.opportunityId !== null).slice(0, 5);
  const problem = accounts.find((x: any) => x.account.status === "revoked" || x.account.status === "error");
  const hour = new Date().getHours();
  const top = items[0];

  const readLine =
    snapshot.newMessages > 0
      ? `We read ${snapshot.newMessages} email${snapshot.newMessages === 1 ? "" : "s"} from the last day.`
      : "Your inbox has been quiet for the last day.";
  const replyLine =
    reply.length > 0
      ? `${reply.length} conversation${reply.length === 1 ? "" : "s"} need${reply.length === 1 ? "s" : ""} your reply`
      : "nothing is waiting on a reply";
  const moneyLine = money.length > 0 ? ` and ${money.length} involve${money.length === 1 ? "s" : ""} money` : "";
  const topLine = top ? ` Most urgent: ${top.subject ?? top.contactName ?? "a conversation"}.` : "";
  const catchUp = accounts.length === 0 ? "Connect a mailbox and we will read it before you do." : `${readLine} ${replyLine}${moneyLine}.${topLine}`;

  return (
    <>
      <PageHeader
        title={`Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}${auth.user.name ? `, ${auth.user.name.split(" ")[0]}` : ""}`}
        subtitle={catchUp}
        actions={
          <>
            <RunJobsButton />
            <LinkButton href="/app/conversations">All conversations</LinkButton>
          </>
        }
      />

      {problem && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle size={16} />
          <span className="flex-1">
            {problem.account.email}: {problem.account.statusMessage ?? "connection problem"}. Monitoring is paused for this mailbox.
          </span>
          <Link href="/app/integrations" className="font-medium underline">
            Reconnect
          </Link>
        </div>
      )}

      {accounts.length === 0 ? (
        <>
          <Card className="mb-6">
            <EmptyState
              title="Your inbox, read for you"
              body="Connect Gmail and Lumora summarises every conversation before you open it, flags what needs a reply, and turns commercial threads into opportunities with an amount and a next step."
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <LinkButton href="/app/integrations" variant="primary">Connect Gmail</LinkButton>
                  <ConnectDemoButton />
                </div>
              }
            />
          </Card>
          <div className="grid gap-3 sm:grid-cols-3">
            <Card className="p-4"><div className="text-xs font-medium uppercase tracking-wide text-stone-500">1. We read</div><p className="mt-1 text-sm text-stone-600">New mail is pulled in automatically and each conversation is summarised.</p></Card>
            <Card className="p-4"><div className="text-xs font-medium uppercase tracking-wide text-stone-500">2. We rank</div><p className="mt-1 text-sm text-stone-600">Replies, money and follow-ups are separated from newsletters and noise.</p></Card>
            <Card className="p-4"><div className="text-xs font-medium uppercase tracking-wide text-stone-500">3. You act</div><p className="mt-1 text-sm text-stone-600">Open the conversation, read the summary and prepare a draft in one click.</p></Card>
          </div>
        </>
      ) : (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Need your reply" value={reply.length} hint="ball in your court" href="/app/conversations?filter=attention" />
            <Stat label="Money in your inbox" value={money.length} hint={<MoneyByCurrency values={moneyTotals} empty="no amounts found" />} href="/app/opportunities" />
            <Stat label="Waiting on them" value={waiting.length} hint="you replied, they haven't" href="/app/conversations" />
            <Stat label="Everything else" value={fyi.length} hint="newsletters, notices, FYI" href="/app/inbox" />
          </div>

          {items.length === 0 ? (
            <Card>
              <EmptyState
                title="No conversations in the last week"
                body="New mail will appear here, already summarised, as soon as it arrives. If you expected mail, run the worker or check the mailbox connection."
                action={<RunJobsButton />}
              />
            </Card>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
              <div className="space-y-6">
                <Section
                  title="Needs your reply"
                  hint="Conversations where the ball is in your court"
                  href="/app/conversations?filter=attention"
                  items={reply.slice(0, 5)}
                  empty="Nothing is waiting on you. Nice."
                />
                <Section
                  title="Money in your inbox"
                  hint="Proposals, invoices and payments worth acting on"
                  href="/app/opportunities"
                  items={money.slice(0, 5)}
                  empty="No open proposals or payment follow-ups right now."
                  showMoney
                />
                {waiting.length > 0 && (
                  <Section title="Waiting on them" hint="You replied — these are the ones to chase" href="/app/conversations" items={waiting.slice(0, 3)} empty="Nothing is waiting on a reply from them." />
                )}
                {fyi.length > 0 && (
                  <Section title="Worth knowing" hint="Read once, no action needed" href="/app/inbox" items={fyi.slice(0, 5)} empty="Nothing else worth flagging." />
                )}
              </div>

              <div className="space-y-6">
                <Card className="p-5">
                  <h2 className="text-sm font-semibold">Money signals</h2>
                  <p className="mb-4 text-xs text-stone-500">Kept separate on purpose — see Analytics for methodology.</p>
                  <dl className="space-y-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-stone-600">At risk<br /><span className="text-[11px] text-stone-400">invoices possibly overdue</span></dt>
                      <dd className="font-medium text-amber-700"><MoneyByCurrency values={a.atRisk} /></dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-stone-600">Potential<br /><span className="text-[11px] text-stone-400">open proposals & stated budgets</span></dt>
                      <dd className="font-medium"><MoneyByCurrency values={a.potential} /></dd>
                    </div>
                    <div className="flex justify-between gap-3 border-t border-[var(--color-line)] pt-3">
                      <dt className="text-stone-600">Recovered<br /><span className="text-[11px] text-stone-400">paid after being flagged</span></dt>
                      <dd className="font-medium text-emerald-700"><MoneyByCurrency values={a.confirmedRecovered} /></dd>
                    </div>
                  </dl>
                  <Link href="/app/analytics" className="mt-3 inline-block text-xs text-emerald-700 underline">Open analytics</Link>
                </Card>

                <NotificationsPanel items={actionableNotes.map((n: any) => ({ ...n, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() }))} />

                <Card className="p-5">
                  <h2 className="text-sm font-semibold">What we read</h2>
                  <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div><dt className="text-xs text-stone-500">Emails read</dt><dd className="font-medium">{mi.emailsReviewed}</dd></div>
                    <div><dt className="text-xs text-stone-500">Conversations</dt><dd className="font-medium">{mi.conversations}</dd></div>
                    <div><dt className="text-xs text-stone-500">Need attention</dt><dd className="font-medium">{mi.needsAttention}</dd></div>
                    <div><dt className="text-xs text-stone-500">Contacts</dt><dd className="font-medium">{mi.contacts}</dd></div>
                  </dl>
                  <Link href="/app/inbox" className="mt-3 inline-block text-xs text-emerald-700 underline">Open inbox intelligence</Link>
                </Card>
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}

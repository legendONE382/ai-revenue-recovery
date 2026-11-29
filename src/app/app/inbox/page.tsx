import Link from "next/link";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { listEmailIntelligence } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ q?: string; category?: string; importance?: string; id?: string }> }) {
  const auth = await requireAuth();
  const sp = await searchParams;
  const rows = await listEmailIntelligence(auth.workspace.id, { q: sp.q, category: sp.category, importance: sp.importance, limit: 200 });
  const selected = sp.id ? rows.find((r: any) => r.id === sp.id) ?? (await listEmailIntelligence(auth.workspace.id, { limit: 200 })).find((r: any) => r.id === sp.id) : null;

  return (
    <>
      <PageHeader title="Inbox intelligence" subtitle="Every analyzed email and its structured review." />
      <form className="mb-4 flex flex-wrap gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search summary" className="rounded-lg border border-[var(--color-line)] px-3 py-2 text-sm" />
        <select name="category" defaultValue={sp.category ?? "all"} className="rounded-lg border border-[var(--color-line)] px-3 py-2 text-sm">
          <option value="all">All categories</option>
        </select>
        <select name="importance" defaultValue={sp.importance ?? ""} className="rounded-lg border border-[var(--color-line)] px-3 py-2 text-sm">
          <option value="">All importance</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
          <option value="informational">Informational</option>
        </select>
        <button className="rounded-lg bg-stone-900 px-3 py-2 text-sm text-white" type="submit">Filter</button>
      </form>

      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <Card>
          <CardHeader title={`Analyzed emails (${rows.length})`} />
          <ul className="divide-y divide-[var(--color-line)]">
            {rows.map((r: any) => (
              <li key={r.id} className="px-5 py-3">
                <Link href={`/app/inbox?id=${r.id}`} className="block hover:bg-stone-50">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">{r.primaryCategory}</span>
                    <span className="text-xs text-stone-500">{r.importance} · {r.businessRelevance}</span>
                  </div>
                  {r.summary && <p className="mt-1 text-sm text-stone-600 line-clamp-2">{r.summary}</p>}
                </Link>
              </li>
            ))}
            {rows.length === 0 && <li className="px-5 py-6 text-sm text-stone-500">No analyzed emails yet.</li>}
          </ul>
        </Card>

        <Card>
          <CardHeader title="Email review" />
          {selected ? (
            <div className="space-y-3 p-5 text-sm">
              <div><span className="font-medium">Category:</span> {selected.primaryCategory}</div>
              <div><span className="font-medium">Importance:</span> {selected.importance}</div>
              <div><span className="font-medium">Sender:</span> {selected.senderClassification}</div>
              <div><span className="font-medium">Intent:</span> {selected.communicationIntent}</div>
              <div><span className="font-medium">Business relevance:</span> {selected.businessRelevance}</div>
              {selected.summary && <div><span className="font-medium">Summary:</span> {selected.summary}</div>}
              {selected.recommendedAction && <div><span className="font-medium">Recommended action:</span> {selected.recommendedAction}</div>}
              {selected.relevanceExplanation && <div className="text-stone-500">{selected.relevanceExplanation}</div>}
              {selected.threadId && <Link href={`/app/conversations/${selected.threadId}`} className="text-emerald-700 underline">Open conversation</Link>}
            </div>
          ) : (
            <p className="p-5 text-sm text-stone-500">Select an email to view its full intelligence report.</p>
          )}
        </Card>
      </div>
    </>
  );
}
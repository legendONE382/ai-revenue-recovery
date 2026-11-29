import Link from "next/link";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { requireAuth } from "@/lib/auth";
import { listEmailIntelligence } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function InboxPage() {
  const auth = await requireAuth();
  const rows = await listEmailIntelligence(auth.workspace.id, { limit: 100 });
  return (
    <>
      <PageHeader title="Inbox intelligence" subtitle="Every analyzed email and its structured review." />
      <Card>
        <CardHeader title={`Analyzed emails (${rows.length})`} />
        <ul className="divide-y divide-[var(--color-line)]">
          {rows.map((r) => (
            <li key={r.id} className="px-5 py-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{r.primaryCategory}</span>
                <span className="text-xs text-stone-500">{r.importance} · {r.businessRelevance}</span>
              </div>
              {r.summary && <p className="mt-1 text-sm text-stone-600">{r.summary}</p>}
              {r.recommendedAction && <p className="mt-1 text-xs text-stone-500">Action: {r.recommendedAction}</p>}
            </li>
          ))}
          {rows.length === 0 && <li className="px-5 py-6 text-sm text-stone-500">No analyzed emails yet.</li>}
        </ul>
      </Card>
    </>
  );
}
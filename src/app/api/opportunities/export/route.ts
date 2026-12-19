import { listOpportunities } from "@/lib/data";
import { withAuth } from "@/lib/http";

export const dynamic = "force-dynamic";

const COLUMNS = [
  "category",
  "status",
  "title",
  "contact_name",
  "contact_email",
  "company",
  "amount",
  "currency",
  "priority",
  "confidence",
  "recommended_action",
  "last_activity",
  "due_date",
  "snoozed_until",
  "resolved_at",
  "thread_id",
] as const;

function cell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

/** CSV export of opportunities, honouring the same status/category/search/sort filters as the page. */
export const GET = withAuth(async (req, auth) => {
  const url = new URL(req.url);
  const status = url.searchParams.get("status") ?? "open";
  const category = url.searchParams.get("category") ?? "all";
  const q = url.searchParams.get("q")?.slice(0, 100) ?? undefined;
  const requested = url.searchParams.get("sort") ?? "";
  const sort = (["priority", "recent", "amount"].includes(requested) ? requested : "priority") as "priority" | "recent" | "amount";
  const rows = await listOpportunities(auth.workspace.id, { status, category, q, sort, limit: 1_000 });

  const lines = [COLUMNS.join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.category,
        r.status,
        r.title,
        r.contactName,
        r.contactEmail,
        r.companyName ?? r.companyDomain,
        r.amountCents === null ? "" : (r.amountCents / 100).toFixed(2),
        r.currency,
        r.priorityScore,
        r.confidence,
        r.recommendedAction,
        r.lastInteractionAt?.toISOString(),
        r.dueDate?.toISOString(),
        r.snoozedUntil?.toISOString(),
        r.resolvedAt?.toISOString(),
        r.threadId,
      ]
        .map(cell)
        .join(","),
    );
  }
  const filename = `opportunities-${new Date().toISOString().slice(0, 10)}.csv`;
  return new Response(lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
});

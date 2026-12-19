import { json, withAuth } from "@/lib/http";
import { kickWorker } from "@/lib/jobs/scheduler";

export const dynamic = "force-dynamic";
export const maxDuration = 10;

/** Manual "run background jobs now" trigger, used by Settings › Deployment status. */
export const POST = withAuth(
  async (_req, auth) => {
    const result = await kickWorker({ budgetMs: 8_000, key: `worker:manual:${auth.workspace.id}`, ttlSec: 5 });
    return json({ ok: true, ...result });
  },
  { limit: 12, windowSec: 60 },
);

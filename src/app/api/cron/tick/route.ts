import { safeEqual } from "@/lib/crypto";
import { recordHeartbeat } from "@/lib/jobs/scheduler";
import { runWorker, scheduleRecurring } from "@/lib/jobs/worker";

export const dynamic = "force-dynamic";
export const maxDuration = 10; // Vercel Hobby plan max

/**
 * Scheduler + worker entrypoint. Call every 1–5 minutes from any scheduler
 * (Vercel Cron, GitHub Actions, cron-job.org, systemd timer, or scripts/worker.mjs).
 * Auth: Authorization: Bearer $CRON_SECRET.
 */
async function handler(req: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || !provided || !safeEqual(provided, secret)) return new Response("Unauthorized", { status: 401 });
  const started = Date.now();
  try {
    await scheduleRecurring();
    const result = await runWorker({ budgetMs: 8_000 });
    await recordHeartbeat("ok", { ...result, source: "cron", durationMs: Date.now() - started });
    return Response.json({ ok: true, ...result });
  } catch (e) {
    const error = e instanceof Error ? e.message : "tick failed";
    console.error("[cron] tick failed:", error);
    await recordHeartbeat("error", { source: "cron", error, durationMs: Date.now() - started }).catch(() => undefined);
    return Response.json({ ok: false, error }, { status: 500 });
  }
}

export const GET = handler;
export const POST = handler;

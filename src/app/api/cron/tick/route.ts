import { safeEqual } from "@/lib/crypto";
import { withTimeout } from "@/lib/jobs/queue";
import { recordHeartbeat, tryAcquireLease } from "@/lib/jobs/scheduler";
import { runWorker, scheduleRecurring } from "@/lib/jobs/worker";

export const dynamic = "force-dynamic";
export const maxDuration = 10; // Vercel Hobby plan max

/**
 * Scheduler + worker entrypoint. Call every 1–5 minutes from any scheduler
 * (Vercel Cron, GitHub Actions, cron-job.org, systemd timer, or scripts/worker.mjs).
 * Auth: Authorization: Bearer $CRON_SECRET.
 *
 * The handler is sized for Vercel's 10s function limit: scheduling gets 2s, the
 * worker 5.5s, and any job that does not fit is requeued for the next tick. That
 * keeps the cron green even when a mailbox has a slow sync page.
 */
async function handler(req: Request) {
  const secret = process.env.CRON_SECRET;
  const provided = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!secret || !provided || !safeEqual(provided, secret)) return new Response("Unauthorized", { status: 401 });
  const started = Date.now();
  let scheduled = false;
  let scheduleError: string | null = null;
  try {
    // One tick every ~3 minutes does the scheduling; the others only drain the queue.
    if (await tryAcquireLease("scheduler:recurring", 180)) {
      scheduled = true;
      try {
        await withTimeout(scheduleRecurring(), 2_000, "scheduleRecurring");
      } catch (e) {
        scheduleError = e instanceof Error ? e.message : "scheduling failed";
        console.warn("[cron] scheduleRecurring:", scheduleError);
      }
    }
    const result = await runWorker({ budgetMs: 5_500 });
    const durationMs = Date.now() - started;
    await recordHeartbeat("ok", { ...result, source: "cron", scheduled, scheduleError, durationMs });
    return Response.json({ ok: true, scheduled, scheduleError, ...result, durationMs });
  } catch (e) {
    const error = e instanceof Error ? e.message : "tick failed";
    console.error("[cron] tick failed:", error);
    await recordHeartbeat("error", { source: "cron", error, durationMs: Date.now() - started }).catch(() => undefined);
    return Response.json({ ok: false, error }, { status: 500 });
  }
}

export const GET = handler;
export const POST = handler;

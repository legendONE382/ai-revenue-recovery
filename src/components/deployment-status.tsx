import { configChecks } from "@/lib/env";
import { aiHealth, schedulerHealth } from "@/lib/jobs/scheduler";
import { Badge, Card, CardHeader, timeAgo } from "./ui";
import { RunJobsButton } from "./run-jobs-button";

/** Server-rendered diagnostics: configuration, background processing and AI provider health. */
export async function DeploymentStatus({ workspaceId }: { workspaceId: string }) {
  const checks = configChecks();
  const [scheduler, ai] = await Promise.all([schedulerHealth(workspaceId), aiHealth(workspaceId)]);
  const requiredMissing = checks.filter((c) => c.required && !c.ok);
  const q = scheduler.queue;
  const output = scheduler.lastRunOutput ?? {};
  const processed = typeof output.processed === "number" ? output.processed : null;
  const failed = typeof output.failed === "number" ? output.failed : null;
  const deferred = typeof output.deferred === "number" ? output.deferred : 0;
  const lastError = typeof output.error === "string" ? output.error : null;

  return (
    <Card>
      <CardHeader title="Deployment status" hint="Configuration, background processing and AI health." action={<RunJobsButton />} />
      <div className="space-y-5 p-5">
        {requiredMissing.length > 0 && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            Missing required configuration: <span className="font-mono">{requiredMissing.map((c) => c.key).join(", ")}</span>. The app will not work correctly until these are set.
          </div>
        )}

        <section>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Configuration</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {checks.map((c) => (
              <li key={c.key} className="flex items-start justify-between gap-3 rounded-lg border border-[var(--color-line)] px-3 py-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
                    {c.label}
                    <span className="text-[10px] font-normal uppercase text-stone-400">{c.required ? "required" : "optional"}</span>
                  </div>
                  {!c.ok && <p className="mt-0.5 text-xs text-stone-500">{c.hint}</p>}
                </div>
                <Badge tone={c.ok ? "green" : c.required ? "red" : "amber"}>{c.ok ? "ready" : "missing"}</Badge>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Background processing</h3>
            <Badge tone={scheduler.stale ? "amber" : "green"}>{scheduler.lastRunAt ? `last run ${timeAgo(scheduler.lastRunAt)}` : "never run"}</Badge>
          </div>
          <p className="mt-2 text-xs text-stone-600">
            {scheduler.stale
              ? "No background run in the last 5 minutes. Queued sync, analysis, reminders and notifications will not progress until a scheduler runs. Add an external cron (every 1–5 minutes), or keep this app open — activity triggers small worker slices automatically."
              : "Background work is running. Sync, analysis, reminders and notifications progress automatically."}
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div><dt className="text-stone-500">Queued</dt><dd className="tabular font-medium">{q.pending}</dd></div>
            <div><dt className="text-stone-500">Running</dt><dd className="tabular font-medium">{q.running}</dd></div>
            <div><dt className="text-stone-500">Failed / dead</dt><dd className="tabular font-medium">{q.failed} / {q.dead}</dd></div>
            <div><dt className="text-stone-500">Oldest queued</dt><dd className="font-medium">{q.oldestQueuedAt ? timeAgo(q.oldestQueuedAt) : "—"}</dd></div>
          </dl>
          {(processed !== null || failed !== null) && (
            <p className="mt-2 text-xs text-stone-500">
              Last run processed {processed ?? 0} job(s){failed ? `, ${failed} failed` : ""}
              {deferred ? `, ${deferred} requeued (the run hit its time limit; the next tick continues)` : ""}.
            </p>
          )}
          {lastError && <p className="mt-1 text-xs text-red-700">Last background error: {lastError}</p>}
        </section>

        <section>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">AI providers</h3>
            <Badge tone={ai.lastSuccess ? "green" : ai.lastError ? "red" : "neutral"}>{ai.lastSuccess ? `working · ${ai.lastSuccess.provider}` : ai.lastError ? "failing" : "not used yet"}</Badge>
          </div>
          {ai.lastSuccess && (
            <p className="mt-2 text-xs text-stone-600">
              Last successful call {timeAgo(ai.lastSuccess.at)} via {ai.lastSuccess.provider}
              {ai.lastSuccess.model ? ` (${ai.lastSuccess.model})` : ""}.
            </p>
          )}
          {ai.lastError && (
            <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <span className="font-medium">{ai.lastError.agent}</span> failed {timeAgo(ai.lastError.at)}: {ai.lastError.error}
            </p>
          )}
          {!ai.lastSuccess && !ai.lastError && <p className="mt-2 text-xs text-stone-500">No AI calls yet. Enable AI processing and use &ldquo;Test AI connection&rdquo; above.</p>}
        </section>
      </div>
    </Card>
  );
}

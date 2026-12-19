import { eq } from "drizzle-orm";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { resolveProviders } from "@/lib/ai";
import { chat } from "@/lib/ai/providers";
import { json, withAuth } from "@/lib/http";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Result = { provider: string; model: string; ok: boolean; latencyMs: number; error?: string; sample?: string };

/**
 * Sends a tiny, inbox-free prompt to each configured AI provider and returns the provider's own
 * response or error. Used by Settings so a broken key/quota/model is visible instead of silently
 * falling back to deterministic output.
 */
export const POST = withAuth(
  async (_req, auth) => {
    const [ws] = await db.select({ settings: workspaces.settings }).from(workspaces).where(eq(workspaces.id, auth.workspace.id));
    if (!ws?.settings?.aiProcessingAllowed) {
      return json({ ok: false, error: "AI processing is turned off. Enable it above first.", results: [] }, 400);
    }
    const configs = await resolveProviders(auth.workspace.id, "assistant");
    if (configs.length === 0) {
      return json({ ok: false, error: "No AI provider key is configured. Add your own key above or set a server-managed key.", results: [] }, 400);
    }
    const results: Result[] = await Promise.all(
      configs.map(async (cfg): Promise<Result> => {
        const started = Date.now();
        try {
          const r = await chat(
            [cfg],
            { system: "You are a connectivity health check. Reply only with JSON.", user: 'Return exactly {"ok":true}', json: true, maxTokens: 20, temperature: 0 },
            { retries: 0, timeoutMs: 6_000 },
          );
          return { provider: cfg.id, model: cfg.model, ok: true, latencyMs: Date.now() - started, sample: r.text.slice(0, 80) };
        } catch (e) {
          return { provider: cfg.id, model: cfg.model, ok: false, latencyMs: Date.now() - started, error: e instanceof Error ? e.message.slice(0, 300) : "failed" };
        }
      }),
    );
    return json({ ok: results.some((r) => r.ok), results });
  },
  { limit: 10, windowSec: 60 },
);

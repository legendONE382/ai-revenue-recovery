"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { api } from "@/lib/client";
import { buttonClass } from "./ui";

type Result = { provider: string; model: string; ok: boolean; latencyMs: number; error?: string; sample?: string };

export function AiTestButton() {
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setBusy(true);
    setError(null);
    setResults(null);
    try {
      const r = await api<{ ok: boolean; results: Result[] }>("/api/ai/test", "POST", {});
      setResults(r.results);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Test failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-lg border border-[var(--color-line)] bg-stone-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-stone-600">Send a tiny test prompt to each configured provider. Nothing from your inbox is sent.</p>
        <button disabled={busy} className={buttonClass("secondary", "sm")} onClick={run}>
          {busy && <Loader2 size={12} className="animate-spin" />} Test AI connection
        </button>
      </div>
      {error && <p className="mt-2 text-xs text-red-700">{error}</p>}
      {results && (
        <ul className="mt-2 space-y-1 text-xs">
          {results.map((r) => (
            <li key={r.provider} className={r.ok ? "text-emerald-800" : "text-red-700"}>
              <span className="font-medium capitalize">{r.provider}</span>
              {r.model ? <span className="text-stone-500"> · {r.model}</span> : null} — {r.ok ? `ok (${r.latencyMs} ms)` : r.error}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

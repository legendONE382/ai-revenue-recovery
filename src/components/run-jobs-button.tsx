"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { api } from "@/lib/client";
import { buttonClass } from "./ui";

type Run = { ran: boolean; processed: number; failed: number; deferred?: number; error?: string };

export function RunJobsButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="text-right">
      <button
        disabled={busy}
        className={buttonClass("secondary", "sm")}
        onClick={async () => {
          setBusy(true);
          setMsg(null);
          try {
            const r = await api<Run>("/api/jobs/run", "POST", {});
            setMsg(r.ran ? `Processed ${r.processed} job${r.processed === 1 ? "" : "s"}${r.deferred ? `, ${r.deferred} requeued for the next run` : ""}${r.failed ? `, ${r.failed} failed` : ""}.` : "A run is already in progress — try again in a few seconds.");
            router.refresh();
          } catch (e) {
            setMsg(e instanceof Error ? e.message : "Failed");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <Loader2 size={12} className="animate-spin" /> : <Play size={12} />} Run now
      </button>
      {msg && <p className="mt-1 text-[11px] text-stone-500">{msg}</p>}
    </div>
  );
}

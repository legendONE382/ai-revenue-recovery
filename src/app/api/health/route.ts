import { db } from "@/db";
import { sql } from "drizzle-orm";
import { configChecks } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Liveness + readiness: DB reachability and which optional/required features are configured. */
export async function GET() {
  try {
    await db.execute(sql`select 1`);
    const checks = configChecks();
    const missingRequired = checks.filter((c) => c.required && !c.ok).map((c) => c.key);
    const missingOptional = checks.filter((c) => !c.required && !c.ok).map((c) => c.key);
    return Response.json({
      ok: true,
      db: true,
      config: { ok: missingRequired.length === 0, missingRequired, missingOptional },
    });
  } catch {
    return Response.json({ ok: false, db: false }, { status: 500 });
  }
}

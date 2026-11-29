import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { pushSubscriptions } from "@/db/schema";
import { json, parseBody, withAuth } from "@/lib/http";

const Sub = z.object({ endpoint: z.string(), keys: z.object({ p256dh: z.string(), auth: z.string() }) });

export const POST = withAuth(
  async (req, auth) => {
    const { subscription } = await parseBody(req, z.object({ subscription: Sub }));
    await db.insert(pushSubscriptions).values({
      workspaceId: auth.workspace.id,
      userId: auth.user.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      userAgent: req.headers.get("user-agent"),
      lastUsedAt: new Date(),
    }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, lastUsedAt: new Date() } });
    return json({ ok: true });
  },
  { limit: 10 },
);

export const DELETE = withAuth(
  async (req, auth) => {
    const { endpoint } = await parseBody(req, z.object({ endpoint: z.string() }));
    await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.workspaceId, auth.workspace.id)));
    return json({ ok: true });
  },
  { limit: 10 },
);

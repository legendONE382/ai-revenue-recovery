import { json, withAuth } from "@/lib/http";
import { sendPush } from "@/lib/push";
export const POST = withAuth(async (_req, auth) => {
  const r = await sendPush(auth.workspace.id, { title: "Test notification", body: "Browser push is working.", url: "/app" });
  return json({ ok: true, ...r });
}, { limit: 5 });

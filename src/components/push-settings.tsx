"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { buttonClass } from "./ui";

export function PushSettings() {
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<string>("default");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    setSupported("serviceWorker" in navigator && "PushManager" in window);
    if ("Notification" in window) setPermission(Notification.permission);
  }, []);

  async function enable() {
    try {
      if (!supported) { setMsg("Push not supported in this browser."); return; }
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") { setMsg("Permission not granted."); return; }
      const reg = await navigator.serviceWorker.register("/sw.js");
      const vapid = await api<{ publicKey: string | null }>("/api/push/vapid", "GET");
      if (!vapid.publicKey) { setMsg("VAPID not configured."); return; }
      const sub = await (reg as any).pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid.publicKey) });
      await api("/api/push/subscribe", "POST", { subscription: sub.toJSON() });
      setMsg("Push enabled.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  }

  async function test() {
    try {
      const r = await api<{ ok: boolean; sent?: number; reason?: string }>("/api/push/test", "POST", {});
      setMsg(r.reason ? `Not sent: ${r.reason}` : `Sent to ${r.sent} device(s).`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  }

  async function disable() {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await (reg as any)?.pushManager?.getSubscription();
      if (sub) {
        await sub.unsubscribe();
        await api("/api/push/subscribe", "DELETE", { endpoint: sub.endpoint });
      }
      setMsg("Push disabled.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed");
    }
  }

  function urlBase64ToUint8Array(base64String: string) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
    return outputArray;
  }

  return (
    <div className="space-y-2 text-sm">
      <div>Status: {supported ? `supported (${permission})` : "not supported"}</div>
      <div className="flex gap-2">
        <button className={buttonClass("secondary", "sm")} onClick={enable}>Enable push</button>
        <button className={buttonClass("ghost", "sm")} onClick={test}>Test push</button>
        <button className={buttonClass("danger", "sm")} onClick={disable}>Disable</button>
      </div>
      {msg && <p className="text-xs text-stone-600">{msg}</p>}
    </div>
  );
}
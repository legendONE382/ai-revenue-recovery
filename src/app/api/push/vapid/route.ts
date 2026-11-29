import { json } from "@/lib/http";
export const GET = async () => json({ publicKey: process.env.VAPID_PUBLIC_KEY ?? null });

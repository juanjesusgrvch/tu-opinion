import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";

type Context = { params: Promise<{ token: string }> };

export async function GET(_request: Request, context: Context) {
  const { token } = await context.params;
  if (!/^\d{8}$/.test(token)) {
    return Response.json({ error: "Este enlace dinámico no existe o aún no está configurado." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const standalone = await adminDb.collection("dynamicLinks").doc(token).get();
  const snapshot = standalone.exists ? null : await adminDb.collection("clients").where("dynamicRedirectToken", "==", token).limit(1).get();
  const target = standalone.exists ? standalone.data()?.targetUrl : snapshot?.docs[0]?.data().dynamicRedirectUrl;
  let valid = false;
  try { const url = new URL(target); valid = ["http:", "https:"].includes(url.protocol); } catch { valid = false; }
  if (!valid) {
    return Response.json({ error: "Este enlace dinámico no existe o aún no está configurado." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.redirect(target, { status: 307, headers: { "Cache-Control": "no-store" } });
}

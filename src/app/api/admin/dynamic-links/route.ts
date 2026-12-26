import { randomInt } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebase-admin";
import { authErrorResponse, requireAdmin } from "@/lib/auth-admin";

const linkSchema = z.object({ id: z.string().regex(/^\d{8}$/).optional(), label: z.string().trim().max(80).default(""), targetUrl: z.string().trim().url().max(2048).refine((value) => ["http:", "https:"].includes(new URL(value).protocol)) });
async function newToken() {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const token = String(randomInt(10_000_000, 100_000_000));
    const [links, clients] = await Promise.all([
      adminDb.collection("dynamicLinks").doc(token).get(),
      adminDb.collection("clients").where("dynamicRedirectToken", "==", token).limit(1).get(),
    ]);
    if (!links.exists && clients.empty) return token;
  }
  throw new Error("No se pudo generar un enlace único.");
}
export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const snapshot = await adminDb.collection("dynamicLinks").orderBy("createdAt", "desc").get();
    const links = snapshot.docs.map((doc) => ({ id: doc.id, label: doc.data().label || "", targetUrl: doc.data().targetUrl || "", createdAt: doc.data().createdAt?.toDate?.().toISOString() ?? null, updatedAt: doc.data().updatedAt?.toDate?.().toISOString() ?? null }));
    return Response.json({ links });
  } catch (error) { return authErrorResponse(error); }
}
export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const parsed = linkSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Agrega una URL válida (http o https) y revisa el nombre." }, { status: 400 });
    const id = await newToken();
    await adminDb.collection("dynamicLinks").doc(id).create({ label: parsed.data.label, targetUrl: parsed.data.targetUrl, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
    return Response.json({ link: { id, label: parsed.data.label, targetUrl: parsed.data.targetUrl } }, { status: 201 });
  } catch (error) { return authErrorResponse(error); }
}

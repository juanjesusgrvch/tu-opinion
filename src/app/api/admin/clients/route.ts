import { randomBytes, randomInt } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebase-admin";
import { authErrorResponse, requireAdmin } from "@/lib/auth-admin";
import { normalizeSocialLinks } from "@/lib/client-utils";

const imageSchema = z.object({ url: z.string().url(), path: z.string().min(1).max(512) });
const buttonColorSchema = z.string().regex(/^#[\da-fA-F]{6}$/).default("#e4ff6b");
const menuButtonSchema = z.object({ label: z.string().trim().min(1).max(40), type: z.enum(["pdf", "images", "link"]), url: z.string().max(2048), path: z.string().max(512), images: z.array(imageSchema).max(20), color: buttonColorSchema }).superRefine((button, ctx) => {
  if (button.type === "link") { try { const url = new URL(button.url); if (!["http:", "https:"].includes(url.protocol)) throw new Error(); } catch { ctx.addIssue({ code: "custom", message: "URL externa inválida", path: ["url"] }); } }
  if (button.type === "pdf" && button.url && !button.url.startsWith("https://")) ctx.addIssue({ code: "custom", message: "PDF inválido", path: ["url"] });
});
const menuButtonsSchema = z.array(menuButtonSchema).max(2);
const socialLinksSchema = z.object({ instagram: z.string().trim().refine((value) => !value || /^https?:\/\//i.test(value)), facebook: z.string().trim().refine((value) => !value || /^https?:\/\//i.test(value)), linkedin: z.string().trim().refine((value) => !value || /^https?:\/\//i.test(value)), tiktok: z.string().trim().refine((value) => !value || /^https?:\/\//i.test(value)), youtube: z.string().trim().refine((value) => !value || /^https?:\/\//i.test(value)), whatsapp: z.string().trim().refine((value) => !value || /^https?:\/\//i.test(value)) }).partial().default({});
const createSchema = z.object({ slug: z.string().trim().min(1).max(70).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), placeName: z.string().trim().min(1).max(120), wifiSsid: z.string().max(128).default(""), wifiPassword: z.string().max(256).default(""), socialLinks: socialLinksSchema });
async function newRedirectToken() {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const token = String(randomInt(10_000_000, 100_000_000));
    const match = await adminDb.collection("clients").where("dynamicRedirectToken", "==", token).limit(1).get();
    if (match.empty) return token;
  }
  throw new Error("No se pudo generar un token de redirección único.");
}
export async function GET(request: Request) { try { await requireAdmin(request); const snapshot = await adminDb.collection("clients").orderBy("createdAt", "desc").get(); const clients = await Promise.all(snapshot.docs.map(async (doc) => { const data = doc.data(); const token = data.dynamicRedirectToken || await newRedirectToken(); if (!data.dynamicRedirectToken) await doc.ref.update({ dynamicRedirectToken: token }); return { ...data, slug: doc.id, socialLinks: normalizeSocialLinks(data.socialLinks), dynamicRedirectToken: token, dynamicRedirectUrl: data.dynamicRedirectUrl || "", menuButtons: (data.menuButtons || []).map((button: Record<string, unknown>) => ({ ...button, color: button.color || "#e4ff6b" })), wifiSsid: data.wifiSsid || "", wifiPassword: data.wifiPassword || "", bankAlias: data.bankAlias || "", wifiButtonColor: data.wifiButtonColor || "#e4ff6b", aliasButtonColor: data.aliasButtonColor || "#e4ff6b", createdAt: data.createdAt?.toDate?.().toISOString() ?? null, updatedAt: data.updatedAt?.toDate?.().toISOString() ?? null }; })); return Response.json({ clients }); } catch (error) { return authErrorResponse(error); } }
export async function POST(request: Request) { try { await requireAdmin(request); const parsed = createSchema.safeParse(await request.json()); if (!parsed.success) return Response.json({ error: "Revisa el nombre y el enlace del cliente." }, { status: 400 }); const { slug, placeName } = parsed.data; const ref = adminDb.collection("clients").doc(slug); if ((await ref.get()).exists) return Response.json({ error: "Ese slug ya está en uso." }, { status: 409 }); const now = FieldValue.serverTimestamp(); const client = { slug, placeName, pageTitle: "¿Te gusta este lugar?", googleMapsUrl: "", backgroundUrl: "", backgroundPath: "", menuButtons: [], wifiSsid: parsed.data.wifiSsid, wifiPassword: parsed.data.wifiPassword, bankAlias: "", wifiButtonColor: "#e4ff6b", aliasButtonColor: "#e4ff6b", socialLinks: parsed.data.socialLinks, privateCommentsToken: randomBytes(24).toString("base64url"), dynamicRedirectToken: await newRedirectToken(), dynamicRedirectUrl: "", createdAt: now, updatedAt: now }; await ref.create(client); return Response.json({ client: { ...client, menuButtons: [], createdAt: null, updatedAt: null } }, { status: 201 }); } catch (error) { return authErrorResponse(error); } }

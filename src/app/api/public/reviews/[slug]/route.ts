import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebase-admin";
import { DEFAULT_BUTTON_COLOR, normalizeSocialLinks } from "@/lib/client-utils";

const reviewSchema = z.object({
  stars: z.number().int().min(1).max(3),
  comment: z.string().trim().min(2).max(2000),
});
type Context = { params: Promise<{ slug: string }> };

export async function GET(_request: Request, context: Context) {
  const { slug } = await context.params;
  const snapshot = await adminDb.collection("clients").doc(slug).get();
  if (!snapshot.exists) return Response.json({ error: "Página no encontrada." }, { status: 404 });
  const data = snapshot.data()!;
  return Response.json({
    client: {
      slug: snapshot.id,
      placeName: data.placeName,
      pageTitle: data.pageTitle,
      googleMapsUrl: data.googleMapsUrl,
      backgroundUrl: data.backgroundUrl,
      menuButtons: (Array.isArray(data.menuButtons) ? data.menuButtons : []).map((button) => ({
        ...button,
        color: button?.color || DEFAULT_BUTTON_COLOR,
        images: Array.isArray(button?.images) ? button.images : [],
      })),
      wifiSsid: data.wifiSsid || "",
      wifiPassword: data.wifiPassword || "",
      bankAlias: data.bankAlias || "",
      wifiButtonColor: data.wifiButtonColor || DEFAULT_BUTTON_COLOR,
      aliasButtonColor: data.aliasButtonColor || DEFAULT_BUTTON_COLOR,
      socialLinks: normalizeSocialLinks(data.socialLinks),
    },
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, context: Context) {
  const { slug } = await context.params;
  const parsed = reviewSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Escribe un comentario de al menos 2 caracteres." }, { status: 400 });
  const clientRef = adminDb.collection("clients").doc(slug);
  if (!(await clientRef.get()).exists) return Response.json({ error: "Página no encontrada." }, { status: 404 });
  await clientRef.collection("privateReviews").add({ ...parsed.data, createdAt: FieldValue.serverTimestamp() });
  return Response.json({ ok: true }, { status: 201 });
}

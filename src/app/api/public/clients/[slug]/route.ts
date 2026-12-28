import { adminDb } from "@/lib/firebase-admin";
import { DEFAULT_BUTTON_COLOR, normalizeSocialLinks } from "@/lib/client-utils";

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
      dynamicRedirectToken: data.dynamicRedirectToken || "",
      dynamicRedirectUrl: data.dynamicRedirectUrl || "",
    },
  }, { headers: { "Cache-Control": "no-store" } });
}

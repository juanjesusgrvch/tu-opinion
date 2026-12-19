import { adminDb } from "@/lib/firebase-admin";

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
      catalogMode: data.catalogMode || "none",
      catalogButtonLabel: data.catalogButtonLabel || "Ver Menú",
      catalogPdfUrl: data.catalogPdfUrl || "",
      catalogPdfPath: data.catalogPdfPath || "",
      catalogImages: data.catalogImages || [],
      wifiSsid: data.wifiSsid || "",
      wifiPassword: data.wifiPassword || "",
    },
  }, { headers: { "Cache-Control": "no-store" } });
}

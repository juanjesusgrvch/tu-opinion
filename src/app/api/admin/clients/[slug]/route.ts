import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebase-admin";
import { authErrorResponse, requireAdmin } from "@/lib/auth-admin";
import { destroyCloudinaryAsset } from "@/lib/cloudinary";

const updateSchema = z.object({
  placeName: z.string().trim().min(1).max(120),
  pageTitle: z.string().trim().min(1).max(140),
  googleMapsUrl: z.string().trim().url(),
  backgroundUrl: z.string().url().or(z.literal("")),
  backgroundPath: z.string().max(240),
  catalogMode: z.enum(["none", "images", "pdf"]),
  catalogButtonLabel: z.string().trim().min(1).max(40),
  catalogPdfUrl: z.string().url().or(z.literal("")),
  catalogPdfPath: z.string().max(512),
  catalogImages: z.array(z.object({ url: z.string().url(), path: z.string().min(1).max(512) })).max(20),
  wifiSsid: z.string().max(128),
  wifiPassword: z.string().max(256),
}).partial().refine((value) => Object.keys(value).length > 0);

type Context = { params: Promise<{ slug: string }> };

function isCloudinaryAsset(publicId: unknown, slug: string, folder: "backgrounds" | "catalogs") {
  return typeof publicId === "string" && publicId.startsWith(`tu-opinion/${folder}/${slug}/`);
}

export async function PATCH(request: Request, context: Context) {
  try {
    await requireAdmin(request);
    const { slug } = await context.params;
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Los datos de la página no son válidos." }, { status: 400 });
    const ref = adminDb.collection("clients").doc(slug);
    const snapshot = await ref.get();
    if (!snapshot.exists) return Response.json({ error: "No encontramos ese cliente." }, { status: 404 });
    const previous = snapshot.data() || {};
    const assetsToDelete: Array<{ publicId: string; resourceType: "image" | "raw" }> = [];
    if (parsed.data.backgroundPath !== undefined && parsed.data.backgroundPath !== previous.backgroundPath && isCloudinaryAsset(previous.backgroundPath, slug, "backgrounds")) {
      assetsToDelete.push({ publicId: previous.backgroundPath, resourceType: "image" });
    }
    if (parsed.data.catalogPdfPath !== undefined && parsed.data.catalogPdfPath !== previous.catalogPdfPath && isCloudinaryAsset(previous.catalogPdfPath, slug, "catalogs")) {
      assetsToDelete.push({ publicId: previous.catalogPdfPath, resourceType: "raw" });
    }
    if (parsed.data.catalogImages !== undefined) {
      const retainedPaths = new Set(parsed.data.catalogImages.map((image) => image.path));
      for (const image of (previous.catalogImages || []) as Array<{ path?: string }>) {
        if (image.path && !retainedPaths.has(image.path) && isCloudinaryAsset(image.path, slug, "catalogs")) {
          assetsToDelete.push({ publicId: image.path, resourceType: "image" });
        }
      }
    }
    await Promise.all(assetsToDelete.map(({ publicId, resourceType }) => destroyCloudinaryAsset(publicId, resourceType)));
    await ref.update({ ...parsed.data, updatedAt: FieldValue.serverTimestamp() });
    return Response.json({ ok: true });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    await requireAdmin(request);
    const { slug } = await context.params;
    const clientRef = adminDb.collection("clients").doc(slug);
    const snapshot = await clientRef.get();
    if (!snapshot.exists) return Response.json({ error: "No encontramos ese cliente." }, { status: 404 });
    const client = snapshot.data() || {};
    const assets: Array<{ publicId: string; resourceType: "image" | "raw" }> = [];
    if (isCloudinaryAsset(client.backgroundPath, slug, "backgrounds")) assets.push({ publicId: client.backgroundPath, resourceType: "image" });
    if (isCloudinaryAsset(client.catalogPdfPath, slug, "catalogs")) assets.push({ publicId: client.catalogPdfPath, resourceType: "raw" });
    for (const image of (client.catalogImages || []) as Array<{ path?: string }>) {
      if (isCloudinaryAsset(image.path, slug, "catalogs")) assets.push({ publicId: image.path!, resourceType: "image" });
    }
    await Promise.all(assets.map(({ publicId, resourceType }) => destroyCloudinaryAsset(publicId, resourceType)));
    await adminDb.recursiveDelete(clientRef);
    return Response.json({ ok: true });
  } catch (error) {
    return authErrorResponse(error);
  }
}

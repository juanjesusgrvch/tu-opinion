import { z } from "zod";
import { authErrorResponse, requireAdmin } from "@/lib/auth-admin";
import { cloudinary } from "@/lib/cloudinary";

const signSchema = z.object({
  folder: z.string().max(160),
  resourceType: z.enum(["image", "raw", "auto"]),
});

export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const parsed = signSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Los datos de subida no son válidos." }, { status: 400 });

    const { folder, resourceType } = parsed.data;
    if (!/^tu-opinion\/(?:backgrounds|catalogs)\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(folder)) {
      return Response.json({ error: "La carpeta de subida no está permitida." }, { status: 400 });
    }
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret) {
      return Response.json({ error: "Cloudinary no está configurado en el servidor." }, { status: 500 });
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = cloudinary.utils.api_sign_request({ timestamp, folder }, apiSecret);
    return Response.json({ signature, timestamp, cloudName, apiKey, folder });
  } catch (error) {
    return authErrorResponse(error);
  }
}

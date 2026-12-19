import { z } from "zod";
import { authErrorResponse, requireAdmin } from "@/lib/auth-admin";
import { destroyCloudinaryAsset } from "@/lib/cloudinary";

const deleteSchema = z.object({
  publicId: z.string().min(1).max(512),
  resourceType: z.enum(["image", "raw"]),
});

export async function POST(request: Request) {
  try {
    await requireAdmin(request);
    const parsed = deleteSchema.safeParse(await request.json());
    if (!parsed.success || !/^tu-opinion\/(?:backgrounds|catalogs)\/[a-z0-9]+(?:-[a-z0-9]+)*\/.+$/.test(parsed.data?.publicId ?? "")) {
      return Response.json({ error: "El archivo indicado no es válido." }, { status: 400 });
    }
    await destroyCloudinaryAsset(parsed.data.publicId, parsed.data.resourceType);
    return Response.json({ ok: true });
  } catch (error) {
    return authErrorResponse(error);
  }
}

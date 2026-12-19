import "server-only";
import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

export { cloudinary };

export type CloudinaryResourceType = "image" | "raw";

export async function destroyCloudinaryAsset(publicId: string, resourceType: CloudinaryResourceType) {
  const result = await cloudinary.uploader.destroy(publicId, { resource_type: resourceType });
  if (result.result !== "ok" && result.result !== "not found") {
    throw new Error(`Cloudinary no pudo borrar ${publicId}: ${result.result}`);
  }
}

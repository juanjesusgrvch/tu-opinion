import { randomBytes } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebase-admin";
import { authErrorResponse, requireAdmin } from "@/lib/auth-admin";

const catalogImageSchema = z.object({
  url: z.string().trim().min(1).max(2048),
  path: z.string().trim().min(1).max(512),
});

const createSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(70)
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  placeName: z.string().trim().min(1).max(120),
  catalogMode: z.enum(["none", "images", "pdf"]).default("none"),
  catalogButtonLabel: z.string().trim().min(1).max(40).default("Ver Menú"),
  catalogPdfUrl: z.string().trim().max(2048).default(""),
  catalogPdfPath: z.string().trim().max(512).default(""),
  catalogImages: z.array(catalogImageSchema).max(20).default([]),
  wifiSsid: z.string().max(128).default(""),
  wifiPassword: z.string().max(256).default(""),
});

export async function GET(request: Request) {
  try {
    await requireAdmin(request);
    const snapshot = await adminDb.collection("clients").orderBy("createdAt", "desc").get();

    const clients = snapshot.docs.map((doc) => {
      const data = doc.data();
      return {
        ...data,
        slug: doc.id,
        catalogMode: data.catalogMode || "none",
        catalogButtonLabel: data.catalogButtonLabel || "Ver Menú",
        catalogPdfUrl: data.catalogPdfUrl || "",
        catalogPdfPath: data.catalogPdfPath || "",
        catalogImages: data.catalogImages || [],
        wifiSsid: data.wifiSsid || "",
        wifiPassword: data.wifiPassword || "",
        createdAt: data.createdAt?.toDate?.().toISOString() ?? null,
        updatedAt: data.updatedAt?.toDate?.().toISOString() ?? null,
      };
    });

    return Response.json({ clients });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAdmin(request);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return Response.json({ error: "JSON inválido en la petición." }, { status: 400 });
    }

    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return Response.json({ error: "Revisa el nombre y el enlace del cliente." }, { status: 400 });
    }

    const { slug, placeName } = parsed.data;
    const ref = adminDb.collection("clients").doc(slug);
    if ((await ref.get()).exists) {
      return Response.json({ error: "Ese slug ya está en uso." }, { status: 409 });
    }

    const now = FieldValue.serverTimestamp();
    const client = {
      slug,
      placeName,
      pageTitle: "¿Te gusta este lugar?",
      googleMapsUrl: "",
      backgroundUrl: "",
      backgroundPath: "",
      catalogMode: parsed.data.catalogMode,
      catalogButtonLabel: parsed.data.catalogButtonLabel,
      catalogPdfUrl: parsed.data.catalogPdfUrl,
      catalogPdfPath: parsed.data.catalogPdfPath,
      catalogImages: parsed.data.catalogImages,
      wifiSsid: parsed.data.wifiSsid,
      wifiPassword: parsed.data.wifiPassword,
      privateCommentsToken: randomBytes(24).toString("base64url"),
      createdAt: now,
      updatedAt: now,
    };

    await ref.create(client);
    return Response.json(
      { client: { ...client, createdAt: null, updatedAt: null } },
      { status: 201 },
    );
  } catch (error) {
    return authErrorResponse(error);
  }
}
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { adminDb } from "@/lib/firebase-admin";
import { authErrorResponse, requireAdmin } from "@/lib/auth-admin";

type Context = { params: Promise<{ id: string }> };
const updateSchema = z.object({ label: z.string().trim().max(80), targetUrl: z.string().trim().url().max(2048).refine((value) => ["http:", "https:"].includes(new URL(value).protocol)) });
export async function PATCH(request: Request, context: Context) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    if (!/^\d{8}$/.test(id)) return Response.json({ error: "Enlace inválido." }, { status: 400 });
    const parsed = updateSchema.safeParse(await request.json());
    if (!parsed.success) return Response.json({ error: "Agrega una URL válida (http o https) y revisa el nombre." }, { status: 400 });
    const ref = adminDb.collection("dynamicLinks").doc(id);
    if (!(await ref.get()).exists) return Response.json({ error: "Ese enlace ya no existe." }, { status: 404 });
    await ref.update({ ...parsed.data, updatedAt: FieldValue.serverTimestamp() });
    return Response.json({ link: { id, ...parsed.data } });
  } catch (error) { return authErrorResponse(error); }
}
export async function DELETE(request: Request, context: Context) {
  try {
    await requireAdmin(request);
    const { id } = await context.params;
    if (!/^\d{8}$/.test(id)) return Response.json({ error: "Enlace inválido." }, { status: 400 });
    await adminDb.collection("dynamicLinks").doc(id).delete();
    return Response.json({ ok: true });
  } catch (error) { return authErrorResponse(error); }
}

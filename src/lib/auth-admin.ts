import "server-only";
import { adminAuth } from "@/lib/firebase-admin";
import type { DecodedIdToken } from "firebase-admin/auth";

export class ApiAuthError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireAdmin(request: Request): Promise<DecodedIdToken> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!adminEmail) throw new ApiAuthError(500, "La cuenta administradora no está configurada.");

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) throw new ApiAuthError(401, "Autenticación requerida.");
  const idToken = authorization.slice(7).trim();
  if (!idToken) throw new ApiAuthError(401, "Autenticación requerida.");
  let decoded: DecodedIdToken;
  try {
    decoded = await adminAuth.verifyIdToken(idToken);
  } catch {
    throw new ApiAuthError(401, "Token de acceso inválido.");
  }
  if (decoded.email_verified !== true || decoded.email?.trim().toLowerCase() !== adminEmail) {
    throw new ApiAuthError(403, "No tienes permiso para acceder.");
  }
  return decoded;
}

export function authErrorResponse(error: unknown) {
  if (error instanceof ApiAuthError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  console.error("Admin API error", error);
  return Response.json({ error: "Ocurrió un error inesperado." }, { status: 500 });
}

import "server-only";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

const firebaseJwks = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

export class ApiAuthError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireAdmin(
  request: Request,
): Promise<JWTPayload & { email?: string; email_verified?: boolean }> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!adminEmail) {
    throw new ApiAuthError(500, "La cuenta administradora no está configurada.");
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) {
    throw new ApiAuthError(500, "El proyecto de Firebase no está configurado.");
  }

  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) {
    throw new ApiAuthError(401, "Autenticación requerida.");
  }

  const idToken = authorization.slice(7).trim();
  if (!idToken) {
    throw new ApiAuthError(401, "Autenticación requerida.");
  }

  let decoded: JWTPayload & { email?: string; email_verified?: boolean };
  try {
    const verified = await jwtVerify(idToken, firebaseJwks, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
    });
    decoded = verified.payload as typeof decoded;
  } catch {
    throw new ApiAuthError(401, "Token de acceso inválido.");
  }

  if (
    !decoded.sub?.trim() ||
    decoded.email_verified !== true ||
    decoded.email?.trim().toLowerCase() !== adminEmail
  ) {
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
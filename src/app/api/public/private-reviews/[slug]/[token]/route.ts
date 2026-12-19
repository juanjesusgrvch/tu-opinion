import { timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/firebase-admin";

type Context = { params: Promise<{ slug: string; token: string }> };

function safeTokenMatch(expected: string, received: string) {
  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(received);
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
}

export async function GET(request: Request, context: Context) {
  const { slug, token } = await context.params;
  const url = new URL(request.url);
  const requestedPage = Number(url.searchParams.get("page") || 1);
  const page = Number.isFinite(requestedPage) ? Math.max(1, Math.floor(requestedPage)) : 1;
  const clientRef = adminDb.collection("clients").doc(slug);
  const clientSnapshot = await clientRef.get();
  if (!clientSnapshot.exists || !safeTokenMatch(clientSnapshot.data()?.privateCommentsToken || "", token)) {
    return Response.json({ error: "Página no encontrada." }, { status: 404 });
  }
  const reviewsRef = clientRef.collection("privateReviews");
  const [count, reviews] = await Promise.all([
    reviewsRef.count().get(),
    reviewsRef.orderBy("createdAt", "desc").offset((page - 1) * 10).limit(10).get(),
  ]);
  const total = count.data().count;
  return Response.json({
    placeName: clientSnapshot.data()?.placeName,
    googleMapsUrl: clientSnapshot.data()?.googleMapsUrl || "",
    reviews: reviews.docs.map((doc) => {
      const data = doc.data();
      return { id: doc.id, stars: data.stars, comment: data.comment, createdAt: data.createdAt?.toDate?.().toISOString() ?? null };
    }),
    page,
    totalPages: Math.max(1, Math.ceil(total / 10)),
    total,
  }, { headers: { "Cache-Control": "no-store" } });
}

import { Suspense } from "react";
import { connection } from "next/server";
import { PrivateReviewsPage } from "@/components/private-reviews-page";
import { notFound } from "next/navigation";
import { GET as getPrivateReviews } from "@/app/api/public/private-reviews/[slug]/[token]/route";

export const instant = false;

export default function PrivateReviewsRoute({ params }: { params: Promise<{ slug: string; token: string }> }) {
  return <Suspense fallback={<main className="private-shell"><section className="private-main"><div className="reviews-loading">Cargando comentarios…</div></section></main>}>
    <PrivateReviewsContent params={params} />
  </Suspense>;
}

async function PrivateReviewsContent({ params }: { params: Promise<{ slug: string; token: string }> }) {
  await connection();
  const { slug, token } = await params;
  const response = await getPrivateReviews(new Request("http://internal/api?page=1"), { params: Promise.resolve({ slug, token }) });
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error("No se pudieron cargar los comentarios privados.");
  const initialData = await response.json();
  return <PrivateReviewsPage slug={slug} token={token} initialData={initialData} />;
}

import { Suspense } from "react";
import { connection } from "next/server";
import { PublicReviewPage } from "@/components/public-review-page";
import { notFound } from "next/navigation";
import { GET as getPublicClient } from "@/app/api/public/reviews/[slug]/route";

export const instant = false;

export default function ReviewPage({ params }: { params: Promise<{ slug: string }> }) {
  return <Suspense fallback={<div className="public-loading"><span>Cargando página…</span></div>}>
    <PublicReviewContent params={params} />
  </Suspense>;
}

async function PublicReviewContent({ params }: { params: Promise<{ slug: string }> }) {
  await connection();
  const { slug } = await params;
  const response = await getPublicClient(new Request("http://internal"), { params: Promise.resolve({ slug }) });
  if (!response.ok) notFound();
  const { client } = await response.json();
  return <PublicReviewPage slug={slug} initialClient={client} />;
}

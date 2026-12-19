"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, LoaderCircle, MessageSquareText, Star } from "lucide-react";

type Review = { id: string; stars: number; comment: string; createdAt: string | null };
type Payload = { placeName: string; googleMapsUrl?: string; reviews: Review[]; page: number; totalPages: number; total: number };

export function PrivateReviewsPage({ slug, token, initialData }: { slug: string; token: string; initialData: Payload }) {
  const [data, setData] = useState<Payload | null>(initialData);
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [notFound, setNotFound] = useState(false);
  const currentData = page === initialData.page ? initialData : data;
  const loading = !currentData || currentData.page !== page;

  useEffect(() => {
    if (page === initialData.page) return;
    let cancelled = false;
    fetch(`/api/public/private-reviews/${encodeURIComponent(slug)}/${encodeURIComponent(token)}?page=${page}`, { cache: "no-store" })
      .then(async (response) => { if (response.status === 404) throw new Error("not-found"); if (!response.ok) throw new Error("error"); return response.json(); })
      .then((payload: Payload) => { if (!cancelled) setData(payload); })
      .catch((error: Error) => { if (!cancelled && error.message === "not-found") setNotFound(true); })
      .finally(() => undefined);
    return () => { cancelled = true; };
  }, [slug, token, page, initialData.page]);

  if (notFound) return <main className="private-not-found"><div className="brand-mark">Tu opinión <span>me importa</span></div><div className="not-found-icon">×</div><h1>Este enlace no es válido.</h1><p>Comprueba que el enlace privado esté completo.</p></main>;

  return <main className="private-shell"><header className="private-header"><a className="brand-mark" href="/">Tu opinión <span>me importa</span></a><span className="private-label"><span className="status-dot" /> ESPACIO PRIVADO</span></header>
    <section className="private-main"><div className="eyebrow">CENTRO DE OPINIONES</div><h1><span>{currentData?.placeName || "Comentarios privados"}</span></h1><p className="private-lede">(No aparecerán en tu página de Google Maps).</p>
      <div className="reviews-toolbar"><div><MessageSquareText size={17} /><b>Comentarios</b><span>{currentData?.total ?? "—"}</span></div><span>ORDENADOS POR MÁS RECIENTES</span></div>
      {loading ? <div className="reviews-loading"><LoaderCircle className="spin" size={22} /></div> : currentData?.reviews.length ? <div className="review-list">{currentData.reviews.map((review, index) => {
        const isExpanded = expanded.has(review.id); const isLong = review.comment.length > 160;
        const date = review.createdAt ? new Intl.DateTimeFormat("es-AR", { day: "numeric", month: "long", year: "numeric" }).format(new Date(review.createdAt)) : "Recién enviado";
        return <article className="private-review-card" key={review.id} style={{ animationDelay: `${index * 50}ms` }}><div className="review-card-top"><div className="private-stars">{[1, 2, 3, 4, 5].map((star) => <Star className={star <= review.stars ? "filled" : "empty"} key={star} size={15} strokeWidth={1.7} fill={star <= review.stars ? "currentColor" : "transparent"} />)}<span>{review.stars}/5</span></div><time>{date}</time></div><p>{isLong && !isExpanded ? `${review.comment.slice(0, 160).trimEnd()}…` : review.comment}</p>{isLong && <button className="expand-review" onClick={() => setExpanded((current) => { const next = new Set(current); if (next.has(review.id)) next.delete(review.id); else next.add(review.id); return next; })}>{isExpanded ? "Ver menos" : "Ver más"}</button>}</article>;
      })}</div> : <div className="empty-reviews"><div><MessageSquareText size={23} /></div><h2>Aún no hay comentarios</h2><p>Cuando alguien deje una opinión privada, aparecerá en este espacio.</p></div>}
      {currentData && currentData.totalPages > 1 && <div className="pagination"><span>PÁGINA {page} DE {currentData.totalPages}</span><div><button aria-label="Página anterior" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={17} /></button><button aria-label="Página siguiente" disabled={page >= currentData.totalPages || loading} onClick={() => setPage((value) => value + 1)}><ChevronRight size={17} /></button></div></div>}
      {currentData?.googleMapsUrl && <a className="google-reviews-button" href={currentData.googleMapsUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Ir a reseñas de Google</a>}
    </section><footer className="private-footer"><span>LOS COMENTARIOS SON PRIVADOS</span><span>HECHO POR <b>Juan Jesus</b></span></footer>
  </main>;
}

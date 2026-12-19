"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, FileText, LoaderCircle, MessageCircle, Star, Wifi } from "lucide-react";

type PageData = {
  slug: string; placeName: string; pageTitle: string; googleMapsUrl: string; backgroundUrl: string;
  catalogMode: "none" | "images" | "pdf"; catalogButtonLabel: string; catalogPdfUrl: string;
  catalogPdfPath: string; catalogImages: Array<{ url: string; path: string }>; wifiSsid: string; wifiPassword: string;
};

export function PublicReviewPage({ slug, initialClient }: { slug: string; initialClient: PageData }) {
  const [client, setClient] = useState<PageData | null>(initialClient);
  const [loadError, setLoadError] = useState(false);
  const [stars, setStars] = useState(0);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [catalogIndex, setCatalogIndex] = useState(0);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [wifiCopied, setWifiCopied] = useState(false);
  const dragStart = useRef<number | null>(null);
  const catalogImageCount = client?.catalogImages.length ?? 0;

  useEffect(() => {
    if (initialClient) return;
    fetch(`/api/public/clients/${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then(async (response) => { if (!response.ok) throw new Error("missing"); return response.json(); })
      .then(({ client: value }: { client: PageData }) => setClient(value))
      .catch(() => setLoadError(true));
  }, [slug, initialClient]);

  function chooseStars(value: number) {
    setStars(value);
    if (value >= 4 && client?.googleMapsUrl) window.location.assign(client.googleMapsUrl);
  }

  useEffect(() => {
    if (!catalogOpen) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setCatalogOpen(false);
      if (event.key === "ArrowLeft") setCatalogIndex((index) => (index - 1 + catalogImageCount) % catalogImageCount);
      if (event.key === "ArrowRight") setCatalogIndex((index) => (index + 1) % catalogImageCount);
    }
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKey);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", handleKey); };
  }, [catalogOpen, catalogImageCount]);

  function startDrag(event: React.PointerEvent<HTMLDivElement>) {
    dragStart.current = event.clientX;
    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function moveDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (dragStart.current !== null) setDragOffset(event.clientX - dragStart.current);
  }

  function endDrag() {
    if (dragStart.current === null || catalogImageCount === 0) return;
    if (Math.abs(dragOffset) > 55) {
      setCatalogIndex((index) => dragOffset < 0
        ? (index + 1) % catalogImageCount
        : (index - 1 + catalogImageCount) % catalogImageCount);
    }
    dragStart.current = null;
    setDragOffset(0);
    setDragging(false);
  }

  async function copyWifiPassword() {
    if (!client?.wifiPassword) return;
    try {
      await navigator.clipboard.writeText(client.wifiPassword);
      setWifiCopied(true);
      window.setTimeout(() => setWifiCopied(false), 2000);
    } catch {
      setError("No se pudo copiar la contraseña de Wi‑Fi.");
    }
  }

  async function submitReview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSending(true); setError("");
    try {
      const response = await fetch(`/api/public/reviews/${encodeURIComponent(slug)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stars, comment }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo enviar tu comentario.");
      setSent(true);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo enviar tu comentario."); }
    finally { setSending(false); }
  }

  if (!client && !loadError) return <main className="public-loading"><LoaderCircle className="spin" size={24} /></main>;
  if (!client) return <main className="public-missing"><div className="missing-mark public-brand">Tu opinión <span>me importa</span></div><h1>Esta página no está disponible.</h1><p>Revisa el enlace o vuelve a intentarlo más tarde.</p></main>;

  return <main className="review-page-shell">
   <section className="review-experience" style={client.backgroundUrl ? { backgroundImage: `url("${client.backgroundUrl}")` } : undefined}>
    <div className="review-image-blur" style={client.backgroundUrl ? { backgroundImage: `url("${client.backgroundUrl}")` } : undefined} />
    <div className="review-vignette" />
    <div className="review-content">
      <div className="review-brand">Tu opinión <span>me importa</span></div>
      <div className="review-place"><div className="place-line" /><p>{client.placeName}</p><div className="place-line" /></div>
      <h1>{sent ? <>¡Gracias por<br /><em>compartir!</em></> : client.pageTitle}</h1>
      {!sent && <>
        <p className="review-subtitle">¿Cómo estuvo tu visita?</p>
        <div className="rating-stars" role="radiogroup" aria-label="Califica tu experiencia" onMouseLeave={() => setHovered(0)}>
          {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" role="radio" aria-checked={stars === value} aria-label={`${value} ${value === 1 ? "estrella" : "estrellas"}`} className={value <= (hovered || stars) ? "selected" : ""} onMouseEnter={() => setHovered(value)} onFocus={() => setHovered(value)} onBlur={() => setHovered(0)} onClick={() => chooseStars(value)}><Star size={32} fill="currentColor" strokeWidth={1.4} /></button>)}
        </div>
        <div className="rating-caption">{stars ? ["No fue lo esperado", "Podría ser mejor", "Estuvo bien", "¡Nos encantó!", "¡Inolvidable!"][stars - 1] : "TOCA PARA CALIFICAR"}</div>
        {client.catalogMode === "pdf" && client.catalogPdfUrl && <a className="catalog-primary-button" href={client.catalogPdfUrl} target="_blank" rel="noopener noreferrer"><FileText size={17} /> {client.catalogButtonLabel || "Ver Menú"}<ArrowUpRight size={15} /></a>}
        {client.catalogMode === "images" && client.catalogImages.length > 0 && <button type="button" className="catalog-primary-button" onClick={() => { setCatalogIndex(0); setCatalogOpen(true); }}><BookOpen size={17} /> {client.catalogButtonLabel || "Ver Menú"}<ArrowUpRight size={15} /></button>}
        {stars > 0 && stars <= 3 && <form className="private-feedback" onSubmit={submitReview}>
          <label htmlFor="private-comment"><MessageCircle size={16} /> Cuéntanos qué podemos mejorar</label>
          <textarea id="private-comment" value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Tu opinión nos ayuda a crecer…" maxLength={2000} required minLength={2} />
          <div className="feedback-meta"><span>Tu mensaje será privado.</span><span>{comment.length}/2000</span></div>
          {error && <div className="feedback-error">{error}</div>}
          <button type="submit" disabled={sending || comment.trim().length < 2}>{sending ? <><LoaderCircle className="spin" size={16} /> Enviando…</> : <>Enviar comentario <ArrowUpRight size={16} /></>}</button>
        </form>}
      </>}
      {sent && <div className="thankyou-badge"><Check size={16} /> TU MENSAJE FUE ENVIADO DE FORMA PRIVADA</div>}
      {client.wifiSsid.trim() && <div className="wifi-public-card"><div className="wifi-public-icon"><Wifi size={18} /></div><div className="wifi-public-copy"><span>WIFI DEL LOCAL</span><b>{client.wifiSsid}</b></div>{client.wifiPassword && <button type="button" onClick={copyWifiPassword}>{wifiCopied ? <><Check size={14} /> ¡Copiada!</> : <>Copiar clave</>}</button>}</div>}
      <div className="review-footer"><span>GRACIAS POR AYUDARNOS A CRECER</span><span>HECHO POR <b>Juan Jesus</b></span></div>
    </div>
   </section>
    {catalogOpen && client.catalogImages.length > 0 && <div className="catalog-viewer" role="dialog" aria-modal="true" aria-label="Catálogo de imágenes" onMouseDown={(event) => { if (event.target === event.currentTarget) setCatalogOpen(false); }}>
      <button type="button" className="catalog-close" aria-label="Cerrar catálogo" onClick={() => setCatalogOpen(false)}><span>ESC</span><b>×</b></button>
      <div className="catalog-viewer-top"><span>{client.placeName}</span><span>MENÚ / CATÁLOGO</span></div>
      <button type="button" className="catalog-arrow catalog-arrow-left" aria-label="Imagen anterior" onClick={() => setCatalogIndex((index) => (index - 1 + client.catalogImages.length) % client.catalogImages.length)}><ArrowLeft size={19} /></button>
      <div className={`catalog-page ${dragging ? "is-dragging" : ""}`} style={{ transform: dragOffset ? `translateX(${dragOffset * 0.42}px) perspective(1200px) rotateY(${dragOffset < 0 ? -Math.min(Math.abs(dragOffset) / 12, 12) : Math.min(dragOffset / 12, 12)}deg) scale(${1 - Math.min(Math.abs(dragOffset) / 2200, 0.07)})` : undefined }} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <div className="catalog-page-art" role="img" aria-label={`Página ${catalogIndex + 1} del catálogo`} style={{ backgroundImage: `url("${client.catalogImages[catalogIndex].url}")` }} />
        <span className="catalog-page-number">{String(catalogIndex + 1).padStart(2, "0")}</span>
      </div>
      <button type="button" className="catalog-arrow catalog-arrow-right" aria-label="Imagen siguiente" onClick={() => setCatalogIndex((index) => (index + 1) % client.catalogImages.length)}><ArrowRight size={19} /></button>
      <div className="catalog-viewer-bottom"><span>DESLIZA PARA EXPLORAR</span><div>{String(catalogIndex + 1).padStart(2, "0")} <i>/</i> {String(client.catalogImages.length).padStart(2, "0")}</div><span>{client.catalogButtonLabel.toUpperCase()}</span></div>
    </div>}
  </main>;
}

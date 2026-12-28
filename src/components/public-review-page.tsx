"use client";

import { useEffect, useState, type CSSProperties } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, ArrowUpRight, BookOpen, Check, FileText, LoaderCircle, MessageCircle, Star, Wifi, X } from "lucide-react";
import { CatalogImageFlipbook } from "@/components/catalog-image-flipbook";
import { DEFAULT_BUTTON_COLOR, type MenuButton } from "@/lib/client-utils";

type PageData = {
  slug: string; placeName: string; pageTitle: string; googleMapsUrl: string; backgroundUrl: string;
  menuButtons: MenuButton[]; wifiSsid: string; wifiPassword: string; bankAlias: string;
  wifiButtonColor: string; aliasButtonColor: string;
  socialLinks?: { instagram?: string; facebook?: string; linkedin?: string; tiktok?: string; youtube?: string; whatsapp?: string };
};
const socials = [
  { key: "instagram", label: "Instagram", path: <><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="18" cy="6" r=".8" fill="currentColor" stroke="none"/></> },
  { key: "facebook", label: "Facebook", path: <path d="M14 21v-8h3l.5-4H14V7c0-1.2.4-2 2-2h2V1.4C17.3 1.2 16.3 1 15 1c-3.2 0-5 1.9-5 5.4V9H7v4h3v8z"/> },
  { key: "linkedin", label: "LinkedIn", path: <><path d="M5 9v12M5 5v.1M10 21v-7c0-2.8 5-3.2 5 0v7M10 9v12M19 21v-7c0-6-8-6-9-2"/></> },
  { key: "tiktok", label: "TikTok", path: <path d="M15 3v11a4 4 0 1 1-4-4M15 3c.5 3 2.5 5 5 5"/> },
  { key: "youtube", label: "YouTube", path: <><rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor" stroke="none"/></> },
  { key: "whatsapp", label: "WhatsApp", path: <><path d="M20.5 11.8a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.4-4.7A8.5 8.5 0 1 1 20.5 11.8Z"/><path d="M8 7.5c.3-.5.7-.5 1-.5l.6 1.6-.7.9c.6 1.2 1.4 2 2.6 2.6l.9-.7 1.6.6c.1.4 0 .8-.4 1.1-.6.6-1.4.7-2.3.4-2.1-.7-4-2.6-4.7-4.7-.3-.9-.1-1.7.4-2.3Z"/></> },
] as const;

function isSafeHttpUrl(value: string) {
  try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
}

export function PublicReviewPage({ slug, initialClient }: { slug: string; initialClient: PageData }) {
  const [client, setClient] = useState<PageData | null>(initialClient);
  const [loadError, setLoadError] = useState(false);
  const [stars, setStars] = useState(0);
  const [hovered, setHovered] = useState(0);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [activeMenu, setActiveMenu] = useState<MenuButton | null>(null);
  const [catalogIndex, setCatalogIndex] = useState(0);
  const [wifiCopied, setWifiCopied] = useState(false);
  const [aliasCopied, setAliasCopied] = useState(false);
  const catalogImageCount = activeMenu?.images.length ?? 0;
  const menuButtons = Array.isArray(client?.menuButtons)
    ? client.menuButtons.filter((button) => button && typeof button === "object").map((button) => ({ ...button, images: Array.isArray(button.images) ? button.images : [] }))
    : [];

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
    if (!activeMenu) return;
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setActiveMenu(null);
      if (event.key === "ArrowLeft") setCatalogIndex((index) => (index - 1 + catalogImageCount) % catalogImageCount);
      if (event.key === "ArrowRight") setCatalogIndex((index) => (index + 1) % catalogImageCount);
    }
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKey);
    return () => { document.body.style.overflow = ""; window.removeEventListener("keydown", handleKey); };
  }, [activeMenu, catalogImageCount]);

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

  async function copyBankAlias() {
    if (!client?.bankAlias) return;
    try {
      await navigator.clipboard.writeText(client.bankAlias);
      setAliasCopied(true);
      window.setTimeout(() => setAliasCopied(false), 2000);
    } catch {
      setError("No se pudo copiar el alias.");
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
    <div className="review-background-layer" aria-hidden="true">
      {client.backgroundUrl && <Image src={client.backgroundUrl} alt="" fill priority sizes="100vw" className="review-background-image" />}
      <div className="review-vignette" />
    </div>
    <section className="review-content">
      <div className="review-brand">Tu opinión <span>me importa</span></div>
      <div className="review-place"><div className="place-line" /><p>{client.placeName}</p><div className="place-line" /></div>
      <h1>{sent ? <>¡Gracias por<br /><em>compartir!</em></> : client.pageTitle}</h1>
      {!sent && <>
        <p className="review-subtitle">¿Cómo estuvo tu visita?</p>
        <div className="rating-stars" role="radiogroup" aria-label="Califica tu experiencia" onMouseLeave={() => setHovered(0)}>
          {[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" role="radio" aria-checked={stars === value} aria-label={`${value} ${value === 1 ? "estrella" : "estrellas"}`} className={value <= (hovered || stars) ? "selected" : ""} onMouseEnter={() => setHovered(value)} onFocus={() => setHovered(value)} onBlur={() => setHovered(0)} onClick={() => chooseStars(value)}><Star size={42} fill="currentColor" strokeWidth={1.4} /></button>)}
        </div>
        <div className="rating-caption">{stars ? ["No fue lo esperado", "Podría ser mejor", "Estuvo bien", "¡Nos encantó!", "¡Inolvidable!"][stars - 1] : "TOCA PARA CALIFICAR"}</div>
        {(Array.isArray(menuButtons) ? menuButtons : []).map((button, index) => { const colorStyle = { "--button-color": button.color || DEFAULT_BUTTON_COLOR } as CSSProperties; return button.type === "link" || button.type === "pdf" ? <a key={index} style={colorStyle} className="catalog-primary-button" href={isSafeHttpUrl(button.url) ? button.url : undefined} target="_blank" rel="noopener noreferrer" aria-disabled={!isSafeHttpUrl(button.url)} onClick={(event) => { if (!isSafeHttpUrl(button.url)) event.preventDefault(); }}>{button.type === "pdf" ? <FileText size={17} /> : <ArrowUpRight size={17} />} {button.label}<ArrowUpRight size={15} /></a> : <button key={index} style={colorStyle} type="button" className="catalog-primary-button" disabled={!button.images.length} onClick={() => { setCatalogIndex(0); setActiveMenu(button); }}><BookOpen size={17} /> {button.label}<ArrowUpRight size={15} /></button>; })}
        {stars > 0 && stars <= 3 && <form className="private-feedback" onSubmit={submitReview}>
          <label htmlFor="private-comment"><MessageCircle size={16} /> Cuéntanos qué podemos mejorar</label>
          <textarea id="private-comment" value={comment} onChange={(event) => setComment(event.target.value)} placeholder="Tu opinión nos ayuda a crecer…" maxLength={2000} required minLength={2} />
          <div className="feedback-meta"><span>Tu mensaje será privado.</span><span>{comment.length}/2000</span></div>
          {error && <div className="feedback-error">{error}</div>}
          <button type="submit" disabled={sending || comment.trim().length < 2}>{sending ? <><LoaderCircle className="spin" size={16} /> Enviando…</> : <>Enviar comentario <ArrowUpRight size={16} /></>}</button>
        </form>}
      </>}
      {sent && <div className="thankyou-badge"><Check size={16} /> TU MENSAJE FUE ENVIADO DE FORMA PRIVADA</div>}
      {client.wifiSsid.trim() && <div className="wifi-public-card"><div className="wifi-public-icon"><Wifi size={18} /></div><div className="wifi-public-copy"><span>WIFI DEL LOCAL</span><b>{client.wifiSsid}</b></div>{client.wifiPassword && <button style={{ "--button-color": client.wifiButtonColor || DEFAULT_BUTTON_COLOR } as CSSProperties} type="button" onClick={copyWifiPassword}>{wifiCopied ? <><Check size={14} /> ¡Copiada!</> : <>Copiar clave</>}</button>}</div>}
      {client.bankAlias?.trim() && <div className="wifi-public-card alias-public-card"><div className="wifi-public-icon"><span className="alias-icon-mark">$</span></div><div className="wifi-public-copy"><span>ALIAS PARA TRANSFERENCIAS</span><b>{client.bankAlias}</b></div><button style={{ "--button-color": client.aliasButtonColor || DEFAULT_BUTTON_COLOR } as CSSProperties} type="button" onClick={copyBankAlias}>{aliasCopied ? <><Check size={14} /> ¡Copiado!</> : <>Copiar alias</>}</button></div>}
      {socials.some(({ key }) => client.socialLinks?.[key]?.trim()) && <div className="review-social-links" aria-label="Redes sociales">{socials.map(({ key, label, path }) => { const url = client.socialLinks?.[key]?.trim(); return url && isSafeHttpUrl(url) ? <a key={key} href={url} target="_blank" rel="noopener noreferrer" aria-label={label}><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{path}</svg></a> : null; })}</div>}
      <div className="review-footer"><span>GRACIAS POR AYUDARNOS A CRECER</span><span>HECHO POR <b>Juan Jesus</b></span></div>
    </section>
    {activeMenu && <div className="catalog-viewer" role="dialog" aria-modal="true" aria-label={activeMenu.label} onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveMenu(null); }}>
      <button type="button" className="catalog-close" aria-label="Cerrar" onClick={() => setActiveMenu(null)}><X size={18} /></button>
      <header className="catalog-viewer-top"><span>{client.placeName}</span><span>{activeMenu.label}</span></header>
      <div className="catalog-viewer-main images-mode"><button type="button" className="catalog-arrow catalog-arrow-left" aria-label="Imagen anterior" onClick={() => setCatalogIndex((index) => (index - 1 + catalogImageCount) % catalogImageCount)}><ArrowLeft size={19} /></button><CatalogImageFlipbook images={activeMenu.images} index={catalogIndex} onIndexChange={setCatalogIndex} /><button type="button" className="catalog-arrow catalog-arrow-right" aria-label="Imagen siguiente" onClick={() => setCatalogIndex((index) => (index + 1) % catalogImageCount)}><ArrowRight size={19} /></button></div>
      <footer className="catalog-viewer-bottom"><span>DESLIZA PARA EXPLORAR</span><div>{String(catalogIndex + 1).padStart(2, "0")} <i>/</i> {String(catalogImageCount).padStart(2, "0")}</div><span>{activeMenu.label.toUpperCase()}</span></footer>
    </div>}
  </main>;
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import QRCode from "qrcode";
import Image from "next/image";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import {
  ArrowUpRight, BookOpen, ChevronDown, ChevronUp, Copy, ExternalLink, FileText,
  LoaderCircle, LogOut, MapPin, Menu, PanelLeftClose, PanelLeftOpen,
  Plus, QrCode, Save, Trash2, Upload, Wifi, X,
} from "lucide-react";
import { authenticatedFetch, slugify, type ClientRecord } from "@/lib/client-utils";
import { firebaseAuth, googleProvider, isFirebaseConfigured } from "@/lib/firebase-client";

type UploadResourceType = "image" | "raw";
type SignedUpload = { signature: string; timestamp: number; cloudName: string; apiKey: string; folder: string };

async function uploadCloudinaryFile(user: User, file: File, folder: string, resourceType: UploadResourceType) {
  const signResponse = await authenticatedFetch(user, "/api/admin/uploads/sign", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folder, resourceType }),
  });
  const signPayload = await signResponse.json() as SignedUpload & { error?: string };
  if (!signResponse.ok) throw new Error(signPayload.error || "No se pudo autorizar la subida.");

  const extension = file.name.split(".").pop()?.toLowerCase() || (resourceType === "raw" ? "pdf" : "jpg");
  const generatedName = `${signPayload.timestamp}-${crypto.randomUUID().slice(0, 12)}.${extension}`;
  const formData = new FormData();
  formData.append("file", file, generatedName);
  formData.append("api_key", signPayload.apiKey);
  formData.append("timestamp", String(signPayload.timestamp));
  formData.append("signature", signPayload.signature);
  formData.append("folder", signPayload.folder);

  const uploadResponse = await fetch(`https://api.cloudinary.com/v1_1/${signPayload.cloudName}/${resourceType}/upload`, {
    method: "POST", body: formData,
  });
  const uploadPayload = await uploadResponse.json() as { secure_url?: string; public_id?: string; error?: { message?: string } };
  if (!uploadResponse.ok || !uploadPayload.secure_url || !uploadPayload.public_id) {
    throw new Error(uploadPayload.error?.message || "Cloudinary no pudo cargar el archivo.");
  }
  return { url: uploadPayload.secure_url, path: uploadPayload.public_id };
}

async function deleteCloudinaryFile(user: User, publicId: string, resourceType: UploadResourceType) {
  const response = await authenticatedFetch(user, "/api/admin/uploads/delete", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ publicId, resourceType }),
  });
  const payload = await response.json() as { error?: string };
  if (!response.ok) throw new Error(payload.error || "No se pudo borrar el archivo anterior.");
}

const SIDEBAR_COLLAPSED_KEY = "tu-opinion-admin-sidebar-collapsed";
const SIDEBAR_COLLAPSED_EVENT = "tu-opinion-sidebar-collapsed-change";
let sidebarCollapsedFallback = false;

function subscribeSidebarCollapsed(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(SIDEBAR_COLLAPSED_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(SIDEBAR_COLLAPSED_EVENT, callback);
  };
}

function getSidebarCollapsedSnapshot() {
  try {
    const saved = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
    return saved === null ? sidebarCollapsedFallback : saved === "true";
  } catch { return sidebarCollapsedFallback; }
}

function getServerSidebarCollapsedSnapshot() {
  return false;
}

const emptyClient = (slug = ""): ClientRecord => ({
  slug, placeName: "", pageTitle: "¿Te gusta este lugar?", googleMapsUrl: "",
  backgroundUrl: "", backgroundPath: "", catalogMode: "none", catalogButtonLabel: "Ver Menú",
  catalogPdfUrl: "", catalogPdfPath: "", catalogImages: [], wifiSsid: "", wifiPassword: "",
  privateCommentsToken: "", createdAt: null, updatedAt: null,
});

export function AdminDashboard() {
  const [user, setUser] = useState<User | null>(null);
  const [authStatus, setAuthStatus] = useState<"checking" | "unauthenticated" | "unauthorized" | "authorized">("checking");
  const authorizationDeniedRef = useRef(false);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [activeSlug, setActiveSlug] = useState("");
  const activeSlugRef = useRef("");
  const sidebarCollapsed = useSyncExternalStore(
    subscribeSidebarCollapsed,
    getSidebarCollapsedSnapshot,
    getServerSidebarCollapsedSnapshot,
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [form, setForm] = useState<ClientRecord>(emptyClient());
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [qrValue, setQrValue] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState("");

  const clearDashboardState = useCallback(() => {
    setClients([]);
    activeSlugRef.current = "";
    setActiveSlug("");
    setForm(emptyClient());
    setCreating(false);
    setNewName("");
    setNewSlug("");
    setSlugEdited(false);
    setSaving(false);
    setUploading(false);
    setNotice("");
    setQrValue("");
    setQrDataUrl("");
    setMobileMenuOpen(false);
  }, []);

  useEffect(() => {
    if (!firebaseAuth) {
      setAuthStatus("unauthenticated");
      return;
    }
    return onAuthStateChanged(firebaseAuth, (nextUser) => {
      if (nextUser) {
        authorizationDeniedRef.current = false;
        clearDashboardState();
        setError("");
        setAuthStatus("checking");
      } else {
        clearDashboardState();
        setAuthStatus((current) => authorizationDeniedRef.current || current === "unauthorized" ? "unauthorized" : "unauthenticated");
      }
      setUser(nextUser);
    });
  }, [clearDashboardState]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileMenuOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    authenticatedFetch(user, "/api/admin/clients")
      .then(async (response) => {
        if (cancelled) return;
        if (response.status === 401 || response.status === 403) {
          clearDashboardState();
          setError("Acceso denegado: esta cuenta de Google no tiene permisos de administrador.");
          authorizationDeniedRef.current = true;
          if (firebaseAuth) await signOut(firebaseAuth);
          if (!cancelled) setAuthStatus("unauthorized");
          return;
        }
        if (response.status !== 200) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error || "No se pudo verificar el acceso de administrador.");
        }
        const { clients: result } = await response.json() as { clients: ClientRecord[] };
        if (cancelled) return;
        setClients(result);
        const selectedSlug = activeSlugRef.current || result[0]?.slug || "";
        activeSlugRef.current = selectedSlug;
        setActiveSlug(selectedSlug);
        const selected = result.find((client) => client.slug === selectedSlug);
        if (selected) setForm({ ...selected });
        setAuthStatus("authorized");
      })
      .catch((reason: Error) => {
        if (cancelled) return;
        clearDashboardState();
        setAuthStatus("unauthenticated");
        setError(reason.message);
      });
    return () => { cancelled = true; };
  }, [user, clearDashboardState]);

  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const reviewUrl = useMemo(() => form.slug ? `${origin}/resenas/${form.slug}` : "", [form.slug, origin]);
  const privateUrl = useMemo(() => form.slug && form.privateCommentsToken
    ? `${origin}/resenas/${form.slug}/privados/${form.privateCommentsToken}` : "", [form.slug, form.privateCommentsToken, origin]);

  useEffect(() => {
    if (!qrValue) return;
    let cancelled = false;
    QRCode.toDataURL(qrValue, { width: 360, margin: 2, color: { dark: "#11120f", light: "#ffffff" } })
      .then((dataUrl) => { if (!cancelled) setQrDataUrl(dataUrl); })
      .catch(() => { if (!cancelled) setError("No se pudo generar el código QR."); });
    return () => { cancelled = true; };
  }, [qrValue]);

  function updateForm<K extends keyof ClientRecord>(key: K, value: ClientRecord[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function refreshClients(preferred?: string) {
    if (!user) return;
    const response = await authenticatedFetch(user, "/api/admin/clients");
    if (!response.ok) throw new Error((await response.json()).error || "No se pudieron cargar los clientes.");
    const result = (await response.json()).clients as ClientRecord[];
    setClients(result);
    if (preferred) {
      activeSlugRef.current = preferred;
      setActiveSlug(preferred);
      const selected = result.find((client) => client.slug === preferred);
      if (selected) setForm({ ...selected });
    }
  }

  async function createClient(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setSaving(true); setError("");
    try {
      const response = await authenticatedFetch(user, "/api/admin/clients", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placeName: newName.trim(), slug: slugify(newSlug) }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo crear el cliente.");
      await refreshClients(payload.client.slug);
      setMobileMenuOpen(false);
      setCreating(false); setNewName(""); setNewSlug(""); setSlugEdited(false);
      setNotice("Cliente creado.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo crear el cliente."); }
    finally { setSaving(false); }
  }

  async function savePage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !form.slug) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await authenticatedFetch(user, `/api/admin/clients/${encodeURIComponent(form.slug)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          placeName: form.placeName, pageTitle: form.pageTitle, googleMapsUrl: form.googleMapsUrl,
          backgroundUrl: form.backgroundUrl, backgroundPath: form.backgroundPath,
          catalogMode: form.catalogMode, catalogButtonLabel: form.catalogButtonLabel,
          catalogPdfUrl: form.catalogPdfUrl, catalogPdfPath: form.catalogPdfPath,
          catalogImages: form.catalogImages, wifiSsid: form.wifiSsid, wifiPassword: form.wifiPassword,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudieron guardar los cambios.");
      setClients((current) => current.map((client) => client.slug === form.slug ? { ...form } : client));
      setNotice((current) => current || "Página guardada correctamente.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo guardar la página."); }
    finally { setSaving(false); }
  }

  async function uploadBackground(file?: File) {
    if (!file || !user || !form.slug) return;
    setError(""); setNotice("");
    if (!("image/jpeg" === file.type || "image/png" === file.type || "image/webp" === file.type)) {
      setError("Elige una imagen JPG, PNG o WebP."); return;
    }
    if (file.size > 30 * 1024 * 1024) { setError("La imagen no puede superar los 30 MB."); return; }
    const previousPath = form.backgroundPath;
    const savedPath = clients.find((client) => client.slug === form.slug)?.backgroundPath;
    setUploading(true);
    try {
      const uploaded = await uploadCloudinaryFile(user, file, `tu-opinion/backgrounds/${form.slug}`, "image");
      if (previousPath && previousPath !== savedPath && previousPath !== uploaded.path) {
        await deleteCloudinaryFile(user, previousPath, "image");
      }
      setForm((current) => ({ ...current, backgroundUrl: uploaded.url, backgroundPath: uploaded.path }));
      setNotice("Imagen cargada. Guarda la página para publicar el cambio.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo cargar la imagen."); }
    finally { setUploading(false); }
  }

  async function removeBackground() {
    if (!user || !form.slug) return;
    const previousPath = form.backgroundPath;
    const savedPath = clients.find((client) => client.slug === form.slug)?.backgroundPath;
    setSaving(true); setError("");
    try {
      const response = await authenticatedFetch(user, `/api/admin/clients/${encodeURIComponent(form.slug)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ placeName: form.placeName, pageTitle: form.pageTitle, googleMapsUrl: form.googleMapsUrl, backgroundUrl: "", backgroundPath: "" }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo quitar el fondo.");
      if (previousPath && previousPath !== savedPath) await deleteCloudinaryFile(user, previousPath, "image");
      const updated = { ...form, backgroundUrl: "", backgroundPath: "" };
      setForm(updated); setClients((current) => current.map((client) => client.slug === form.slug ? updated : client));
      setNotice("Fondo quitado.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo quitar el fondo."); }
    finally { setSaving(false); }
  }

  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setNotice("Enlace copiado."); }
    catch { setError("No se pudo copiar el enlace."); }
  }

  async function uploadCatalogPdf(file?: File) {
    if (!file || !user || !form.slug) return;
    setError(""); setNotice("");
    if (file.type !== "application/pdf" || !file.name.toLowerCase().endsWith(".pdf")) { setError("Elige un archivo PDF."); return; }
    if (file.size > 30 * 1024 * 1024) { setError("El archivo no puede superar los 30 MB."); return; }
    const previousPath = form.catalogPdfPath;
    const savedPath = clients.find((client) => client.slug === form.slug)?.catalogPdfPath;
    setUploading(true);
    try {
      const uploaded = await uploadCloudinaryFile(user, file, `tu-opinion/catalogs/${form.slug}`, "raw");
      if (previousPath && previousPath !== savedPath && previousPath !== uploaded.path) {
        await deleteCloudinaryFile(user, previousPath, "raw");
      }
      setForm((current) => ({ ...current, catalogMode: "pdf", catalogPdfUrl: uploaded.url, catalogPdfPath: uploaded.path }));
      setNotice("PDF cargado. Guarda la página para publicarlo.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo cargar el PDF."); }
    finally { setUploading(false); }
  }

  async function uploadCatalogImages(files: FileList | null) {
    if (!files?.length || !user || !form.slug) return;
    const selected = Array.from(files);
    if (form.catalogImages.length + selected.length > 20) { setError("El catálogo admite hasta 20 imágenes."); return; }
    if (selected.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type))) { setError("Usa imágenes JPG, PNG o WebP."); return; }
    if (selected.some((file) => file.size > 30 * 1024 * 1024)) { setError("Cada imagen puede pesar hasta 30 MB."); return; }
    setError(""); setNotice(""); setUploading(true);
    const uploaded: Array<{ url: string; path: string }> = [];
    try {
      for (const file of selected) {
        uploaded.push(await uploadCloudinaryFile(user, file, `tu-opinion/catalogs/${form.slug}`, "image"));
      }
      setForm((current) => ({ ...current, catalogMode: "images", catalogImages: [...current.catalogImages, ...uploaded] }));
      setNotice(`${uploaded.length} ${uploaded.length === 1 ? "imagen cargada" : "imágenes cargadas"}. Guarda la página para publicarlas.`);
    } catch (reason) {
      await Promise.allSettled(uploaded.map((image) => deleteCloudinaryFile(user, image.path, "image")));
      setError(reason instanceof Error ? reason.message : "No se pudieron cargar las imágenes.");
    } finally { setUploading(false); }
  }

  async function removeCatalogImage(index: number) {
    const image = form.catalogImages[index];
    if (!image || !user) return;
    const savedImages = clients.find((client) => client.slug === form.slug)?.catalogImages || [];
    const catalogImages = form.catalogImages.filter((_, imageIndex) => imageIndex !== index);
    setSaving(true); setError("");
    try {
      const response = await authenticatedFetch(user, `/api/admin/clients/${encodeURIComponent(form.slug)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ catalogImages }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo quitar la imagen.");
      if (!savedImages.some((saved) => saved.path === image.path)) await deleteCloudinaryFile(user, image.path, "image");
      setForm((current) => ({ ...current, catalogImages }));
      setClients((current) => current.map((client) => client.slug === form.slug ? { ...client, catalogImages } : client));
      setNotice("Imagen quitada del catálogo.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo quitar la imagen."); }
    finally { setSaving(false); }
  }

  async function removeCatalogPdf() {
    if (!user || !form.slug) return;
    setSaving(true); setError("");
    const previousPath = form.catalogPdfPath;
    const savedPath = clients.find((client) => client.slug === form.slug)?.catalogPdfPath;
    try {
      const response = await authenticatedFetch(user, `/api/admin/clients/${encodeURIComponent(form.slug)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ catalogPdfUrl: "", catalogPdfPath: "" }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo quitar el PDF.");
      if (previousPath && previousPath !== savedPath) await deleteCloudinaryFile(user, previousPath, "raw");
      const updated = { ...form, catalogPdfUrl: "", catalogPdfPath: "" };
      setForm(updated); setClients((current) => current.map((client) => client.slug === form.slug ? updated : client));
      setNotice("PDF quitado del catálogo.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo quitar el PDF."); }
    finally { setSaving(false); }
  }

  async function deleteClient() {
    if (!user || !form.slug || !window.confirm(`¿Eliminar permanentemente ${form.placeName} y sus comentarios?`)) return;
    setSaving(true); setError("");
    try {
      const savedClient = clients.find((client) => client.slug === form.slug);
      const pendingDeletes: Promise<void>[] = [];
      if (form.backgroundPath && form.backgroundPath !== savedClient?.backgroundPath) pendingDeletes.push(deleteCloudinaryFile(user, form.backgroundPath, "image"));
      if (form.catalogPdfPath && form.catalogPdfPath !== savedClient?.catalogPdfPath) pendingDeletes.push(deleteCloudinaryFile(user, form.catalogPdfPath, "raw"));
      for (const image of form.catalogImages) {
        if (!savedClient?.catalogImages.some((saved) => saved.path === image.path)) pendingDeletes.push(deleteCloudinaryFile(user, image.path, "image"));
      }
      await Promise.all(pendingDeletes);
      const response = await authenticatedFetch(user, `/api/admin/clients/${encodeURIComponent(form.slug)}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo eliminar el cliente.");
      const remaining = clients.filter((client) => client.slug !== form.slug);
      const next = remaining[0];
      setClients(remaining); setActiveSlug(next?.slug || ""); activeSlugRef.current = next?.slug || "";
      setForm(next ? { ...next } : emptyClient()); setNotice("Cliente y archivos eliminados.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo eliminar el cliente."); }
    finally { setSaving(false); }
  }

  function toggleSidebar() {
    const next = !sidebarCollapsed;
    sidebarCollapsedFallback = next;
    try { window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next)); }
    catch { /* Keep the setting in memory when localStorage is unavailable. */ }
    window.dispatchEvent(new Event(SIDEBAR_COLLAPSED_EVENT));
  }

  if (authStatus === "checking") return <main className="auth-shell"><LoaderCircle className="spin" size={22} /></main>;
  if (authStatus !== "authorized" || !user) return (
    <main className="auth-shell">
      <div className="login-card">
        <span className="brand-mark">Tu opinión <span>me importa</span></span>
        <div className="eyebrow">PANEL DE ADMINISTRACIÓN</div>
        <h1>Todas las Reseñas<br /><span>bajo control.</span></h1>
        <p>Ingreso de Administrador</p>
        {!isFirebaseConfigured && <div className="inline-error">Configura Firebase en las variables de entorno para habilitar el acceso.</div>}
        <button className="google-button" disabled={!firebaseAuth || !isFirebaseConfigured} onClick={() => {
          if (!firebaseAuth) return;
          clearDashboardState();
          setError("");
          authorizationDeniedRef.current = false;
          setAuthStatus("checking");
          googleProvider.setCustomParameters({ prompt: "select_account" });
          signInWithPopup(firebaseAuth, googleProvider).catch((reason) => {
            clearDashboardState();
            setUser(null);
            authorizationDeniedRef.current = false;
            setAuthStatus("unauthenticated");
            setError(reason instanceof Error ? reason.message : "No se pudo iniciar sesión.");
          });
        }}>
          <GoogleGlyph /> Iniciar sesión con Google
        </button>
        {error && <div className="inline-error">{error}</div>}
        <div className="login-foot"><span className="status-dot" /> Acceso privado</div>
      </div>
      <div className="auth-decoration"><span>— Esperemos que funcione</span><div className="decoration-star">✳</div><span>DESARROLLADO por JJ</span></div>
    </main>
  );

  return (
    <main className={`dashboard-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      {mobileMenuOpen && <button type="button" className="sidebar-backdrop" aria-label="Cerrar menú" onClick={() => setMobileMenuOpen(false)} />}
      <aside id="admin-sidebar" className={`sidebar ${mobileMenuOpen ? "is-open" : ""}`}>
        <div className="sidebar-mobile-header"><a className="brand-mark sidebar-drawer-brand" href="/admin"><span className="brand-main">Tu opinión</span><span className="brand-accent">me importa</span></a><button type="button" className="sidebar-close" aria-label="Cerrar menú" onClick={() => setMobileMenuOpen(false)}><X size={19} /></button></div>
        <a className="brand-mark sidebar-brand" href="/admin"><span className="brand-main">Tu opinión</span><span className="brand-accent">me importa</span></a>
        <div className="sidebar-label">ESPACIO DE TRABAJO</div>
        <div className="side-section-title">TUS PÁGINAS <span>{String(clients.length).padStart(2, "0")}</span></div>
        <div className="client-nav">
          {clients.map((client) => <button key={client.slug} className={`client-nav-item ${client.slug === activeSlug ? "active" : ""}`} onClick={() => { activeSlugRef.current = client.slug; setActiveSlug(client.slug); setForm({ ...client }); setError(""); setNotice(""); setMobileMenuOpen(false); }}>
            <span className="client-avatar">{client.placeName.slice(0, 1).toUpperCase()}</span><span className="client-nav-copy"><b>{client.placeName}</b></span><ArrowUpRight size={14} />
          </button>)}
          {!clients.length && <div className="nav-empty">Tus páginas aparecerán aquí.</div>}
        </div>
        <button className="new-client-button" onClick={() => { setCreating(true); setMobileMenuOpen(false); }}><Plus size={16} /> Nuevo cliente</button>
        <div className="sidebar-bottom"><div className="admin-profile"><div className="profile-avatar">{user.displayName?.slice(0, 1) || "A"}</div><span><b>{user.displayName || "Administrador"}</b><small>{user.email}</small></span></div><button className="logout-button" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => firebaseAuth && signOut(firebaseAuth)}><LogOut size={17} /></button></div>
      </aside>

      <section className="dashboard-main">
        <header className="topbar">
          <div className="topbar-leading">
            <button type="button" className="sidebar-toggle desktop-sidebar-toggle" aria-label={sidebarCollapsed ? "Mostrar menú" : "Ocultar menú"} aria-expanded={!sidebarCollapsed} aria-controls="admin-sidebar" onClick={toggleSidebar}>{sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</button>
            <button type="button" className="sidebar-toggle mobile-sidebar-toggle" aria-label="Abrir menú" aria-expanded={mobileMenuOpen} aria-controls="admin-sidebar" onClick={() => setMobileMenuOpen(true)}><Menu size={20} /></button>
            <div className="topbar-desktop-label"><span className="breadcrumb">PÁGINAS <span>/</span> {form.placeName || "GENERAL"}</span><div className="topbar-subtitle">Panel de administración</div></div>
            <div className="topbar-mobile-label"><span className="topbar-mobile-brand">Tu opinión <span>me importa</span></span><b>{form.placeName || "Administración"}</b></div>
          </div>
          <div className="topbar-actions"><a className="topbar-help" href="https://support.google.com/business/answer/7035772" target="_blank" rel="noreferrer">Centro de ayuda <ExternalLink size={13} /></a><button type="button" className="topbar-new-client" aria-label="Nuevo cliente" onClick={() => { setCreating(true); setMobileMenuOpen(false); }}><Plus size={19} /></button></div>
        </header>
        <div className="dashboard-content">
          <div className="page-heading"><div className="page-heading-copy"><div className="eyebrow">GESTIÓN DE PÁGINA</div><h1>{form.placeName || "Bienvenido"}</h1><p>Configura la experiencia que verán tus clientes al escanear el tag.</p></div>{form.slug && <div className="heading-actions"><button type="submit" form="client-editor-form" className="primary-button heading-save-button" disabled={saving || uploading}><Save size={15} /> Guardar cambios</button><button type="button" className="delete-client-button" onClick={deleteClient} disabled={saving}><Trash2 size={14} /> Eliminar cliente</button><a className="preview-link" href={reviewUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Abrir página <ArrowUpRight size={14} /></a></div>}</div>
          {(error || notice) && <div className={`toast ${error ? "toast-error" : "toast-success"}`}><span>{error || notice}</span><button onClick={() => { setError(""); setNotice(""); }}><X size={16} /></button></div>}
          {!form.slug ? <div className="empty-state"><div className="empty-icon"><MapPin size={23} /></div><h2>Crea tu primera página</h2><p>Configura una página de reseñas para un lugar y tendrás todo listo para compartir.</p><button className="primary-button" onClick={() => setCreating(true)}><Plus size={16} /> Nuevo cliente</button></div> : <>
            <form id="client-editor-form" onSubmit={savePage} className="editor-grid">
              <div className="editor-column">
                <section className="panel-card"><div className="panel-heading"><div><span className="step-number">01</span><h2>Información de la página</h2></div><span className="panel-hint">Visible para tus clientes</span></div>
                  <div className="field"><label htmlFor="pageTitle">Título de la página</label><input id="pageTitle" value={form.pageTitle} onChange={(event) => updateForm("pageTitle", event.target.value)} placeholder="¿Te gusta este lugar?" required maxLength={140} /></div>
                  <div className="field"><label htmlFor="placeName">Nombre del lugar</label><input id="placeName" value={form.placeName} onChange={(event) => updateForm("placeName", event.target.value)} placeholder="Peluquería Apollo" required maxLength={120} /></div>
                  <div className="field"><label htmlFor="mapsUrl">Enlace de Google Maps</label><div className="input-with-icon"><MapPin size={16} /><input id="mapsUrl" type="url" value={form.googleMapsUrl} onChange={(event) => updateForm("googleMapsUrl", event.target.value)} placeholder="https://maps.app.goo.gl/..." required /></div><small>Enlace que al que se redirige automáticamente con valoraciones de 4 y 5 estrellas.</small></div>
                </section>

                <section className="panel-card"><div className="panel-heading"><div><span className="step-number">02</span><h2>Imagen de fondo</h2></div><span className="panel-hint">JPG, PNG o WebP · máx. 30 MB</span></div>
                  <div className="background-editor">
                    <div className="background-preview" style={form.backgroundUrl ? { backgroundImage: `linear-gradient(180deg,rgba(8,10,8,.05),rgba(8,10,8,.58)),url("${form.backgroundUrl}")` } : undefined}>
                      {!form.backgroundUrl && <><div className="preview-text"><span>{form.placeName || "Tu lugar"}</span><b>{form.pageTitle}</b></div><div className="preview-stars">★★★★★</div></>}
                      {uploading && <div className="upload-overlay"><LoaderCircle className="spin" size={20} /> Subiendo imagen…</div>}
                    </div>
                    <div className="background-controls"><div><b>{form.backgroundUrl ? "Fondo listo" : "Personaliza el Fondo de la página"}</b><p>La imagen se adapta a móviles y escritorio, con un desenfoque y viñeta suaves.</p></div>
                      <label className={`upload-button ${uploading ? "disabled" : ""}`}><Upload size={15} /> {uploading ? "Subiendo…" : form.backgroundUrl ? "Cambiar imagen" : "Subir imagen"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(event) => { void uploadBackground(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>
                      {form.backgroundUrl && <button type="button" className="remove-background" onClick={removeBackground} disabled={saving}><Trash2 size={14} /> Quitar fondo</button>}
                    </div>
                  </div>
                </section>
                <section className="panel-card optional-panel"><div className="panel-heading"><div><span className="step-number">03</span><h2>Catálogo / Menú</h2></div><BookOpen size={16} className="optional-icon" /></div>
                  <div className="field"><label htmlFor="catalogMode">Mostrar catálogo como</label><select id="catalogMode" value={form.catalogMode} onChange={(event) => updateForm("catalogMode", event.target.value as ClientRecord["catalogMode"])}><option value="none">Desactivado</option><option value="images">Imágenes tipo revista</option><option value="pdf">Archivo PDF</option></select></div>
                  <div className="field"><label htmlFor="catalogLabel">Texto del botón</label><input id="catalogLabel" value={form.catalogButtonLabel} onChange={(event) => updateForm("catalogButtonLabel", event.target.value)} maxLength={40} placeholder="Ver Menú" /></div>
                  {form.catalogMode === "pdf" && <div className="catalog-uploader"><div className="catalog-upload-copy"><FileText size={17} /><span><b>{form.catalogPdfPath ? form.catalogPdfPath.split("/").pop() : "Sube el menú en PDF"}</b><small>{form.catalogPdfPath ? "PDF listo para publicar" : "Archivo PDF · máximo 30 MB"}</small></span></div><div className="catalog-file-actions">{form.catalogPdfUrl && <a href={form.catalogPdfUrl} target="_blank" rel="noopener noreferrer" className="text-action"><ExternalLink size={13} /> Vista previa</a>}<label className={`upload-button ${uploading ? "disabled" : ""}`}><Upload size={14} /> {form.catalogPdfUrl ? "Reemplazar PDF" : "Subir PDF"}<input type="file" accept="application/pdf,.pdf" disabled={uploading} onChange={(event) => { void uploadCatalogPdf(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>{form.catalogPdfUrl && <button type="button" className="remove-background" disabled={saving} onClick={removeCatalogPdf}><Trash2 size={13} /> Quitar PDF</button>}</div></div>}
                  {form.catalogMode === "images" && <div className="catalog-images-editor"><div className="catalog-images-heading"><span>{form.catalogImages.length} / 20 imágenes · el orden se refleja en el carrusel</span><label className={`upload-button ${uploading || form.catalogImages.length >= 20 ? "disabled" : ""}`}><Upload size={14} /> Añadir imágenes<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={uploading || form.catalogImages.length >= 20} onChange={(event) => { void uploadCatalogImages(event.target.files); event.currentTarget.value = ""; }} /></label></div>
                    {form.catalogImages.length > 0 ? <div className="catalog-thumbnails">{form.catalogImages.map((image, index) => <div className="catalog-thumbnail" key={image.path}><div className="catalog-thumbnail-image" style={{ backgroundImage: `url("${image.url}")` }} /><span className="thumbnail-index">{String(index + 1).padStart(2, "0")}</span><div className="thumbnail-actions"><button type="button" aria-label="Subir orden" disabled={index === 0 || saving} onClick={() => { const images = [...form.catalogImages]; [images[index - 1], images[index]] = [images[index], images[index - 1]]; updateForm("catalogImages", images); }}><ChevronUp size={14} /></button><button type="button" aria-label="Bajar orden" disabled={index === form.catalogImages.length - 1 || saving} onClick={() => { const images = [...form.catalogImages]; [images[index + 1], images[index]] = [images[index], images[index + 1]]; updateForm("catalogImages", images); }}><ChevronDown size={14} /></button><button type="button" aria-label="Quitar imagen" disabled={saving} onClick={() => void removeCatalogImage(index)}><X size={14} /></button></div></div>)}</div> : <div className="catalog-empty">Añade hasta 20 imágenes para crear tu catálogo.</div>}
                  </div>}
                  {form.catalogMode === "none" && <p className="optional-description">Activa un catálogo para mostrar un menú PDF o una galería de imágenes en tu página.</p>}
                </section>
                <section className="panel-card optional-panel"><div className="panel-heading"><div><span className="step-number">04</span><h2>Wi‑Fi del local</h2></div><Wifi size={16} className="optional-icon" /></div>
                  <div className="field"><label htmlFor="wifiSsid">Nombre de la red (SSID)</label><input id="wifiSsid" value={form.wifiSsid} onChange={(event) => updateForm("wifiSsid", event.target.value)} maxLength={128} placeholder="Ej. Café Lumbre WiFi" /></div>
                  <div className="field"><label htmlFor="wifiPassword">Contraseña</label><input id="wifiPassword" value={form.wifiPassword} onChange={(event) => updateForm("wifiPassword", event.target.value)} maxLength={256} placeholder="Déjalo vacío si es una red abierta" /></div>
                  <p className="optional-description">La tarjeta Wi‑Fi solo se mostrará si el nombre de la red tiene contenido.</p>
                </section>
                <div className="save-row"><span>Los cambios se publican al guardar.</span><button className="primary-button" type="submit" disabled={saving || uploading}><Save size={16} />{saving ? "Guardando…" : "Guardar página"}</button></div>
              </div>

              <div className="links-column"><section className="panel-card share-card"><div className="panel-heading"><div><span className="step-number">03</span><h2>Listo para compartir</h2></div></div><p className="share-intro">Añade el enlace a tu tag NFC, imprímelo como QR o envíalo por mensaje.</p>
                  <ShareLink label="Enlace para el tag NFC" url={reviewUrl} onCopy={copy} onQr={setQrValue} />
                  <ShareLink label="Comentarios privados" url={privateUrl} onCopy={copy} onQr={setQrValue} />
                  {form.googleMapsUrl && <a className="maps-shortcut" href={form.googleMapsUrl} target="_blank" rel="noreferrer"><MapPin size={16} /><span><b>Abrir Google Maps</b><small>Ver perfil del lugar</small></span><ArrowUpRight size={15} /></a>}
                </section>             
              </div>
            </form>
          </>}
        </div>
      </section>

      {creating && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setCreating(false)}><form className="create-modal" onSubmit={createClient}><button type="button" className="modal-close" onClick={() => setCreating(false)}><X size={18} /></button><div className="eyebrow">NUEVO ESPACIO</div><h2>Una nueva experiencia<br />empieza aquí.</h2><p>Cuéntanos el nombre del lugar. Podrás ajustar su enlace antes de crear la página.</p><div className="field"><label htmlFor="new-name">Nombre del lugar</label><input id="new-name" autoFocus value={newName} onChange={(event) => { const name = event.target.value; setNewName(name); if (!slugEdited) setNewSlug(slugify(name)); }} placeholder="Ej. Café Lumbre" required maxLength={120} /></div><div className="field"><label htmlFor="new-slug">Enlace personalizado</label><div className="slug-input"><span>/resenas/</span><input id="new-slug" value={newSlug} onChange={(event) => { setSlugEdited(true); setNewSlug(slugify(event.target.value)); }} placeholder="cafe-lumbre" required maxLength={70} /></div><small>Solo letras minúsculas, números y guiones.</small></div>{error && <div className="inline-error">{error}</div>}<button className="primary-button modal-submit" type="submit" disabled={saving}><Plus size={16} />{saving ? "Creando…" : "Crear página"}</button></form></div>}
      {qrValue && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setQrValue("")}><div className="qr-modal"><button type="button" className="modal-close" onClick={() => setQrValue("")}><X size={18} /></button><div className="eyebrow">ESCANEA Y COMPARTE</div><h2>QR enlazado</h2>{qrDataUrl ? <Image src={qrDataUrl} alt="Código QR del enlace" width={205} height={205} unoptimized /> : <div className="qr-loading"><LoaderCircle className="spin" size={22} /></div>}<p>Descarga el código o escanéalo con la cámara de tu teléfono.</p><a className={`primary-button qr-download ${!qrDataUrl ? "disabled-download" : ""}`} href={qrDataUrl || undefined} download="tu-opinion-qr.png"><QrCode size={16} /> Descargar código QR</a></div></div>}
    </main>
  );
}

function ShareLink({ label, url, onCopy, onQr }: { label: string; url: string; onCopy: (value: string) => void; onQr: (value: string) => void }) {
  return <div className="share-link"><label>{label}</label><div className="share-url"><span>{url || "Guarda la página para generar el enlace"}</span></div><div className="share-actions"><button type="button" disabled={!url} className="share-copy-action" onClick={() => onCopy(url)}><Copy size={13} /> Copiar</button><a href={url || undefined} target="_blank" rel="noreferrer" className={!url ? "disabled-link" : ""}><ExternalLink size={13} /> Abrir</a><button type="button" disabled={!url} onClick={() => onQr(url)}><QrCode size={13} /> Generar QR</button></div></div>;
}

function GoogleGlyph() {
  return <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.1v5h6.6c3.9-3.6 6.1-8.8 6.1-14.8Z"/><path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.8l-6.6-5c-1.8 1.2-4.1 2-6.9 2-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.6 27.8a12 12 0 0 1 0-7.6V15H5.8a20 20 0 0 0 0 17.9l6.8-5.1Z"/><path fill="#EA4335" d="M24 11.8c3 0 5.7 1 7.8 3l5.8-5.8A19.5 19.5 0 0 0 24 4 20 20 0 0 0 5.8 15l6.8 5.2c1.6-4.8 6.1-8.4 11.4-8.4Z"/></svg>;
}

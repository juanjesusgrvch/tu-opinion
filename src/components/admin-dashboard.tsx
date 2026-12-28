"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import QRCode from "qrcode";
import Image from "next/image";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import {
  ArrowUpRight, BookOpen, ChevronDown, ChevronUp, Copy, ExternalLink, FileText, Link2,
  LoaderCircle, LogOut, MapPin, Menu, PanelLeftClose, PanelLeftOpen,
  Plus, QrCode, Save, Trash2, Upload, Wifi, X,
} from "lucide-react";
import { authenticatedFetch, DEFAULT_BUTTON_COLOR, slugify, type ClientRecord } from "@/lib/client-utils";
import { firebaseAuth, googleProvider, isFirebaseConfigured } from "@/lib/firebase-client";

type UploadResourceType = "image" | "raw";
type DynamicLink = { id: string; label: string; targetUrl: string; createdAt?: string | null; updatedAt?: string | null };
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
  backgroundUrl: "", backgroundPath: "", menuButtons: [], wifiSsid: "", wifiPassword: "", bankAlias: "", wifiButtonColor: DEFAULT_BUTTON_COLOR, aliasButtonColor: DEFAULT_BUTTON_COLOR, socialLinks: {},
  privateCommentsToken: "", dynamicRedirectToken: "", dynamicRedirectUrl: "", createdAt: null, updatedAt: null,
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
  const [uploadingTarget, setUploadingTarget] = useState<"background" | `menu-${number}` | null>(null);
  const uploading = uploadingTarget !== null;
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [qrValue, setQrValue] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [activeModule, setActiveModule] = useState<"pages" | "links">("pages");
  const [dynamicLinks, setDynamicLinks] = useState<DynamicLink[]>([]);
  const [linkDrafts, setLinkDrafts] = useState<Record<string, Pick<DynamicLink, "label" | "targetUrl">>>({});
  const [newLink, setNewLink] = useState({ label: "", targetUrl: "" });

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
    setUploadingTarget(null);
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

  const loadDynamicLinks = useCallback(async () => {
    if (!user) return;
    const response = await authenticatedFetch(user, "/api/admin/dynamic-links");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "No se pudieron cargar los enlaces.");
    const result = payload.links as DynamicLink[];
    setDynamicLinks(result);
    setLinkDrafts(Object.fromEntries(result.map((link) => [link.id, { label: link.label, targetUrl: link.targetUrl }])));
  }, [user]);

  useEffect(() => {
    if (!user || activeModule !== "links") return;
    loadDynamicLinks().catch((reason) => setError(reason instanceof Error ? reason.message : "No se pudieron cargar los enlaces."));
  }, [user, activeModule, loadDynamicLinks]);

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
          menuButtons: form.menuButtons, wifiSsid: form.wifiSsid, wifiPassword: form.wifiPassword, bankAlias: form.bankAlias,
          wifiButtonColor: form.wifiButtonColor, aliasButtonColor: form.aliasButtonColor,
          socialLinks: form.socialLinks || {},
          dynamicRedirectUrl: form.dynamicRedirectUrl,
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
    setUploadingTarget("background");
    try {
      const uploaded = await uploadCloudinaryFile(user, file, `tu-opinion/backgrounds/${form.slug}`, "image");
      if (previousPath && previousPath !== savedPath && previousPath !== uploaded.path) {
        await deleteCloudinaryFile(user, previousPath, "image");
      }
      setForm((current) => ({ ...current, backgroundUrl: uploaded.url, backgroundPath: uploaded.path }));
      setNotice("Imagen cargada. Guarda la página para publicar el cambio.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo cargar la imagen."); }
    finally { setUploadingTarget(null); }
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

  async function createDynamicLink(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await authenticatedFetch(user, "/api/admin/dynamic-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(newLink) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo crear el enlace.");
      setNewLink({ label: "", targetUrl: "" }); await loadDynamicLinks(); setNotice("Enlace creado y guardado.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo crear el enlace."); }
    finally { setSaving(false); }
  }

  async function saveDynamicLink(id: string) {
    if (!user) return;
    const draft = linkDrafts[id]; if (!draft) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await authenticatedFetch(user, `/api/admin/dynamic-links/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo guardar el enlace.");
      setDynamicLinks((current) => current.map((link) => link.id === id ? { ...link, ...draft } : link)); setNotice("Enlace guardado.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo guardar el enlace."); }
    finally { setSaving(false); }
  }

  async function deleteDynamicLink(id: string) {
    if (!user) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await authenticatedFetch(user, `/api/admin/dynamic-links/${id}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo eliminar el enlace.");
      setDynamicLinks((current) => current.filter((link) => link.id !== id)); setNotice("Enlace eliminado.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No se pudo eliminar el enlace."); }
    finally { setSaving(false); }
  }

  async function updateMenuButton(index: number, patch: Partial<ClientRecord["menuButtons"][number]>) {
    setForm((current) => ({ ...current, menuButtons: current.menuButtons.map((button, i) => i === index ? { ...button, ...patch } : button) }));
  }
  function removeMenuButton(index: number) {
    setForm((current) => ({ ...current, menuButtons: current.menuButtons.filter((_, buttonIndex) => buttonIndex !== index) }));
  }
  async function uploadMenuFile(index: number, files: FileList | null) {
    if (!files?.length || !user || !form.slug) return;
    const button = form.menuButtons[index]; const selected = Array.from(files);
    const resource = button.type === "pdf" ? "raw" : "image";
    if (button.type === "pdf" && (selected.length !== 1 || selected[0].type !== "application/pdf")) { setError("Elige un archivo PDF."); return; }
    if (button.type === "images" && (button.images.length + selected.length > 20 || selected.some((file) => !["image/jpeg", "image/png", "image/webp"].includes(file.type)))) { setError("Usa hasta 20 imágenes JPG, PNG o WebP."); return; }
    setUploadingTarget(`menu-${index}`); setError("");
    const uploaded: Array<{url:string;path:string}> = [];
    try {
      for (const file of selected) uploaded.push(await uploadCloudinaryFile(user, file, `tu-opinion/catalogs/${form.slug}`, resource));
      await updateMenuButton(index, button.type === "pdf" ? uploaded[0] : { images: [...button.images, ...uploaded] });
      setNotice("Archivo cargado. Guarda la página para publicar los cambios.");
    } catch (reason) { await Promise.allSettled(uploaded.map((file) => deleteCloudinaryFile(user, file.path, resource))); setError(reason instanceof Error ? reason.message : "No se pudo cargar el archivo."); }
    finally { setUploadingTarget(null); }
  }

  async function deleteClient() {
    if (!user || !form.slug) return;
    setSaving(true); setError("");
    try {
      const savedClient = clients.find((client) => client.slug === form.slug);
      const pendingDeletes: Promise<void>[] = [];
      if (form.backgroundPath && form.backgroundPath !== savedClient?.backgroundPath) pendingDeletes.push(deleteCloudinaryFile(user, form.backgroundPath, "image"));
      const savedPaths = new Set((savedClient?.menuButtons || []).flatMap((button) => [button.path, ...button.images.map((image) => image.path)]));
      for (const button of form.menuButtons) { if (button.type === "pdf" && button.path && !savedPaths.has(button.path)) pendingDeletes.push(deleteCloudinaryFile(user, button.path, "raw")); for (const image of button.images) if (!savedPaths.has(image.path)) pendingDeletes.push(deleteCloudinaryFile(user, image.path, "image")); }
      await Promise.all(pendingDeletes);
      const response = await authenticatedFetch(user, `/api/admin/clients/${encodeURIComponent(form.slug)}`, { method: "DELETE" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "No se pudo eliminar el cliente.");
      const remaining = clients.filter((client) => client.slug !== form.slug);
      const next = remaining[0];
      setClients(remaining); setActiveSlug(next?.slug || ""); activeSlugRef.current = next?.slug || "";
      setForm(next ? { ...next } : emptyClient()); setNotice("Cliente y archivos eliminados.");
      setConfirmDelete(false);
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
      <div className="auth-decoration"><span>- Esperemos que funcione</span><span>DESARROLLADO por JJ</span></div>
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
          {clients.map((client) => <button key={client.slug} className={`client-nav-item ${client.slug === activeSlug && activeModule === "pages" ? "active" : ""}`} onClick={() => { activeSlugRef.current = client.slug; setActiveSlug(client.slug); setForm({ ...client }); setActiveModule("pages"); setError(""); setNotice(""); setMobileMenuOpen(false); }}>
            <span className="client-avatar">{client.placeName.slice(0, 1).toUpperCase()}</span><span className="client-nav-copy"><b>{client.placeName}</b></span><ArrowUpRight size={14} />
          </button>)}
          {!clients.length && <div className="nav-empty">Tus páginas aparecerán aquí.</div>}
        </div>
        <button className="new-client-button" onClick={() => { setCreating(true); setMobileMenuOpen(false); }}><Plus size={16} /> Nuevo cliente</button>
        <button className={`module-nav-button ${activeModule === "links" ? "active" : ""}`} onClick={() => { setActiveModule("links"); setError(""); setNotice(""); setMobileMenuOpen(false); }}><Link2 size={15} /> Enlaces dinámicos <ArrowUpRight size={13} /></button>
        <div className="sidebar-bottom"><div className="admin-profile"><div className="profile-avatar">{user.displayName?.slice(0, 1) || "A"}</div><span><b>{user.displayName || "Administrador"}</b><small>{user.email}</small></span></div><button className="logout-button" aria-label="Cerrar sesión" title="Cerrar sesión" onClick={() => firebaseAuth && signOut(firebaseAuth)}><LogOut size={17} /></button></div>
      </aside>

      <section className="dashboard-main">
        <header className="topbar">
          <div className="topbar-leading">
            <button type="button" className="sidebar-toggle desktop-sidebar-toggle" aria-label={sidebarCollapsed ? "Mostrar menú" : "Ocultar menú"} aria-expanded={!sidebarCollapsed} aria-controls="admin-sidebar" onClick={toggleSidebar}>{sidebarCollapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}</button>
            <button type="button" className="sidebar-toggle mobile-sidebar-toggle" aria-label={mobileMenuOpen ? "Cerrar menú" : "Abrir menú"} aria-expanded={mobileMenuOpen} aria-controls="admin-sidebar" onClick={() => setMobileMenuOpen((open) => !open)}><Menu size={20} /></button>
            <div className="topbar-desktop-label"><span className="breadcrumb">{activeModule === "links" ? "MÓDULOS / ENLACES DINÁMICOS" : `PÁGINAS / ${form.placeName || "GENERAL"}`}</span><div className="topbar-subtitle">Panel de administración</div></div>
            <div className="topbar-mobile-label"><span className="topbar-mobile-brand">Tu opinión <span>me importa</span></span></div>
          </div>
          <div className="topbar-actions"><a className="topbar-help" href="https://support.google.com/business/answer/7035772" target="_blank" rel="noreferrer">Centro de ayuda <ExternalLink size={13} /></a><button type="button" className="topbar-new-client" aria-label="Nuevo cliente" onClick={() => { setCreating(true); setMobileMenuOpen(false); }}><Plus size={19} /></button></div>
        </header>
        <div className="dashboard-content">
          {activeModule === "pages" && <><div className="page-heading"><div className="page-heading-copy"><div className="eyebrow">GESTIÓN DE PÁGINA</div><h1>{form.placeName || "Bienvenido"}</h1><p>Configura la experiencia que verán tus clientes al escanear el tag.</p></div>{form.slug && <div className="heading-actions"><button type="submit" form="client-editor-form" className="primary-button heading-save-button" disabled={saving || uploading}><Save size={15} /> Guardar cambios</button><button type="button" className="links-jump-button" onClick={() => document.getElementById("panel-card-share")?.scrollIntoView({ behavior: "smooth", block: "center" })}>Enlaces</button><button type="button" className="delete-client-button" onClick={() => setConfirmDelete(true)} disabled={saving}><Trash2 size={14} /> Eliminar</button><a className="preview-link" href={reviewUrl} target="_blank" rel="noreferrer"><ExternalLink size={15} /> Abrir página <ArrowUpRight size={14} /></a></div>}</div>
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
                      {!form.backgroundUrl && <><div className="preview-text"><span>{form.placeName || "Tu lugar"}</span><b>{form.pageTitle}</b></div><div className="preview-stars">-…-…-…-…-…</div></>}
                      {uploadingTarget === "background" && <div className="upload-overlay"><LoaderCircle className="spin" size={20} /> Subiendo imagen…</div>}
                    </div>
                    <div className="background-controls"><div><b>{form.backgroundUrl ? "Fondo listo" : "Personaliza el Fondo de la página"}</b><p>La imagen se adapta a móviles y escritorio, con un desenfoque y viñeta suaves.</p></div>
                      <label className={`upload-button ${uploading ? "disabled" : ""}`}><Upload size={15} /> {uploading ? "Subiendo..." : form.backgroundUrl ? "Cambiar imagen" : "Subir imagen"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploading} onChange={(event) => { void uploadBackground(event.target.files?.[0]); event.currentTarget.value = ""; }} /></label>
                      {form.backgroundUrl && <button type="button" className="remove-background" onClick={removeBackground} disabled={saving}><Trash2 size={14} /> Quitar fondo</button>}
                    </div>
                  </div>
                </section>
                <section className="panel-card optional-panel"><div className="panel-heading"><div><span className="step-number">03</span><h2>Menú / Catálogo</h2></div><BookOpen size={16} className="optional-icon" /></div>
                    {form.menuButtons.map((button, index) => <div className="menu-button-editor" key={index}>{uploadingTarget === `menu-${index}` && <div className="catalog-upload-status" role="status"><LoaderCircle className="spin" size={16} /> Subiendo…</div>}<div className="field"><label>Nombre del botón</label><input value={button.label} maxLength={40} placeholder="Ver menú" onChange={(event) => void updateMenuButton(index, { label: event.target.value })} /></div><div className="field"><label>Color del botón</label><div className="color-picker-field"><input aria-label={`Color del botón ${index + 1}`} type="color" value={button.color || DEFAULT_BUTTON_COLOR} onChange={(event) => void updateMenuButton(index, { color: event.target.value })} /><span>{button.color || DEFAULT_BUTTON_COLOR}</span></div></div><div className="field"><label>Tipo de contenido</label><select value={button.type} onChange={(event) => void updateMenuButton(index, { type: event.target.value as "pdf" | "images" | "link", url: "", path: "", images: [] })}><option value="pdf">PDF</option><option value="images">Imágenes</option><option value="link">Enlace externo</option></select></div>
                    {button.type === "link" && <div className="field"><label>URL externa</label><input type="url" value={button.url} placeholder="https://..." onChange={(event) => void updateMenuButton(index, { url: event.target.value })} /></div>}
                    {button.type === "pdf" && <div className="catalog-uploader"><div className="catalog-upload-copy"><FileText size={17} /><span><b>{button.path ? button.path.split("/").pop() : "Sube un archivo PDF"}</b><small>{button.path ? "PDF listo" : "Archivo PDF · máximo 30 MB"}</small></span></div><div className="catalog-file-actions">{button.url && <a href={button.url} target="_blank" rel="noopener noreferrer" className="text-action"><ExternalLink size={13} /> Vista previa</a>}<label className={`upload-button ${uploading ? "disabled" : ""}`}><Upload size={14} /> {button.url ? "Reemplazar PDF" : "Subir PDF"}<input type="file" accept="application/pdf,.pdf" disabled={uploading} onChange={(event) => { void uploadMenuFile(index, event.target.files); event.currentTarget.value = ""; }} /></label></div></div>}
                    {button.type === "images" && <div className="catalog-uploader"><span>{button.images.length} / 20 imágenes</span><label className={`upload-button ${uploading || button.images.length >= 20 ? "disabled" : ""}`}><Upload size={14} /> Añadir imágenes<input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={uploading || button.images.length >= 20} onChange={(event) => { void uploadMenuFile(index, event.target.files); event.currentTarget.value = ""; }} /></label><div className="catalog-thumbnails">{button.images.map((image, imageIndex) => <div key={image.path} className="catalog-thumbnail"><div className="catalog-thumbnail-image" style={{ backgroundImage: `url("${image.url}")` }} /><button type="button" className="remove-menu-image" aria-label="Quitar imagen" onClick={() => void updateMenuButton(index, { images: button.images.filter((_, i) => i !== imageIndex) })}><X size={14} /></button></div>)}</div></div>}
                    <button type="button" className="remove-menu-button" aria-label={`Quitar botón ${index + 1} del catálogo`} title={`Quitar botón ${index + 1}`} disabled={uploading} onClick={() => removeMenuButton(index)}><Trash2 size={13} /> Quitar este botón</button></div>)}
                  {form.menuButtons.length < 2 && <button type="button" className="add-menu-button" onClick={() => setForm((current) => ({ ...current, menuButtons: [...current.menuButtons, { label: "", type: "pdf", url: "", path: "", images: [], color: DEFAULT_BUTTON_COLOR }] }))}><Plus size={14} /> + Añadir otro botón</button>}
                </section>
                <section className="panel-card optional-panel"><div className="panel-heading"><div><span className="step-number">04</span><h2>Wi-Fi del local</h2></div><Wifi size={16} className="optional-icon" /></div>
                  <div className="field"><label htmlFor="wifiSsid">Nombre de la red (SSID)</label><input id="wifiSsid" value={form.wifiSsid} onChange={(event) => updateForm("wifiSsid", event.target.value)} maxLength={128} placeholder="Ej. Café Lumbre WiFi" /></div>
                  <div className="field"><label htmlFor="wifiPassword">Contraseña</label><input id="wifiPassword" value={form.wifiPassword} onChange={(event) => updateForm("wifiPassword", event.target.value)} maxLength={256} placeholder="Déjalo vacío si es una red abierta" /></div>
                  <div className="field"><label htmlFor="wifiButtonColor">Color del botón para copiar</label><div className="color-picker-field"><input id="wifiButtonColor" type="color" value={form.wifiButtonColor || DEFAULT_BUTTON_COLOR} onChange={(event) => updateForm("wifiButtonColor", event.target.value)} /><span>{form.wifiButtonColor || DEFAULT_BUTTON_COLOR}</span></div></div>
                  <p className="optional-description">La tarjeta Wi-Fi solo se mostrará si el nombre de la red tiene contenido.</p>
                </section>
                <section className="panel-card optional-panel"><div className="panel-heading"><div><span className="step-number">05</span><h2>Alias para transferencias</h2></div><Copy size={16} className="optional-icon" /></div>
                  <div className="field"><label htmlFor="bankAlias">Alias bancario</label><input id="bankAlias" value={form.bankAlias} onChange={(event) => updateForm("bankAlias", event.target.value)} maxLength={80} placeholder="Ej. cafe.lumbre.pagos" /></div>
                  <div className="field"><label htmlFor="aliasButtonColor">Color del botón para copiar</label><div className="color-picker-field"><input id="aliasButtonColor" type="color" value={form.aliasButtonColor || DEFAULT_BUTTON_COLOR} onChange={(event) => updateForm("aliasButtonColor", event.target.value)} /><span>{form.aliasButtonColor || DEFAULT_BUTTON_COLOR}</span></div></div>
                  <p className="optional-description">La tarjeta del alias aparecerá en la página si agregas un alias.</p>
                </section>
                <section className="panel-card optional-panel"><div className="panel-heading"><div><span className="step-number">06</span><h2>Redes sociales</h2></div><ExternalLink size={16} className="optional-icon" /></div>
                  {([ ["instagram", "Instagram"], ["facebook", "Facebook"], ["linkedin", "LinkedIn"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["whatsapp", "WhatsApp"] ] as const).map(([key, label]) => <div className="field" key={key}><label htmlFor={`social-${key}`}>{label}</label><input id={`social-${key}`} type="url" value={form.socialLinks?.[key] || ""} onChange={(event) => updateForm("socialLinks", { ...form.socialLinks, [key]: event.target.value })} placeholder="https://..." /></div>)}
                  <p className="optional-description">Solo se mostrarán las redes con un enlace.</p>
                </section>
                <div className="save-row"><span>Los cambios se publican al guardar.</span><div className="save-row-actions">{notice && !error && <span className="save-confirmation" role="status">{notice}</span>}<button className="primary-button" type="submit" disabled={saving || uploading}><Save size={16} />{saving ? "Guardando..." : "Guardar página"}</button></div></div>
              </div>

              <div className="links-column"><section id="panel-card-share" className="panel-card share-card"><div className="panel-heading"><div><span className="step-number">03</span><h2>Listo para compartir</h2></div></div><p className="share-intro">Añade el enlace a tu tag NFC, imprímelo como QR o envíalo por mensaje.</p>
                  <ShareLink label="Enlace para el tag NFC" url={reviewUrl} onCopy={copy} onQr={setQrValue} />
                  <ShareLink label="Comentarios privados" url={privateUrl} onCopy={copy} onQr={setQrValue} />
                  {form.googleMapsUrl && <a className="maps-shortcut" href={form.googleMapsUrl} target="_blank" rel="noreferrer"><MapPin size={16} /><span><b>Abrir Google Maps</b><small>Ver perfil del lugar</small></span><ArrowUpRight size={15} /></a>}
                </section>             
              </div>
            </form>
          </>}
          </>}
          {activeModule === "links" && <>{(error || notice) && <div className={`toast ${error ? "toast-error" : "toast-success"}`}><span>{error || notice}</span><button onClick={() => { setError(""); setNotice(""); }}><X size={16} /></button></div>}<div className="page-heading dynamic-links-heading"><div className="page-heading-copy"><div className="eyebrow">MÓDULO INDEPENDIENTE</div><h1>Enlaces dinámicos</h1><p>Crea redirecciones reutilizables para tags NFC, códigos QR y otros materiales. Puedes cambiar el destino más adelante.</p></div><span className="dynamic-link-count"><Link2 size={15} /> {dynamicLinks.length} {dynamicLinks.length === 1 ? "enlace" : "enlaces"}</span></div><form className="panel-card dynamic-link-create" onSubmit={createDynamicLink}><div className="panel-heading"><div><span className="step-number"><Plus size={14} /></span><h2>Crear enlace</h2></div><span className="panel-hint">El nombre es opcional</span></div><div className="dynamic-link-create-fields"><div className="field"><label htmlFor="new-link-label">Nombre / etiqueta</label><input id="new-link-label" value={newLink.label} maxLength={80} onChange={(event) => setNewLink((current) => ({ ...current, label: event.target.value }))} placeholder="Ej. Menú de otoño" /></div><div className="field"><label htmlFor="new-link-target">Ruta de destino</label><input id="new-link-target" type="url" value={newLink.targetUrl} required onChange={(event) => setNewLink((current) => ({ ...current, targetUrl: event.target.value }))} placeholder="https://..." /></div><button className="primary-button" type="submit" disabled={saving}><Plus size={15} /> Crear enlace</button></div></form><div className="dynamic-link-list">{dynamicLinks.length === 0 ? <div className="panel-card dynamic-links-empty"><div className="empty-icon"><Link2 size={22} /></div><h2>Aún no hay enlaces</h2><p>Crea tu primer enlace dinámico arriba. Tendrá una URL propia y podrás cambiar su destino cuando quieras.</p></div> : dynamicLinks.map((link) => { const draft = linkDrafts[link.id] || { label: link.label, targetUrl: link.targetUrl }; const publicUrl = `${origin}/n/${link.id}`; const changed = draft.label !== link.label || draft.targetUrl !== link.targetUrl; return <article className="panel-card dynamic-link-card" key={link.id}><div className="dynamic-link-card-top"><div className="dynamic-link-identity"><span className="dynamic-link-icon"><Link2 size={16} /></span><div><h2>{draft.label.trim() || "Enlace sin nombre"}</h2><small>{publicUrl}</small></div></div><a className="dynamic-open-button" href={publicUrl} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Abrir</a></div><div className="dynamic-link-card-fields"><div className="field"><label htmlFor={`label-${link.id}`}>Nombre / etiqueta (opcional)</label><input id={`label-${link.id}`} value={draft.label} maxLength={80} onChange={(event) => setLinkDrafts((current) => ({ ...current, [link.id]: { ...draft, label: event.target.value } }))} placeholder="Ej. Menú de otoño" /></div><div className="field"><label htmlFor={`target-${link.id}`}>Ruta de destino</label><input id={`target-${link.id}`} type="url" value={draft.targetUrl} onChange={(event) => setLinkDrafts((current) => ({ ...current, [link.id]: { ...draft, targetUrl: event.target.value } }))} placeholder="https://..." /></div></div><div className="dynamic-link-card-actions"><button type="button" className="text-action" onClick={() => void copy(publicUrl)}><Copy size={13} /> Copiar enlace</button><button type="button" className="text-action" onClick={() => setQrValue(publicUrl)}><QrCode size={13} /> Generar QR</button><button type="button" className={`dynamic-save-button ${changed ? "has-changes" : ""}`} disabled={!changed || saving} onClick={() => void saveDynamicLink(link.id)}><Save size={14} /> Editar y guardar</button><button type="button" className="dynamic-remove-button" disabled={saving} onClick={() => void deleteDynamicLink(link.id)}><Trash2 size={14} /> Eliminar</button></div></article>; })}</div></>}
        </div>
      </section>

      {creating && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setCreating(false)}><form className="create-modal" onSubmit={createClient}><button type="button" className="modal-close" onClick={() => setCreating(false)}><X size={18} /></button><div className="eyebrow">NUEVO ESPACIO</div><h2>Una nueva experiencia<br />empieza aquí.</h2><p>Cuéntanos el nombre del lugar. Podrás ajustar su enlace antes de crear la página.</p><div className="field"><label htmlFor="new-name">Nombre del lugar</label><input id="new-name" autoFocus value={newName} onChange={(event) => { const name = event.target.value; setNewName(name); if (!slugEdited) setNewSlug(slugify(name)); }} placeholder="Ej. Café Lumbre" required maxLength={120} /></div><div className="field"><label htmlFor="new-slug">Enlace personalizado</label><div className="slug-input"><span>/resenas/</span><input id="new-slug" value={newSlug} onChange={(event) => { setSlugEdited(true); setNewSlug(slugify(event.target.value)); }} placeholder="cafe-lumbre" required maxLength={70} /></div><small>Solo letras minúsculas, números y guiones.</small></div>{error && <div className="inline-error">{error}</div>}<button className="primary-button modal-submit" type="submit" disabled={saving}><Plus size={16} />{saving ? "Creando…" : "Crear página"}</button></form></div>}
      {confirmDelete && <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setConfirmDelete(false)}><div className="confirm-delete-modal"><div className="eyebrow">ELIMINAR CLIENTE</div><h2>¿De verdad quieres eliminar este cliente?</h2><p>{form.placeName}</p><div className="confirm-delete-actions"><button type="button" onClick={() => setConfirmDelete(false)}>Cancelar</button><button type="button" onClick={deleteClient} disabled={saving}>{saving ? "Eliminando..." : "Eliminar"}</button></div></div></div>}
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

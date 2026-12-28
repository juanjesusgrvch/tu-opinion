export const DEFAULT_BUTTON_COLOR = "#e4ff6b";
export type MenuButton = { label: string; type: "pdf" | "images" | "link"; url: string; path: string; images: Array<{ url: string; path: string }>; color?: string };
export type SocialLinks = { instagram?: string; facebook?: string; linkedin?: string; tiktok?: string; youtube?: string; whatsapp?: string };
export type ClientRecord = {
  slug: string; placeName: string; pageTitle: string; googleMapsUrl: string; backgroundUrl: string; backgroundPath: string;
  menuButtons: MenuButton[]; wifiSsid: string; wifiPassword: string; privateCommentsToken: string;
  bankAlias: string; wifiButtonColor: string; aliasButtonColor: string;
  dynamicRedirectToken: string; dynamicRedirectUrl: string;
  socialLinks?: SocialLinks;
  createdAt: string | null; updatedAt: string | null;
};
export async function authenticatedFetch(user: { getIdToken: () => Promise<string> }, input: RequestInfo | URL, init: RequestInit = {}) {
  const token = await user.getIdToken(); const headers = new Headers(init.headers); headers.set("Authorization", `Bearer ${token}`); return fetch(input, { ...init, headers });
}
export function slugify(value: string) { return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
export const socialLinkKeys = ["instagram", "facebook", "linkedin", "tiktok", "youtube", "whatsapp"] as const;
export function normalizeSocialLinks(value: unknown): SocialLinks {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: SocialLinks = {};
  for (const key of socialLinkKeys) {
    const raw = (value as Record<string, unknown>)[key];
    if (typeof raw !== "string") continue;
    const url = raw.trim();
    if (!url) continue;
    try { if (["http:", "https:"].includes(new URL(url).protocol)) result[key] = url; } catch { /* Ignore invalid stored values. */ }
  }
  return result;
}

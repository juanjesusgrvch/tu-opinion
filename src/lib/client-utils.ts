export type ClientRecord = {
  slug: string;
  placeName: string;
  pageTitle: string;
  googleMapsUrl: string;
  backgroundUrl: string;
  backgroundPath: string;
  catalogMode: "none" | "images" | "pdf";
  catalogButtonLabel: string;
  catalogPdfUrl: string;
  catalogPdfPath: string;
  catalogImages: Array<{ url: string; path: string }>;
  wifiSsid: string;
  wifiPassword: string;
  privateCommentsToken: string;
  createdAt: string | null;
  updatedAt: string | null;
};

export async function authenticatedFetch(
  user: { getIdToken: () => Promise<string> },
  input: RequestInfo | URL,
  init: RequestInit = {},
) {
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}

export function slugify(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}


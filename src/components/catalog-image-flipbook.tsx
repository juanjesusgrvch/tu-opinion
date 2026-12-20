"use client";

import dynamic from "next/dynamic";

type ImagePage = { url: string; path: string };
type Props = { images: ImagePage[]; index: number; onIndexChange: (index: number) => void };

const CatalogImageFlipbookClient = dynamic(() => import("@/components/catalog-image-flipbook-client"), {
  ssr: false,
  loading: () => <div className="catalog-stage catalog-stage-loading" aria-label="Cargando catálogo" />,
});

export function CatalogImageFlipbook(props: Props) {
  return <CatalogImageFlipbookClient {...props} />;
}

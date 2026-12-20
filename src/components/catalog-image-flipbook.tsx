"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";

const FlipBook = dynamic(() => import("react-pageflip").then((module) => module.default), { ssr: false });

export function CatalogImageFlipbook({ images, index, onIndexChange }: { images: Array<{ url: string; path: string }>; index: number; onIndexChange: (index: number) => void }) {
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => {
    let pointers = 0;
    const update = () => setZoomed(pointers > 1 || (window.visualViewport?.scale ?? 1) > 1.01);
    const down = () => { pointers += 1; update(); };
    const up = () => { pointers = Math.max(0, pointers - 1); update(); };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    window.visualViewport?.addEventListener("resize", update);
    update();
    return () => { window.removeEventListener("pointerdown", down, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", up, true); window.visualViewport?.removeEventListener("resize", update); };
  }, []);
  return <div className={`catalog-flipbook ${zoomed ? "is-zoomed" : ""}`}>
    {/* @ts-expect-error react-pageflip's component props are not generic in its published types */}
    <FlipBook key={`${images.length}-${zoomed}`} width={470} height={650} size="stretch" minWidth={270} maxWidth={650} minHeight={380} maxHeight={820} showCover={false} mobileScrollSupport={!zoomed} useMouseEvents={!zoomed} swipeDistance={zoomed ? 99999 : 35} onFlip={(event: { data: number }) => onIndexChange(event.data)} startPage={index}>
      {(Array.isArray(images) ? images : []).map((image, pageIndex) => <div className="catalog-flip-page" key={image.path || image.url}><img src={image.url} alt={`Página ${pageIndex + 1} del catálogo`} draggable={false} /><span>{String(pageIndex + 1).padStart(2, "0")}</span></div>)}
    </FlipBook>
  </div>;
}

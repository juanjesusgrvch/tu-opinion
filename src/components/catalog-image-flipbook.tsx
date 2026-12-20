"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import { TransformComponent, TransformWrapper, type ReactZoomPanPinchRef } from "react-zoom-pan-pinch";

const FlipBook = dynamic(() => import("react-pageflip").then((module) => module.default), { ssr: false });
type FlipBookHandle = { pageFlip: () => { flip: (page: number) => void; flipPrev: () => void; flipNext: () => void } };

export function CatalogImageFlipbook({ images, index, onIndexChange }: { images: Array<{ url: string; path: string }>; index: number; onIndexChange: (index: number) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const flipRef = useRef<FlipBookHandle>(null);
  const transformRef = useRef<ReactZoomPanPinchRef>(null);
  const [size, setSize] = useState({ width: 360, height: 500 });
  const [isZoomed, setIsZoomed] = useState(false);
  const [isMultiTouch, setIsMultiTouch] = useState(false);
  const gestureLocked = isZoomed || isMultiTouch;

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const ratio = 470 / 650;
      const width = Math.max(180, Math.min(rect.width, rect.height * ratio));
      const height = Math.max(250, Math.min(rect.height, width / ratio));
      setSize({ width: Math.round(height * ratio), height: Math.round(height) });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    measure();
    return () => { observer.disconnect(); window.removeEventListener("resize", measure); window.removeEventListener("orientationchange", measure); };
  }, []);

  useEffect(() => { flipRef.current?.pageFlip().flip(index); }, [index, size]);
  const onTransform = useCallback((ref: ReactZoomPanPinchRef, state: { scale: number }) => setIsZoomed(state.scale > 1.02), []);
  const onZoomStop = useCallback((ref: ReactZoomPanPinchRef) => setIsZoomed(ref.state.scale > 1.02), []);

  return <div ref={containerRef} className="catalog-stage" onTouchStartCapture={(event) => setIsMultiTouch(event.touches.length >= 2)} onTouchEndCapture={(event) => setIsMultiTouch(event.touches.length >= 2)}>
    <TransformWrapper ref={transformRef} initialScale={1} minScale={1} maxScale={3.5} centerOnInit centerZoomedOut limitToBounds doubleClick={{ mode: "toggle", step: 1.5 }} pinch={{ step: 5 }} autoAlignment={{ sizeX: 0, sizeY: 0, velocityAlignmentTime: 250 }} zoomAnimation={{ animationTime: 220, animationType: "easeOut" }} panning={{ disabled: !gestureLocked }} onTransform={onTransform} onZoomStop={onZoomStop}>
      <TransformComponent wrapperClass="catalog-transform-viewport" contentClass="catalog-transform-content">
        <div className={`catalog-flipbook-inner ${gestureLocked ? "gestures-locked" : ""}`}>
          <FlipBook key={`${size.width}x${size.height}-${images.length}`} ref={flipRef} className="catalog-flipbook" style={{}} width={size.width} height={size.height} size="fixed" minWidth={180} maxWidth={size.width} minHeight={250} maxHeight={size.height} startPage={index} drawShadow showPageCorners maxShadowOpacity={0.5} flippingTime={550} swipeDistance={25} usePortrait useMouseEvents mobileScrollSupport={false} showCover={false} autoSize={false} startZIndex={0} clickEventForward={false} disableFlipByClick={false} onFlip={(event: { data: number }) => { if (gestureLocked) { transformRef.current?.resetTransform(220); setIsZoomed(false); } onIndexChange(event.data); }}>
            {(Array.isArray(images) ? images : []).map((image, pageIndex) => <div className="catalog-flip-page" key={image.path || image.url}><img src={image.url} alt={`Página ${pageIndex + 1} del catálogo`} draggable={false} /><span>{String(pageIndex + 1).padStart(2, "0")}</span></div>)}
          </FlipBook>
        </div>
      </TransformComponent>
    </TransformWrapper>
  </div>;
}

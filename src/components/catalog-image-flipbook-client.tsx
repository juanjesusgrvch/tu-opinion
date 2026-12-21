"use client";

import HTMLFlipBook from "react-pageflip";
import { forwardRef, useCallback, useEffect, useRef, useState } from "react";
import { TransformComponent, TransformWrapper, type ReactZoomPanPinchRef } from "react-zoom-pan-pinch";

type ImagePage = { url: string; path: string };
type Props = { images: ImagePage[]; index: number; onIndexChange: (index: number) => void };
type FlipApi = { flip: (page: number) => void; flipPrev: () => void; flipNext: () => void; getCurrentPageIndex: () => number };
type FlipBookHandle = { pageFlip?: () => FlipApi | undefined };
type FlipPageProps = { image: ImagePage; pageIndex: number };

const FlipPage = forwardRef<HTMLDivElement, FlipPageProps>(function FlipPage({ image, pageIndex }, ref) {
  return <div ref={ref} className="catalog-flip-page"><img src={image.url} alt={`Página ${pageIndex + 1} del catálogo`} draggable={false} /><span>{String(pageIndex + 1).padStart(2, "0")}</span></div>;
});

export default function CatalogImageFlipbookClient({ images, index, onIndexChange }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<FlipBookHandle | null>(null);
  const transformRef = useRef<ReactZoomPanPinchRef>(null);
  const [dimensions, setDimensions] = useState({ pageWidth: 0, pageHeight: 0 });
  const [aspectRatio, setAspectRatio] = useState(470 / 650);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isMultiTouch, setIsMultiTouch] = useState(false);
  const gestureLocked = isZoomed || isMultiTouch;
  const safeImages = Array.isArray(images) ? images : [];

  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      if (image.naturalWidth > 0 && image.naturalHeight > 0) setAspectRatio(image.naturalWidth / image.naturalHeight);
    };
    image.src = safeImages[0]?.url || "";
  }, [safeImages]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const availableWidth = Math.max(280, Math.floor(rect.width - 16));
        const availableHeight = Math.max(320, Math.floor(rect.height - 16));
        const pageWidth = Math.min(availableWidth, 720, availableHeight * aspectRatio);
        const pageHeight = pageWidth / aspectRatio;
        if (pageWidth > 0 && pageHeight > 0) setDimensions({ pageWidth: Math.floor(pageWidth), pageHeight: Math.floor(pageHeight) });
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    measure();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("resize", measure); window.removeEventListener("orientationchange", measure); };
  }, [aspectRatio]);

  const safelyWithBook = useCallback((action: (api: FlipApi) => void) => {
    try {
      const api = bookRef.current?.pageFlip?.();
      if (!api) return;
      action(api);
    } catch {
      // The library may be between mount states during orientation changes.
    }
  }, []);

  useEffect(() => {
    if (safeImages.length <= 1 || dimensions.pageWidth <= 0 || dimensions.pageHeight <= 0) return;
    safelyWithBook((api) => {
      if (api.getCurrentPageIndex() !== index) api.flip(index);
    });
  }, [dimensions, index, safeImages.length, safelyWithBook]);

  const onTransform = useCallback((_ref: ReactZoomPanPinchRef, state: { scale: number }) => setIsZoomed(state.scale > 1.02), []);
  const onZoomStop = useCallback((ref: ReactZoomPanPinchRef) => setIsZoomed(ref.state.scale > 1.02), []);
  const pagesReady = dimensions.pageWidth > 0 && dimensions.pageHeight > 0 && safeImages.length > 0;

  return <div ref={containerRef} className="catalog-stage" onTouchStartCapture={(event) => setIsMultiTouch(event.touches.length >= 2)} onTouchEndCapture={(event) => setIsMultiTouch(event.touches.length >= 2)}>
    <TransformWrapper ref={transformRef} initialScale={1} minScale={1} maxScale={3.5} centerOnInit centerZoomedOut limitToBounds doubleClick={{ mode: "toggle", step: 1.5 }} pinch={{ step: 5 }} autoAlignment={{ sizeX: 0, sizeY: 0, velocityAlignmentTime: 250 }} zoomAnimation={{ animationTime: 220, animationType: "easeOut" }} panning={{ disabled: !gestureLocked }} onTransform={onTransform} onZoomStop={onZoomStop}>
      <TransformComponent wrapperClass="catalog-transform-viewport" contentClass="catalog-transform-content" wrapperStyle={{ width: "100%", height: "100%" }} contentStyle={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {!pagesReady ? <div className="catalog-stage-placeholder" aria-label="Cargando catálogo" /> : safeImages.length === 1 ? <div className="catalog-single-page" style={{ width: dimensions.pageWidth, height: dimensions.pageHeight }}><img src={safeImages[0].url} alt="Página 1 del catálogo" draggable={false} /><span>01</span></div> : <div className={`catalog-flipbook-inner ${gestureLocked ? "gestures-locked" : ""}`} style={{ width: dimensions.pageWidth, height: dimensions.pageHeight }}>
          <HTMLFlipBook key={`${dimensions.pageWidth}x${dimensions.pageHeight}`} ref={bookRef} className="catalog-flipbook" style={{}} width={dimensions.pageWidth} height={dimensions.pageHeight} size="fixed" minWidth={dimensions.pageWidth} maxWidth={dimensions.pageWidth} minHeight={dimensions.pageHeight} maxHeight={dimensions.pageHeight} startPage={Math.min(index, safeImages.length - 1)} drawShadow showPageCorners maxShadowOpacity={0.5} flippingTime={550} swipeDistance={25} usePortrait={true} useMouseEvents mobileScrollSupport={false} showCover={false} autoSize={false} startZIndex={0} clickEventForward={false} disableFlipByClick={false} onFlip={(event: { data: number }) => {
            if (gestureLocked) { try { transformRef.current?.resetTransform(220); } catch { /* safe while unmounting */ } setIsZoomed(false); }
            onIndexChange(event.data);
          }}>
            {safeImages.map((image, pageIndex) => <FlipPage key={image.path || image.url} image={image} pageIndex={pageIndex} />)}
          </HTMLFlipBook>
        </div>}
      </TransformComponent>
    </TransformWrapper>
  </div>;
}

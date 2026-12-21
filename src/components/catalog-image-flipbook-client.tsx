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
  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<FlipBookHandle | null>(null);
  const transformRef = useRef<ReactZoomPanPinchRef>(null);
  const [dimensions, setDimensions] = useState({ pageWidth: 0, pageHeight: 0 });
  const [aspectRatio, setAspectRatio] = useState(3 / 4);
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
    const stage = stageRef.current?.parentElement;
    if (!stage) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const styles = window.getComputedStyle(stage);
        const horizontalPadding = Number.parseFloat(styles.paddingLeft) + Number.parseFloat(styles.paddingRight);
        const verticalPadding = Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom);
        const availableWidth = Math.max(0, stage.clientWidth - horizontalPadding);
        const availableHeight = Math.max(0, stage.clientHeight - verticalPadding);
        if (availableWidth <= 0 || availableHeight <= 0) return;
        const ratio = aspectRatio || 0.72;
        let pageWidth = Math.min(availableWidth, 760);
        let pageHeight = Math.floor(pageWidth / ratio);
        if (pageHeight > availableHeight) {
          pageHeight = availableHeight;
          pageWidth = Math.floor(pageHeight * ratio);
        }
        if (pageWidth >= 120 && pageHeight >= 120) setDimensions({ pageWidth, pageHeight });
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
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

  return <div ref={stageRef} className="catalog-stage" onTouchStartCapture={(event) => setIsMultiTouch(event.touches.length >= 2)} onTouchEndCapture={(event) => setIsMultiTouch(event.touches.length >= 2)}>
    <TransformWrapper ref={transformRef} initialScale={1} minScale={1} maxScale={3.5} centerOnInit={true} centerZoomedOut={true} limitToBounds={true} doubleClick={{ mode: "toggle", step: 1.6 }} pinch={{ step: 5 }} autoAlignment={{ sizeX: 0, sizeY: 0, velocityAlignmentTime: 240 }} zoomAnimation={{ animationTime: 220, animationType: "easeOut" }} panning={{ disabled: !gestureLocked }} onTransform={onTransform} onZoomStop={onZoomStop}>
      <TransformComponent wrapperClass="catalog-transform-viewport" contentClass="catalog-transform-content" wrapperStyle={{ width: "100%", height: "100%", overflow: "hidden" }} contentStyle={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        {!pagesReady ? <div className="catalog-stage-placeholder" aria-label="Cargando catálogo" /> : safeImages.length === 1 ? <div className="catalog-single-page" style={{ width: dimensions.pageWidth, height: dimensions.pageHeight }}><img src={safeImages[0].url} alt="Página 1 del catálogo" draggable={false} /><span>01</span></div> : <div className={`catalog-book-frame ${gestureLocked ? "gestures-locked" : ""}`} style={{ width: dimensions.pageWidth, height: dimensions.pageHeight, position: "relative" }}>
          <HTMLFlipBook key={`${dimensions.pageWidth}x${dimensions.pageHeight}`} ref={bookRef} className="catalog-flipbook" style={{}} width={dimensions.pageWidth} height={dimensions.pageHeight} size="fixed" minWidth={dimensions.pageWidth} maxWidth={dimensions.pageWidth} minHeight={dimensions.pageHeight} maxHeight={dimensions.pageHeight} startPage={Math.min(index, safeImages.length - 1)} drawShadow={true} showPageCorners={true} maxShadowOpacity={0.45} flippingTime={480} swipeDistance={20} usePortrait={true} useMouseEvents={true} mobileScrollSupport={false} showCover={false} autoSize={false} startZIndex={0} clickEventForward={false} disableFlipByClick={false} onFlip={(event: { data: number }) => {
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

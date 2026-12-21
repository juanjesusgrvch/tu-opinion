"use client";

import HTMLFlipBook from "react-pageflip";
import { forwardRef, useCallback, useEffect, useRef, useState } from "react";
import {
  TransformComponent,
  TransformWrapper,
  type ReactZoomPanPinchRef,
} from "react-zoom-pan-pinch";

type ImagePage = { url: string; path: string };
type Props = {
  images: ImagePage[];
  index: number;
  onIndexChange: (index: number) => void;
};

type FlipApi = {
  flip: (page: number) => void;
  flipPrev: () => void;
  flipNext: () => void;
  getCurrentPageIndex: () => number;
};

type FlipBookHandle = {
  pageFlip?: () => FlipApi | undefined;
};

type FlipPageProps = {
  image: ImagePage;
  pageIndex: number;
};

const FlipPage = forwardRef<HTMLDivElement, FlipPageProps>(function FlipPage(
  { image, pageIndex },
  ref
) {
  return (
    <div ref={ref} className="catalog-flip-page">
      <img
        src={image.url}
        alt={`Página ${pageIndex + 1} del catálogo`}
        draggable={false}
      />
      <span className="catalog-page-badge">
        {String(pageIndex + 1).padStart(2, "0")}
      </span>
    </div>
  );
});

export default function CatalogImageFlipbookClient({
  images,
  index,
  onIndexChange,
}: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const bookRef = useRef<FlipBookHandle | null>(null);
  const transformRef = useRef<ReactZoomPanPinchRef>(null);

  const [dimensions, setDimensions] = useState({ pageWidth: 0, pageHeight: 0 });
  const [aspectRatio, setAspectRatio] = useState(3 / 4);
  const [isZoomed, setIsZoomed] = useState(false);
  const [isMultiTouch, setIsMultiTouch] = useState(false);

  const safeImages = Array.isArray(images) ? images : [];
  const clampedIndex = Math.max(0, Math.min(index, Math.max(0, safeImages.length - 1)));
  const gestureLocked = isZoomed || isMultiTouch;

  // Detecta la relación de aspecto real de la primera imagen
  useEffect(() => {
    const firstUrl = safeImages[0]?.url;
    if (!firstUrl) return;
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setAspectRatio(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = firstUrl;
    return () => {
      active = false;
    };
  }, [safeImages]);

  // Mide directamente el escenario disponible con padding mínimo en móvil/tablet
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = stage.getBoundingClientRect();
        const isSmallOrMedium = window.innerWidth <= 1024;
        const padX = isSmallOrMedium ? 12 : 32;
        const padY = isSmallOrMedium ? 12 : 24;

        const availW = Math.max(0, Math.floor(rect.width - padX));
        const availH = Math.max(0, Math.floor(rect.height - padY));
        if (availW < 120 || availH < 120) return;

        const ratio = Math.min(aspectRatio || 0.75, 0.78);
        const maxBookW = isSmallOrMedium ? availW : Math.min(availW, 560);

        let pageWidth = maxBookW;
        let pageHeight = Math.floor(pageWidth / ratio);

        if (pageHeight > availH) {
          pageHeight = availH;
          pageWidth = Math.floor(pageHeight * ratio);
        }

        // Respaldo final: asegura altura estrictamente mayor que el ancho
        if (pageWidth >= pageHeight) {
          pageWidth = Math.floor(pageHeight * 0.78);
        }

        if (pageWidth >= 120 && pageHeight >= 120) {
          setDimensions((prev) => {
            // Evita remontar el libro por micro-cambios de la barra del navegador móvil
            if (
              Math.abs(prev.pageWidth - pageWidth) < 4 &&
              Math.abs(prev.pageHeight - pageHeight) < 4
            ) {
              return prev;
            }
            return { pageWidth, pageHeight };
          });
        }
      });
    };

    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    window.addEventListener("resize", measure);
    window.addEventListener("orientationchange", measure);
    measure();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("orientationchange", measure);
    };
  }, [aspectRatio]);

  const safelyWithBook = useCallback((action: (api: FlipApi) => void) => {
    try {
      const api = bookRef.current?.pageFlip?.();
      if (!api) return;
      action(api);
    } catch {
      // El libro puede estar remontándose al rotar pantalla
    }
  }, []);

  // Sincroniza cambios externos de página (botones anterior/siguiente)
  useEffect(() => {
    if (safeImages.length <= 1 || dimensions.pageWidth <= 0 || dimensions.pageHeight <= 0) {
      return;
    }
    safelyWithBook((api) => {
      const current = api.getCurrentPageIndex();
      if (typeof current === "number" && current !== clampedIndex) {
        if (isZoomed) {
          try {
            transformRef.current?.resetTransform(180);
          } catch {
            // ignorar si está desmontando
          }
          setIsZoomed(false);
        }
        api.flip(clampedIndex);
      }
    });
  }, [clampedIndex, dimensions.pageHeight, dimensions.pageWidth, isZoomed, safeImages.length, safelyWithBook]);

const onTransform = useCallback(
    (_ref: ReactZoomPanPinchRef, state: { scale: number }) => {
      setIsZoomed(state.scale > 1.02);
    },
    []
  );

  const onZoomStop = useCallback((ref: ReactZoomPanPinchRef) => {
    setIsZoomed(ref.state.scale > 1.02);
  }, []);

  const pagesReady =
    dimensions.pageWidth > 0 && dimensions.pageHeight > 0 && safeImages.length > 0;

  return (
    <div
      ref={stageRef}
      className="catalog-stage"
      onTouchStartCapture={(event) => setIsMultiTouch(event.touches.length >= 2)}
      onTouchEndCapture={(event) => setIsMultiTouch(event.touches.length >= 2)}
      onTouchCancelCapture={() => setIsMultiTouch(false)}
    >
    <TransformWrapper
        ref={transformRef}
        initialScale={1}
        minScale={1}
        maxScale={3.5}
        centerOnInit={true}
        centerZoomedOut={true}
        limitToBounds={true}
        doubleClick={{ mode: "toggle", step: 1.6 }}
        pinch={{ step: 5 }}
        autoAlignment={{ sizeX: 0, sizeY: 0, velocityAlignmentTime: 240 }}
        zoomAnimation={{ animationTime: 220, animationType: "easeOut" }}
        panning={{ disabled: !gestureLocked }}
        onTransform={onTransform}
        onZoomStop={onZoomStop}
      >
        <TransformComponent
          wrapperClass="catalog-transform-viewport"
          contentClass="catalog-transform-content"
          wrapperStyle={{ width: "100%", height: "100%", overflow: "hidden" }}
          contentStyle={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {!pagesReady ? (
            <div className="catalog-stage-placeholder" aria-label="Cargando catálogo" />
          ) : safeImages.length === 1 ? (
            <div
              className="catalog-single-page"
              style={{ width: dimensions.pageWidth, height: dimensions.pageHeight }}
            >
              <img
                src={safeImages[0].url}
                alt="Página 1 del catálogo"
                draggable={false}
              />
              <span className="catalog-page-badge">01</span>
            </div>
          ) : (
            <div
              className={`catalog-book-frame ${gestureLocked ? "gestures-locked" : ""}`}
              style={{
                width: dimensions.pageWidth,
                height: dimensions.pageHeight,
                position: "relative",
              }}
            >
              <HTMLFlipBook
                key={`${dimensions.pageWidth}x${dimensions.pageHeight}`}
                ref={bookRef}
                className="catalog-flipbook"
                style={{ width: "100%", height: "100%" }}
                width={dimensions.pageWidth}
                height={dimensions.pageHeight}
                size="stretch"
                minWidth={dimensions.pageWidth}
                maxWidth={dimensions.pageWidth}
                minHeight={dimensions.pageHeight}
                maxHeight={dimensions.pageHeight}
                startPage={clampedIndex}
                drawShadow={true}
                showPageCorners={true}
                maxShadowOpacity={0.45}
                flippingTime={480}
                swipeDistance={20}
                usePortrait={true}
                autoSize={true}
                useMouseEvents={true}
                mobileScrollSupport={false}
                showCover={false}
                startZIndex={0}
                clickEventForward={false}
                disableFlipByClick={false}
                onFlip={(event: { data: number }) => {
                  if (gestureLocked) {
                    try {
                      transformRef.current?.resetTransform(200);
                    } catch {
                      // ignorar si está desmontando
                    }
                    setIsZoomed(false);
                  }
                  onIndexChange(event.data);
                }}
              >
                {safeImages.map((image, pageIndex) => (
                  <FlipPage
                    key={image.path || image.url}
                    image={image}
                    pageIndex={pageIndex}
                  />
                ))}
              </HTMLFlipBook>
            </div>
          )}
        </TransformComponent>
      </TransformWrapper>
    </div>
  );
}
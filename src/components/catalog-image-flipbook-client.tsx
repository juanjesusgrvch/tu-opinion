"use client";

import { useEffect, useRef } from "react";
import { Swiper, SwiperSlide } from "swiper/react";
import { EffectCreative, Zoom } from "swiper/modules";
import type { Swiper as SwiperInstance } from "swiper";
import "swiper/css";
import "swiper/css/effect-creative";
import "swiper/css/zoom";

type ImagePage = { url: string; path: string };
type Props = {
  images: ImagePage[];
  index: number;
  onIndexChange: (index: number) => void;
};

export default function CatalogImageFlipbookClient({
  images,
  index,
  onIndexChange,
}: Props) {
  const swiperRef = useRef<SwiperInstance | null>(null);
  const safeImages = Array.isArray(images) ? images : [];
  const clampedIndex = Math.max(0, Math.min(index, safeImages.length - 1));

  useEffect(() => {
    const swiper = swiperRef.current;
    if (!swiper || swiper.destroyed || swiper.activeIndex === clampedIndex) return;
    swiper.zoom?.out();
    swiper.slideTo(clampedIndex);
  }, [clampedIndex]);

  return (
    <Swiper
      className="catalog-swiper"
      modules={[EffectCreative, Zoom]}
      slidesPerView={1}
      initialSlide={clampedIndex}
      speed={360}
      resistanceRatio={0.65}
      grabCursor={true}
      effect="creative"
      creativeEffect={{
        prev: {
          shadow: true,
          translate: ["-100%", 0, 0],
        },
        next: {
          shadow: true,
          translate: ["18%", 0, -1],
          scale: 0.94,
          opacity: 0.85,
        },
      }}
      zoom={{ maxRatio: 3.5, minRatio: 1, toggle: true }}
      onSwiper={(swiper) => {
        swiperRef.current = swiper;
      }}
      onSlideChange={(swiper) => onIndexChange(swiper.activeIndex)}
    >
      {safeImages.map((image, pageIndex) => (
        <SwiperSlide key={image.path || image.url}>
          <div className="swiper-zoom-container">
            <img
              src={image.url}
              alt={`Página ${pageIndex + 1} del catálogo`}
              draggable={false}
            />
            <span className="catalog-page-badge" aria-hidden="true">
              {String(pageIndex + 1).padStart(2, "0")}
            </span>
          </div>
        </SwiperSlide>
      ))}
    </Swiper>
  );
}

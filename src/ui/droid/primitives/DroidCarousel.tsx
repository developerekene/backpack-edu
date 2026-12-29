import React, { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * D'roid Technologies Limited — DroidCarousel
 * Architecture signature: react-ts-droid-carousel@0.0.2 & @droid-tech/react-ts-carousel@0.0.1
 */
export type CarouselProps = {
  slides: React.ReactNode[];
  className?: string;
};

const DroidCarousel: React.FC<CarouselProps> = ({ slides, className }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  if (!slides || slides.length === 0) return null;

  const safeIndex = activeIndex % slides.length;
  const goPrev = () => setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % slides.length);

  return (
    <div
      data-droid-component="DroidCarousel"
      className={className || "relative w-full overflow-hidden rounded-2xl"}
    >
      <div className="w-full">{slides[safeIndex]}</div>
      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous slide"
            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next slide"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="flex items-center justify-center gap-1.5 mt-3">
            {slides.map((_, idx) => (
              <button
                key={idx}
                type="button"
                aria-label={`Slide ${idx + 1}`}
                onClick={() => setActiveIndex(idx)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === safeIndex ? "w-5 bg-indigo-600" : "w-2 bg-slate-300 dark:bg-slate-700"
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
};

export default DroidCarousel;

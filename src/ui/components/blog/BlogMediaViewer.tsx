import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, X, Layers } from "lucide-react";
import { BlogMediaItem, BlogMediaLayout } from "../../../types";
import { getEmbedVideoUrl } from "../../../lib/blogStore";
import { LoadingImage } from "../LoadingImage";

interface BlogMediaViewerProps {
  layout: BlogMediaLayout;
  media: BlogMediaItem[];
}

export const BlogMediaViewer: React.FC<BlogMediaViewerProps> = ({
  layout,
  media,
}) => {
  const [slideIndex, setSlideIndex] = useState(0);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxCaption, setLightboxCaption] = useState<string | undefined>(undefined);

  if (!media || media.length === 0 || layout === "none") return null;

  const safeIndex = Math.min(slideIndex, Math.max(0, media.length - 1));

  // 1. Video Layout
  if (layout === "video" || (media.length === 1 && media[0].type === "video")) {
    const item = media[0];
    const embedUrl = getEmbedVideoUrl(item.url);

    return (
      <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/80 bg-slate-950">
        {embedUrl ? (
          <div className="aspect-video w-full">
            <iframe
              src={embedUrl}
              title={item.caption || "Embedded video"}
              className="w-full h-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : (
          <video
            src={item.url}
            controls
            playsInline
            preload="metadata"
            className="w-full max-h-[460px] object-contain bg-black"
          />
        )}
        {item.caption && (
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0d1f2e] border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 font-body">
            {item.caption}
          </div>
        )}
      </div>
    );
  }

  // 2. Slideshow / Multi-Slide Carousel Layout
  if (layout === "slideshow" || media.length > 1) {
    const current = media[safeIndex];
    const goPrev = () =>
      setSlideIndex((prev) => (prev === 0 ? media.length - 1 : prev - 1));
    const goNext = () =>
      setSlideIndex((prev) => (prev === media.length - 1 ? 0 : prev + 1));

    return (
      <>
        <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/80 bg-slate-950 select-none">
          <div className="relative aspect-[4/3] sm:aspect-[16/10] max-h-[460px] w-full bg-slate-950 flex items-center justify-center group">
            {current.type === "video" ? (
              (() => {
                const embedUrl = getEmbedVideoUrl(current.url);
                return embedUrl ? (
                  <iframe
                    src={embedUrl}
                    title={current.caption || `Slide ${safeIndex + 1}`}
                    className="w-full h-full"
                    allowFullScreen
                  />
                ) : (
                  <video
                    src={current.url}
                    controls
                    playsInline
                    className="w-full h-full object-contain"
                  />
                );
              })()
            ) : (
              <LoadingImage
                src={current.url}
                alt={current.caption || `Slide ${safeIndex + 1}`}
                wrapperClassName="w-full h-full flex items-center justify-center"
                className="w-full h-full object-contain cursor-pointer"
                onClick={() => {
                  setLightboxUrl(current.url);
                  setLightboxCaption(current.caption);
                }}
              />
            )}

            {/* Top-left Slideshow Counter */}
            <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/80 backdrop-blur-xs border border-white/10 text-white text-[11px] font-semibold flex items-center space-x-1.5">
              <Layers className="w-3.5 h-3.5 text-[#04a4ec]" />
              <span>
                Slide {safeIndex + 1} of {media.length}
              </span>
            </div>

            {/* Top-right Expand Button */}
            {current.type === "image" && (
              <button
                type="button"
                onClick={() => {
                  setLightboxUrl(current.url);
                  setLightboxCaption(current.caption);
                }}
                className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-900 text-white border border-white/10 opacity-85 group-hover:opacity-100 transition cursor-pointer"
                title="View full size"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Prev / Next Controls */}
            {media.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrev}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/75 hover:bg-slate-900 text-white border border-white/15 flex items-center justify-center transition shadow-md cursor-pointer"
                  aria-label="Previous slide"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={goNext}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/75 hover:bg-slate-900 text-white border border-white/15 flex items-center justify-center transition shadow-md cursor-pointer"
                  aria-label="Next slide"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}
          </div>

          {/* Caption + Dot Indicators */}
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0d1f2e] border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate font-body">
              {current.caption || `Slide ${safeIndex + 1}`}
            </p>
            {media.length > 1 && (
              <div className="flex items-center space-x-1.5 shrink-0">
                {media.map((m, idx) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSlideIndex(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === safeIndex
                        ? "w-5 bg-[#0078d4] dark:bg-[#04a4ec]"
                        : "w-1.5 bg-slate-300 dark:bg-slate-600 hover:bg-slate-400"
                    }`}
                    aria-label={`Go to slide ${idx + 1}`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        {lightboxUrl && (
          <div
            className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setLightboxUrl(null)}
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div
              className="max-w-5xl max-h-[88vh] flex flex-col items-center"
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={lightboxUrl}
                alt={lightboxCaption || "Full size preview"}
                className="max-w-full max-h-[80vh] object-contain rounded-lg"
              />
              {lightboxCaption && (
                <p className="mt-3 text-sm text-slate-200 text-center">
                  {lightboxCaption}
                </p>
              )}
            </div>
          </div>
        )}
      </>
    );
  }

  // 3. Single Image Layout
  const single = media[0];
  return (
    <>
      <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/80 bg-slate-100 dark:bg-slate-950 relative group">
        <LoadingImage
          src={single.url}
          alt={single.caption || "Post attachment"}
          wrapperClassName="w-full min-h-[200px]"
          className="w-full max-h-[480px] object-cover cursor-pointer"
          onClick={() => {
            setLightboxUrl(single.url);
            setLightboxCaption(single.caption);
          }}
        />
        <button
          type="button"
          onClick={() => {
            setLightboxUrl(single.url);
            setLightboxCaption(single.caption);
          }}
          className="absolute top-3 right-3 p-1.5 rounded-lg bg-slate-950/75 text-white border border-white/10 opacity-0 group-hover:opacity-100 transition cursor-pointer"
          title="View full size"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        {single.caption && (
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0d1f2e] border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 font-body">
            {single.caption}
          </div>
        )}
      </div>

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[10000] bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div
            className="max-w-5xl max-h-[88vh] flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxUrl}
              alt={lightboxCaption || "Full size preview"}
              className="max-w-full max-h-[80vh] object-contain rounded-lg"
            />
            {lightboxCaption && (
              <p className="mt-3 text-sm text-slate-200 text-center">
                {lightboxCaption}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
};

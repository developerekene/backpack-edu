import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, Play, X } from "lucide-react";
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
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const touchStartXRef = useRef<number | null>(null);

  const isLightboxOpen =
    lightboxIndex !== null && lightboxIndex >= 0 && lightboxIndex < media.length;

  const goLightboxPrev = () => {
    setLightboxIndex((prev) => {
      if (prev === null || media.length === 0) return prev;
      return prev === 0 ? media.length - 1 : prev - 1;
    });
  };

  const goLightboxNext = () => {
    setLightboxIndex((prev) => {
      if (prev === null || media.length === 0) return prev;
      return prev === media.length - 1 ? 0 : prev + 1;
    });
  };

  useEffect(() => {
    if (!isLightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxIndex(null);
      else if (e.key === "ArrowLeft" && media.length > 1) goLightboxPrev();
      else if (e.key === "ArrowRight" && media.length > 1) goLightboxNext();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!media || media.length === 0 || layout === "none") return null;

  const renderTileContent = (item: BlogMediaItem, idx: number, extraCount = 0) => {
    const embedUrl = item.type === "video" ? getEmbedVideoUrl(item.url) : null;

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => setLightboxIndex(idx)}
        className={`relative w-full h-full overflow-hidden bg-slate-900 group cursor-pointer focus:outline-none ${
          media.length === 3 && idx === 0
            ? "row-span-2"
            : media.length >= 5 && idx < 2
              ? "col-span-3 h-[170px] sm:h-[230px]"
              : media.length >= 5
                ? "col-span-2 h-[125px] sm:h-[175px]"
                : ""
        }`}
        aria-label={item.caption || `Open media ${idx + 1} of ${media.length}`}
      >
        {item.type === "video" ? (
          <>
            {embedUrl ? (
              <div className="w-full h-full bg-gradient-to-br from-slate-800 to-slate-950 flex flex-col items-center justify-center text-white/90 gap-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                  Video
                </span>
              </div>
            ) : (
              <video
                src={item.url}
                muted
                playsInline
                preload="metadata"
                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
              />
            )}
            <div className="absolute inset-0 bg-black/25 group-hover:bg-black/35 transition flex items-center justify-center">
              <div className="w-11 h-11 rounded-full bg-black/65 border border-white/25 text-white flex items-center justify-center shadow-lg">
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </div>
            </div>
          </>
        ) : (
          <LoadingImage
            src={item.url}
            alt={item.caption || `Media ${idx + 1}`}
            wrapperClassName="w-full h-full"
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
          />
        )}

        {extraCount > 0 && (
          <div className="absolute inset-0 bg-slate-950/65 flex items-center justify-center">
            <span className="text-2xl sm:text-3xl font-bold text-white font-heading">
              +{extraCount}
            </span>
          </div>
        )}
      </button>
    );
  };

  const renderLightbox = () => {
    if (!isLightboxOpen || lightboxIndex === null) return null;
    const current = media[lightboxIndex];
    const embedUrl = current.type === "video" ? getEmbedVideoUrl(current.url) : null;

    return (
      <div
        className="fixed inset-0 z-[10000] bg-black/90 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 select-none"
        onClick={() => setLightboxIndex(null)}
        onTouchStart={(e) => {
          touchStartXRef.current = e.changedTouches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (touchStartXRef.current === null || media.length <= 1) return;
          const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
          const delta = endX - touchStartXRef.current;
          touchStartXRef.current = null;
          if (Math.abs(delta) > 45) {
            if (delta < 0) goLightboxNext();
            else goLightboxPrev();
          }
        }}
      >
        {/* Top bar */}
        <div className="absolute top-4 left-4 right-4 flex items-center justify-between pointer-events-none z-10">
          {media.length > 1 ? (
            <span className="px-3 py-1 rounded-full bg-white/10 text-white text-xs font-semibold backdrop-blur-xs">
              {lightboxIndex + 1} / {media.length}
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxIndex(null);
            }}
            className="pointer-events-auto p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
            aria-label="Close viewer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Prev / Next arrows */}
        {media.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goLightboxPrev();
              }}
              className="absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition cursor-pointer"
              aria-label="Previous media"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                goLightboxNext();
              }}
              className="absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition cursor-pointer"
              aria-label="Next media"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </>
        )}

        <div
          className="max-w-5xl w-full max-h-[85vh] flex flex-col items-center justify-center"
          onClick={(e) => e.stopPropagation()}
        >
          {current.type === "video" ? (
            embedUrl ? (
              <div className="w-full max-w-4xl aspect-video rounded-xl overflow-hidden bg-black">
                <iframe
                  src={embedUrl}
                  title={current.caption || `Video ${lightboxIndex + 1}`}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <video
                key={current.id}
                src={current.url}
                controls
                autoPlay
                playsInline
                className="max-w-full max-h-[76vh] rounded-lg bg-black"
              />
            )
          ) : (
            <img
              src={current.url}
              alt={current.caption || "Full size preview"}
              className="max-w-full max-h-[76vh] object-contain rounded-lg"
            />
          )}

          {current.caption && (
            <p className="mt-3 text-sm text-slate-200 text-center max-w-2xl">
              {current.caption}
            </p>
          )}

          {media.length > 1 && (
            <div className="mt-3 flex items-center gap-1.5">
              {media.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setLightboxIndex(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === lightboxIndex
                      ? "w-5 bg-[#04a4ec]"
                      : "w-1.5 bg-white/35 hover:bg-white/60"
                  }`}
                  aria-label={`View item ${idx + 1}`}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  // 1. Multi-media Facebook-style collage (2+ images/videos)
  if (media.length > 1 || layout === "slideshow") {
    if (media.length === 1) {
      // Single item inside slideshow mode falls through cleanly below
    } else {
      const visibleItems = media.slice(0, 5);
      const overflowCount = Math.max(0, media.length - 5);

      const gridClass =
        media.length === 2
          ? "grid-cols-2 h-[240px] sm:h-[340px]"
          : media.length === 3
            ? "grid-cols-2 grid-rows-2 h-[300px] sm:h-[380px]"
            : media.length === 4
              ? "grid-cols-2 grid-rows-2 h-[300px] sm:h-[400px]"
              : "grid-cols-6";

      return (
        <>
          <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/80 bg-slate-950">
            <div className={`grid gap-1 ${gridClass}`}>
              {visibleItems.map((item, idx) =>
                renderTileContent(
                  item,
                  idx,
                  idx === 4 && overflowCount > 0 ? overflowCount : 0,
                ),
              )}
            </div>
          </div>
          {renderLightbox()}
        </>
      );
    }
  }

  // 2. Single Video Layout
  const single = media[0];
  if (layout === "video" || single.type === "video") {
    const embedUrl = getEmbedVideoUrl(single.url);
    return (
      <>
        <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/80 bg-slate-950">
          {embedUrl ? (
            <div className="aspect-video w-full">
              <iframe
                src={embedUrl}
                title={single.caption || "Embedded video"}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <video
              src={single.url}
              controls
              playsInline
              preload="metadata"
              className="w-full max-h-[460px] object-contain bg-black"
            />
          )}
          {single.caption && (
            <div className="px-4 py-2.5 bg-slate-50 dark:bg-[#0d1f2e] border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 font-body">
              {single.caption}
            </div>
          )}
        </div>
        {renderLightbox()}
      </>
    );
  }

  // 3. Single Image Layout
  const isFullPoster = single.displaySize === "full";
  return (
    <>
      <div
        className={`mt-3 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700/80 relative group ${
          isFullPoster
            ? "bg-slate-900"
            : "bg-slate-100 dark:bg-slate-950"
        }`}
      >
        <LoadingImage
          src={single.url}
          alt={single.caption || "Post attachment"}
          wrapperClassName={
            isFullPoster
              ? "w-full flex items-center justify-center max-h-[36rem]"
              : "w-full aspect-[1200/630] max-h-[480px]"
          }
          className={
            isFullPoster
              ? "w-full max-h-[36rem] object-contain cursor-pointer"
              : "w-full h-full object-cover cursor-pointer"
          }
          onClick={() => setLightboxIndex(0)}
        />
        <button
          type="button"
          onClick={() => setLightboxIndex(0)}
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
      {renderLightbox()}
    </>
  );
};

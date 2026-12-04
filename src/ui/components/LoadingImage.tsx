import React, { useState, useEffect, useRef } from "react";
import { ImageOff } from "lucide-react";

export const LoadingSpinner: React.FC<{ size?: "sm" | "md" | "lg"; className?: string }> = ({
  size = "md",
  className = "",
}) => {
  const sizeClass =
    size === "sm"
      ? "w-6 h-6 border-2"
      : size === "lg"
      ? "w-12 h-12 border-4"
      : "w-9 h-9 border-[3px]";

  return (
    <div
      className={`${sizeClass} border-indigo-600/20 border-t-indigo-600 dark:border-indigo-400/20 dark:border-t-indigo-400 rounded-full animate-spin ${className}`}
      role="status"
      aria-label="Loading"
    />
  );
};

interface LoadingImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  wrapperClassName?: string;
  spinnerSize?: "sm" | "md" | "lg";
}

/**
 * Reusable image component that displays Backpack's standard loading spinner
 * while the image loads from local storage, cache, or remote URLs.
 */
export const LoadingImage: React.FC<LoadingImageProps> = ({
  src,
  alt = "",
  className = "",
  wrapperClassName = "",
  spinnerSize = "md",
  onLoad,
  onError,
  ...rest
}) => {
  const imgRef = useRef<HTMLImageElement>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);

  useEffect(() => {
    setHasError(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setIsLoading(false);
    } else {
      setIsLoading(true);
    }
  }, [src]);

  return (
    <div className={`relative overflow-hidden ${wrapperClassName}`}>
      {isLoading && !hasError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-100/80 dark:bg-slate-900/80 z-10">
          <LoadingSpinner size={spinnerSize} />
        </div>
      )}

      {hasError ? (
        <div className="w-full h-full min-h-[140px] flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-900 text-slate-400 p-4 text-xs">
          <ImageOff className="w-6 h-6 mb-1.5 opacity-60" />
          <span>Unable to load image</span>
        </div>
      ) : (
        <img
          ref={imgRef}
          src={src}
          alt={alt}
          onLoad={(e) => {
            setIsLoading(false);
            onLoad?.(e);
          }}
          onError={(e) => {
            setIsLoading(false);
            setHasError(true);
            onError?.(e);
          }}
          className={`transition-opacity duration-200 ${
            isLoading ? "opacity-0" : "opacity-100"
          } ${className}`}
          {...rest}
        />
      )}
    </div>
  );
};

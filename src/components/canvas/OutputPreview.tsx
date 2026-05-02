"use client";

import Image from "next/image";

interface OutputPreviewProps {
  /** Image URL (Crop output, RI image_field upload). */
  imageUrl?: string | null;
  /** Plain-text excerpt (Gemini response, etc.). */
  text?: string | null;
  /** Empty-state placeholder copy. */
  placeholder?: string;
  className?: string;
}

/**
 * "No output yet" / image thumbnail / text excerpt block. Used by every
 * node's output area + Response node's final result panel.
 */
export function OutputPreview({
  imageUrl,
  text,
  placeholder = "No output yet",
  className,
}: OutputPreviewProps) {
  if (imageUrl) {
    return (
      <div
        className={`relative h-28 w-full overflow-hidden rounded-md bg-neutral-100 ${className ?? ""}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt="Output preview"
          className="h-full w-full object-cover"
          loading="lazy"
        />
      </div>
    );
  }

  if (text) {
    return (
      <div
        className={`max-h-32 overflow-y-auto rounded-md bg-neutral-50 px-2.5 py-2 text-[11.5px] leading-relaxed text-neutral-700 ${className ?? ""}`}
      >
        {text}
      </div>
    );
  }

  return (
    <div
      className={`flex h-16 w-full items-center justify-center rounded-md bg-neutral-50 text-[11px] italic text-neutral-400 ${className ?? ""}`}
    >
      {placeholder}
    </div>
  );
}

// Re-export Image so a single import surfaces the choice (if we want next/image
// for image_field thumbnails specifically — currently we use plain <img> for
// arbitrary remote URLs that may not match remotePatterns).
export { Image };

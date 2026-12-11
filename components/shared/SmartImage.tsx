"use client";

import Image from "next/image";
import { useState, type CSSProperties, type SyntheticEvent } from "react";

type SmartImageProps = {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  fill?: boolean;
  width?: number;
  height?: number;
  preload?: boolean;
  loading?: "lazy" | "eager";
  unoptimized?: boolean;
  draggable?: boolean;
  style?: CSSProperties;
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
};

/**
 * `next/image` for the images that still deserve optimization (hero backdrops,
 * logos, faces), with a plain `<img>` as a safety net.
 *
 * If the `/_next/image` request fails (Cloudflare Images quota exhausted,
 * upstream error, ...) the browser gets the same TMDB URL as a normal image
 * instead of a broken picture.
 */
export default function SmartImage({
  src,
  alt,
  className,
  sizes,
  fill = false,
  width,
  height,
  preload,
  loading,
  unoptimized,
  draggable,
  style,
  onLoad,
}: SmartImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    // `fill` is a `next/image` layout: replicate its inline positioning so the
    // fallback sits exactly where the optimized image would have been.
    const fillStyle: CSSProperties = fill
      ? {
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          color: "transparent",
        }
      : {};

    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        className={className}
        style={{ ...fillStyle, ...style }}
        width={fill ? undefined : width}
        height={fill ? undefined : height}
        loading={loading ?? (preload ? "eager" : "lazy")}
        decoding="async"
        draggable={draggable}
        onLoad={onLoad}
      />
    );
  }

  const common = {
    src,
    alt,
    className,
    sizes,
    preload,
    loading,
    unoptimized,
    draggable,
    style,
    onLoad,
    onError: () => setFailed(true),
  };

  if (fill) {
    return <Image {...common} alt={alt} fill />;
  }

  return <Image {...common} alt={alt} width={width ?? 1} height={height ?? 1} />;
}

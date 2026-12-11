"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import type { TMDBImageAsset } from "@/utils/tmdb";
import { cn } from "@/lib/utils";

type GalleryAsset = TMDBImageAsset & { file_path: string };

type MediaGalleryProps = {
  title: string;
  backdrops: TMDBImageAsset[];
  posters: TMDBImageAsset[];
};

function tmdbImage(path: string, size: string) {
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

type GalleryItem = {
  path: string;
  // Size used for the thumbnail; the lightbox starts from this cached image
  // and only then upgrades to the large version.
  thumbSize: string;
  fullSize: string;
  poster: boolean;
  aspect: number;
};

type Rect = { left: number; top: number; width: number; height: number };

type LightboxState = {
  index: number;
  // Where the tile was on screen when it was clicked, so the lightbox can
  // grow out of it (and shrink back into it on close).
  origin: Rect;
  // Final on-screen box for the image, centered in the viewport.
  target: Rect;
  // The thumbnail URL the browser already has, shown instantly.
  previewSrc: string;
};

type Phase = "enter" | "open" | "exit";

type SlideSource = {
  previewSrc: string;
  fullSrc: string;
};

type SlideState = {
  // 1 slides left (next), -1 slides right (previous).
  direction: 1 | -1;
  // The image that is currently on screen and should slide out.
  from: SlideSource;
};

function rectOf(element: Element): Rect {
  const { left, top, width, height } = element.getBoundingClientRect();
  return { left, top, width, height };
}

function targetRect(aspect: number): Rect {
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const maxWidth = Math.min(viewportWidth * 0.88, 1600);
  const maxHeight = viewportHeight * 0.78;

  let width = maxWidth;
  let height = width / aspect;
  if (height > maxHeight) {
    height = maxHeight;
    width = height * aspect;
  }

  return {
    left: (viewportWidth - width) / 2,
    top: (viewportHeight - height) / 2,
    width,
    height,
  };
}

// Maps the target box back onto the tile it was opened from (FLIP).
function flipTransform(from: Rect, to: Rect) {
  if (!to.width || !to.height) return "none";
  const scaleX = from.width / to.width;
  const scaleY = from.height / to.height;
  return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${scaleX}, ${scaleY})`;
}

const STAGE_TRANSITION =
  "transform 380ms cubic-bezier(0.22, 1, 0.36, 1), left 320ms cubic-bezier(0.22, 1, 0.36, 1), top 320ms cubic-bezier(0.22, 1, 0.36, 1), width 320ms cubic-bezier(0.22, 1, 0.36, 1), height 320ms cubic-bezier(0.22, 1, 0.36, 1)";

const SLIDE_TRANSITION = "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)";

function GalleryTile({
  item,
  title,
  index,
  onOpen,
  register,
}: {
  item: GalleryItem;
  title: string;
  index: number;
  onOpen: (
    index: number,
    info: { origin: Rect; previewSrc: string | null },
  ) => void;
  register: (element: HTMLButtonElement | null) => void;
}) {
  // Skeleton shimmer until the thumbnail arrives, then a soft fade-in.
  const [loaded, setLoaded] = useState(false);

  return (
    <button
      type="button"
      ref={register}
      onClick={(event) => {
        const image = event.currentTarget.querySelector("img");
        onOpen(index, {
          origin: rectOf(event.currentTarget),
          // The exact URL the browser already fetched for this tile.
          previewSrc: image?.currentSrc || image?.src || null,
        });
      }}
      aria-label={`View ${title} ${item.poster ? "poster" : "still"} ${index + 1}`}
      className={`group relative h-48 flex-shrink-0 overflow-hidden rounded-lg bg-zinc-900 ring-1 ring-zinc-800 transition hover:ring-zinc-500 md:h-64 ${
        item.poster ? "aspect-[2/3]" : "aspect-video"
      }`}
    >
      {!loaded ? (
        <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-zinc-800 via-zinc-900 to-zinc-800" />
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={tmdbImage(item.path, item.thumbSize)}
        alt={`${title} ${item.poster ? "poster" : "still"}`}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        className={cn(
          "absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-105",
          loaded ? "opacity-100" : "opacity-0",
        )}
      />
      <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/30 transition">
        <div
          className={cn(
            "flex h-10 w-10 items-center justify-center rounded-full border-2 border-white/70 bg-black/40 opacity-0 transition group-hover:opacity-100",
            !loaded && "hidden",
          )}
        >
          <Maximize2 className="h-4 w-4 text-white" />
        </div>
      </div>
      <span
        className={cn(
          "absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/80 opacity-0 transition group-hover:opacity-100",
          !loaded && "hidden",
        )}
      >
        {item.poster ? "Poster" : "Still"}
      </span>
    </button>
  );
}

export default function MediaGallery({
  title,
  backdrops,
  posters,
}: MediaGalleryProps) {
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);
  const [phase, setPhase] = useState<Phase>("enter");
  const [fullLoaded, setFullLoaded] = useState(false);
  const [slide, setSlide] = useState<SlideState | null>(null);
  const [slidePhase, setSlidePhase] = useState<"start" | "end">("end");
  const rowRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const incomingRef = useRef<HTMLDivElement>(null);
  const tileRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Register the tile-sized start position, then flip to the centered box so
  // the browser animates between the two instead of painting it already open.
  useLayoutEffect(() => {
    if (!lightbox || phase !== "enter") return;
    const stage = stageRef.current;
    if (!stage) return;

    void stage.offsetWidth;
    setPhase("open");
  }, [lightbox, phase]);

  // Same trick for the carousel: paint the incoming image off to the side, then
  // move both slides so they animate across the stage.
  useLayoutEffect(() => {
    if (!slide || slidePhase !== "start") return;
    const incoming = incomingRef.current;
    if (!incoming) return;

    void incoming.offsetWidth;
    setSlidePhase("end");
  }, [slide, slidePhase]);

  // Drop the outgoing slide once it has finished leaving the stage.
  useEffect(() => {
    if (!slide) return;
    const timer = window.setTimeout(() => setSlide(null), 460);
    return () => window.clearTimeout(timer);
  }, [slide]);

  // Unmount once the shrink-back animation has finished.
  useEffect(() => {
    if (phase !== "exit") return;
    const timer = window.setTimeout(() => setLightbox(null), 420);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (!lightbox) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPhase("exit");
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [lightbox]);

  // Narrow to usable assets *before* building the shared index space, so the
  // lightbox offset stays exact even if TMDB ever returns a null file_path.
  const stills = backdrops.filter(
    (asset): asset is GalleryAsset => !!asset.file_path,
  );
  const artwork = posters.filter(
    (asset): asset is GalleryAsset => !!asset.file_path,
  );

  if (!stills.length && !artwork.length) return null;

  // One merged horizontal row: 16:9 stills first, then posters at the same
  // height. The lightbox walks this exact order.
  const items: GalleryItem[] = [
    ...stills.map((asset) => ({
      path: asset.file_path,
      thumbSize: "w780",
      fullSize: "w1280",
      poster: false,
      aspect: asset.width && asset.height ? asset.width / asset.height : 16 / 9,
    })),
    ...artwork.map((asset) => ({
      path: asset.file_path,
      thumbSize: "w342",
      fullSize: "original",
      poster: true,
      aspect: asset.width && asset.height ? asset.width / asset.height : 2 / 3,
    })),
  ];

  const current = lightbox ? items[lightbox.index] : null;
  const fullSrc = current ? tmdbImage(current.path, current.fullSize) : null;

  const scrollRow = (direction: "left" | "right") => {
    rowRef.current?.scrollBy({
      left: direction === "left" ? -600 : 600,
      behavior: "smooth",
    });
  };

  const openLightbox = (
    index: number,
    info: { origin: Rect; previewSrc: string | null },
  ) => {
    const item = items[index];
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    setFullLoaded(false);
    setPhase(reducedMotion ? "open" : "enter");
    setLightbox({
      index,
      origin: info.origin,
      target: targetRect(item.aspect),
      previewSrc:
        info.previewSrc ?? tmdbImage(item.path, item.thumbSize),
    });
  };

  const closeLightbox = () => {
    setPhase("exit");
  };

  const goTo = (next: number, direction?: 1 | -1) => {
    if (!lightbox || next < 0 || next >= items.length || next === lightbox.index)
      return;

    const item = items[next];
    const currentItem = items[lightbox.index];
    const tileImage = tileRefs.current[next]?.querySelector("img");

    setFullLoaded(false);
    setSlide({
      direction: direction ?? (next > lightbox.index ? 1 : -1),
      from: {
        previewSrc: lightbox.previewSrc,
        fullSrc: tmdbImage(currentItem.path, currentItem.fullSize),
      },
    });
    setSlidePhase("start");
    setLightbox({
      ...lightbox,
      index: next,
      target: targetRect(item.aspect),
      previewSrc:
        tileImage?.currentSrc ||
        tileImage?.src ||
        tmdbImage(item.path, item.thumbSize),
    });
  };

  const hidden = phase !== "open";

  return (
    <>
      <section className="mb-10 border-t border-zinc-800 pt-8">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-bold text-white">Gallery</h2>
            <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-sm font-semibold text-zinc-400">
              {items.length}
            </span>
          </div>
          {items.length > 3 ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => scrollRow("left")}
                aria-label="Scroll gallery left"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-white transition"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => scrollRow("right")}
                aria-label="Scroll gallery right"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-white transition"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : null}
        </div>

        <div
          ref={rowRef}
          className="flex gap-3 overflow-x-auto pb-2 hide-scrollbar"
        >
          {items.map((item, i) => (
            <GalleryTile
              key={`${item.path}-${i}`}
              item={item}
              title={title}
              index={i}
              onOpen={openLightbox}
              register={(element) => {
                tileRefs.current[i] = element;
              }}
            />
          ))}
        </div>
      </section>

      {lightbox && current && fullSrc ? (
        <div className="fixed inset-0 z-50">
          {/* Backdrop fades independently of the image so the zoom stays crisp. */}
          <div
            onClick={closeLightbox}
            className={cn(
              "absolute inset-0 bg-black/90 backdrop-blur-sm transition-opacity duration-300",
              hidden ? "opacity-0" : "opacity-100",
            )}
          />

          {/* Starts exactly on top of the clicked tile and grows into place. */}
          <div
            ref={stageRef}
            style={{
              left: lightbox.target.left,
              top: lightbox.target.top,
              width: lightbox.target.width,
              height: lightbox.target.height,
              transform:
                phase === "open"
                  ? "none"
                  : flipTransform(lightbox.origin, lightbox.target),
              transformOrigin: "top left",
              transition: STAGE_TRANSITION,
            }}
            className="fixed overflow-hidden rounded-xl bg-zinc-900 shadow-2xl ring-1 ring-zinc-700"
          >
            {/* Outgoing image slides out of the stage. */}
            {slide ? (
              <div
                key={`out-${slide.from.fullSrc}`}
                className="absolute inset-0"
                style={{
                  transform:
                    slidePhase === "start"
                      ? "translateX(0)"
                      : `translateX(${-slide.direction * 100}%)`,
                  transition: SLIDE_TRANSITION,
                  willChange: "transform",
                }}
              >
                <Image
                  src={slide.from.previewSrc}
                  alt=""
                  fill
                  unoptimized
                  sizes="100vw"
                  draggable={false}
                  className="object-cover"
                />
                <Image
                  src={slide.from.fullSrc}
                  alt=""
                  fill
                  unoptimized
                  sizes="100vw"
                  draggable={false}
                  className="object-cover"
                />
              </div>
            ) : null}

            {/* Current image: enters from the opposite side while navigating. */}
            <div
              key={`in-${lightbox.index}`}
              ref={incomingRef}
              className="absolute inset-0"
              style={{
                transform:
                  slide && slidePhase === "start"
                    ? `translateX(${slide.direction * 100}%)`
                    : "translateX(0)",
                transition: SLIDE_TRANSITION,
                willChange: "transform",
              }}
            >
              {/* Already in the browser cache, so this paints on the first frame. */}
              <Image
                src={lightbox.previewSrc}
                alt=""
                fill
                unoptimized
                sizes="100vw"
                draggable={false}
                className="object-cover"
              />
              {/* High-res version fades in over the cached thumbnail. */}
              <Image
                key={fullSrc}
                src={fullSrc}
                alt={`${title} ${current.poster ? "poster" : "still"} ${lightbox.index + 1}`}
                fill
                unoptimized
                sizes="100vw"
                draggable={false}
                onLoad={() => setFullLoaded(true)}
                className={cn(
                  "object-cover transition-opacity duration-500",
                  fullLoaded ? "opacity-100" : "opacity-0",
                )}
              />
            </div>
          </div>

          <div
            className={cn(
              "pointer-events-none fixed inset-0 transition-opacity duration-300",
              hidden ? "opacity-0" : "opacity-100",
            )}
          >
            <button
              onClick={closeLightbox}
              aria-label="Close image"
              className="pointer-events-auto absolute right-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full bg-red-600 text-white ring-1 ring-white/20 backdrop-blur-sm transition hover:bg-red-500"
            >
              <X className="h-5 w-5" />
            </button>

            {lightbox.index > 0 ? (
              <button
                onClick={() => goTo(lightbox.index - 1)}
                aria-label="Previous image"
                className="pointer-events-auto absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/20 transition hover:bg-black/80 backdrop-blur-sm md:left-6"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            ) : null}
            {lightbox.index < items.length - 1 ? (
              <button
                onClick={() => goTo(lightbox.index + 1)}
                aria-label="Next image"
                className="pointer-events-auto absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white ring-1 ring-white/20 transition hover:bg-black/80 backdrop-blur-sm md:right-6"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            ) : null}

            <div className="pointer-events-auto absolute inset-x-0 bottom-6 flex flex-col items-center gap-2">
              <div className="flex items-center gap-2">
                {items.map((_, i) => (
                  <button
                    key={i}
                    onClick={() => goTo(i)}
                    aria-label={`Go to image ${i + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      i === lightbox.index
                        ? "w-6 bg-red-500"
                        : "w-1.5 bg-zinc-600 hover:bg-zinc-400"
                    }`}
                  />
                ))}
              </div>
              <span className="text-xs text-zinc-400">
                {lightbox.index + 1} / {items.length}
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

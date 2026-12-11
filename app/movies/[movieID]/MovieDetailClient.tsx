"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import SmartImage from "@/components/shared/SmartImage";
import {
  ChevronLeft,
  ChevronRight,
  StarIcon,
  TrendingUp,
  DollarSign,
  Landmark,
  Calendar,
  Clock,
  ClapperboardIcon,
} from "lucide-react";
import type {
  MovieDetails,
  TMDBMovieCard,
  TMDBKeyword,
} from "@/utils/getMovies";
import { getMovieEmbedUrl } from "@/utils/embed";
import MediaPlayer from "@/components/shared/MediaPlayer";
import MediaGallery from "@/components/shared/MediaGallery";
import AboutSection from "@/components/shared/AboutSection";
import {
  KeywordsSection,
  ProductionSection,
  ReviewsSection,
  WhereToWatchSection,
} from "@/components/shared/DetailSections";

interface MovieDetailClientProps {
  movie: MovieDetails;
  movieId: string;
  certification: string | null;
  relatedTitles: TMDBMovieCard[];
}

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

function tmdbImage(path: string | null | undefined, size = "original") {
  if (!path) return null;
  return `https://image.tmdb.org/t/p/${size}${path}`;
}

function formatRuntime(runtime: number | null | undefined) {
  if (!runtime || runtime <= 0) return "N/A";
  const hours = Math.floor(runtime / 60);
  const minutes = runtime % 60;
  if (!hours) return `${minutes}m`;
  if (!minutes) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "TBA";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "TBA";
  return dateFormatter.format(date);
}

function formatCurrency(value: number | null | undefined) {
  if (!value || value <= 0) return null;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

function formatNumber(value: number | null | undefined) {
  if (!value) return "N/A";
  if (value >= 10000) {
    return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  }
  return value.toFixed(1);
}

/**
 * Keeps the whole person (name + photo) instead of just the name, so the About
 * block can show director/writer portraits in the same style as the cast.
 */
function getCrew(movie: MovieDetails) {
  const crew = movie.credits?.crew ?? [];
  const pick = (jobs: string[]) => {
    const seen = new Set<number>();

    return crew
      .filter((member) => jobs.includes(member.job))
      .filter((member) => {
        if (seen.has(member.id)) return false;
        seen.add(member.id);
        return true;
      })
      .slice(0, 4)
      .map((member) => ({
        id: member.id,
        name: member.name,
        profile_path: member.profile_path,
      }));
  };

  return {
    directors: pick(["Director"]),
    writers: pick(["Screenplay", "Writer", "Story"]),
  };
}

function getEmbedUrl(id: string) {
  return getMovieEmbedUrl(id);
}

function getUsProviders(
  data: Record<string, import("@/utils/getMovies").TMDBWatchProviderResult> | undefined,
) {
  return data?.US ?? null;
}

export default function MovieDetailClient({
  movie,
  movieId,
  certification,
  relatedTitles,
}: MovieDetailClientProps) {
  const [showPlayer, setShowPlayer] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const relatedRowRef = useRef<HTMLDivElement>(null);

  const scrollRow = (ref: React.RefObject<HTMLDivElement | null>, direction: "left" | "right") => {
    if (!ref.current) return;
    const amount = 600;
    ref.current.scrollBy({
      left: direction === "left" ? -amount : amount,
      behavior: "smooth",
    });
  };

  const heroBackdrop = tmdbImage(movie.backdrop_path, "w1280");
  const logo = movie.images?.logos?.find(
    (l) => l.iso_639_1 === "en",
  ) ?? movie.images?.logos?.[0];
  const trailer = (() => {
    const videos = movie.videos?.results ?? [];
    return (
      videos.find(
        (v) => v.site === "YouTube" && v.type === "Trailer" && v.official,
      ) ??
      videos.find((v) => v.site === "YouTube" && v.type === "Trailer") ??
      videos.find((v) => v.site === "YouTube")
    );
  })();
  const crew = getCrew(movie);
  const matchScore = movie.vote_average
    ? Math.round(movie.vote_average * 10)
    : null;
  const cast = [...(movie.credits?.cast ?? [])]
    .sort((left, right) => left.order - right.order)
    .slice(0, 10);

  const backdrops = (movie.images?.backdrops ?? []).slice(0, 12);
  const posters = (movie.images?.posters ?? []).slice(0, 8);
  const reviews = (movie.reviews?.results ?? []).slice(0, 10);
  const usProviders = getUsProviders(movie["watch/providers"]?.results);
  const budgetFormatted = formatCurrency(movie.budget);
  const revenueFormatted = formatCurrency(movie.revenue);
  const keywords = (movie.keywords?.keywords ?? movie.keywords?.results ?? []) as TMDBKeyword[];

  const hasReviews = reviews.length > 0;
  const hasProviders = usProviders && (usProviders.flatrate?.length || usProviders.rent?.length || usProviders.buy?.length);
  const hasKeywords = keywords.length > 0;
  const hasProduction = movie.production_companies.length > 0 || movie.production_countries.length > 0 || movie.spoken_languages.length > 0;

  return (
    <div className="min-h-screen bg-black text-white pt-16">
      <section className="relative h-[80vh] min-h-[500px] w-full overflow-hidden">
        {heroBackdrop ? (
          <SmartImage
            src={heroBackdrop}
            alt={movie.title}
            fill
            preload
            className="object-cover object-top"
            sizes="100vw"
          />
        ) : null}

        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/50 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/30 to-transparent" />

        <div className="absolute bottom-0 left-0 right-0 px-6 pb-16 md:px-12 lg:px-16">
          <div className="mx-auto max-w-7xl">
            {logo?.file_path ? (
              <div className="relative mb-2 h-20 w-full max-w-[400px]">
                <SmartImage
                  src={tmdbImage(logo.file_path, "w500") ?? ""}
                  alt=""
                  fill
                  className="object-contain object-left"
                  sizes="400px"
                />
              </div>
            ) : null}

            {/* The artwork logo is decorative; the real title always stays as
                text so it is selectable, searchable and announced once. */}
            <h1
              className={
                logo?.file_path
                  ? "mb-3 text-xl font-semibold tracking-tight text-white/85 md:text-2xl"
                  : "mb-3 text-4xl font-black tracking-tight md:text-5xl lg:text-7xl"
              }
            >
              {movie.title}
            </h1>

            {movie.tagline ? (
              <p className="mb-2 max-w-xl text-sm italic text-white/50">
                {movie.tagline}
              </p>
            ) : null}

            <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
              {matchScore !== null ? (
                <span className="font-semibold text-green-400">
                  {matchScore}% Match
                </span>
              ) : null}
              {movie.release_date?.slice(0, 4) ? (
                <span className="text-white/70">
                  {movie.release_date.slice(0, 4)}
                </span>
              ) : null}
              {certification ? (
                <span className="rounded border border-white/30 px-1.5 py-0.5 text-xs font-medium text-white/80">
                  {certification}
                </span>
              ) : null}
              <span className="text-white/70">
                {formatRuntime(movie.runtime)}
              </span>
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              {movie.genres.slice(0, 4).map((genre) => (
                <span
                  key={genre.id}
                  className="rounded bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white/90"
                >
                  {genre.name}
                </span>
              ))}
            </div>

            <p className="mb-6 max-w-xl text-sm leading-relaxed text-white/65 line-clamp-3 md:text-base">
              {movie.overview || "Story details are not available for this title yet."}
            </p>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowPlayer(true)}
                className="inline-flex items-center gap-2 rounded bg-white px-8 py-2.5 text-sm font-bold text-black hover:bg-white/90 transition"
              >
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
                Play
              </button>

              {trailer ? (
                <button
                  onClick={() => setTrailerOpen(true)}
                  className="inline-flex items-center gap-2 rounded bg-white/20 px-8 py-2.5 text-sm font-semibold text-white hover:bg-white/30 transition backdrop-blur-sm"
                >
                  Trailer
                </button>
              ) : null}
            </div>

            {cast.length ? (
              <div className="mt-8 flex flex-wrap gap-1 text-xs text-white/50">
                <span className="font-semibold text-white/70">Cast: </span>
                {cast
                  .slice(0, 6)
                  .map((m) => m.name)
                  .join(", ")}
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <main className="page-container pb-16">
        <MediaPlayer
          isOpen={showPlayer}
          onClose={() => setShowPlayer(false)}
          info={
            <div className="flex w-full items-center justify-between">
              <p className="text-sm font-semibold text-white">{movie.title}</p>
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <span>{formatRuntime(movie.runtime)}</span>
                {movie.release_date ? (
                  <span>{formatDate(movie.release_date)}</span>
                ) : null}
              </div>
            </div>
          }
        >
          <iframe
            src={getEmbedUrl(movieId)}
            className="absolute inset-0 h-full w-full border-none"
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            allowFullScreen
            referrerPolicy="no-referrer"
          />
        </MediaPlayer>

        {cast.length ? (
          <section className="mb-10">
            <h2 className="mb-4 text-xl font-bold text-white">Cast</h2>
            <div className="flex gap-4 overflow-x-auto pb-2 hide-scrollbar">
              {cast.map((member) => {
                const profileUrl = tmdbImage(member.profile_path, "w185");
                return (
                  <div key={member.id} className="flex-shrink-0 w-24 text-center">
                    <div className="mx-auto mb-2 h-20 w-20 overflow-hidden rounded-full bg-zinc-800">
                      {profileUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={profileUrl}
                          alt={member.name}
                          width={80}
                          height={80}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs font-bold text-zinc-500">
                          {member.name
                            .split(" ")
                            .slice(0, 2)
                            .map((n) => n[0])
                            .join("")}
                        </div>
                      )}
                    </div>
                    <p className="truncate text-xs font-medium text-white/80">
                      {member.name}
                    </p>
                    <p className="truncate text-[11px] text-zinc-500">
                      {member.character || ""}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        {movie.overview ? (
          <AboutSection
            title={movie.title}
            overview={movie.overview}
            tagline={movie.tagline}
            imdbId={movie.imdb_id}
            stats={[
              {
                label: "Popularity",
                value: formatNumber(movie.popularity),
                icon: TrendingUp,
                iconClass: "text-red-400",
              },
              ...(budgetFormatted
                ? [
                    {
                      label: "Budget",
                      value: budgetFormatted,
                      icon: DollarSign,
                      iconClass: "text-emerald-400",
                    },
                  ]
                : []),
              ...(revenueFormatted
                ? [
                    {
                      label: "Revenue",
                      value: revenueFormatted,
                      icon: Landmark,
                      iconClass: "text-yellow-400",
                    },
                  ]
                : []),
              {
                label: "Release",
                value: formatDate(movie.release_date),
                icon: Calendar,
                iconClass: "text-sky-400",
              },
              ...(movie.runtime
                ? [
                    {
                      label: "Runtime",
                      value: formatRuntime(movie.runtime),
                      icon: Clock,
                      iconClass: "text-amber-400",
                    },
                  ]
                : []),
              ...(movie.genres.length
                ? [
                    {
                      label: "Genres",
                      value: movie.genres.map((genre) => genre.name).join(" · "),
                      icon: ClapperboardIcon,
                      iconClass: "text-violet-400",
                    },
                  ]
                : []),
            ]}
            crewGroups={[
              { label: "Director", people: crew.directors },
              { label: "Writer", people: crew.writers },
            ]}
          />
        ) : null}

        <MediaGallery
          title={movie.title}
          backdrops={backdrops}
          posters={posters}
        />

        {relatedTitles.length ? (
          <section className="mb-10 border-t border-zinc-800 pt-8">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">More Like This</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => scrollRow(relatedRowRef, "left")}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-white transition"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={() => scrollRow(relatedRowRef, "right")}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-white transition"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div
              ref={relatedRowRef}
              className="flex gap-3 overflow-x-auto pb-2 hide-scrollbar"
            >
              {relatedTitles.map((item) => {
                const poster = tmdbImage(item.poster_path, "w342");
                return (
                  <Link
                    key={item.id}
                    href={`/movies/${item.id}`}
                    className="group flex-shrink-0 w-[150px]"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-sm bg-zinc-800">
                      {poster ? (
                        // Related titles use TMDB sizes directly: the row can
                        // be long, and its artwork does not need a transform.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={poster}
                          alt={item.title}
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-110 group-hover:opacity-60"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center px-3 text-center text-xs text-zinc-500">
                          {item.title}
                        </div>
                      )}
                      <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                        <div className="h-12 w-12 rounded-full border-2 border-white/80 flex items-center justify-center">
                          <svg
                            className="ml-0.5 h-5 w-5 text-white"
                            fill="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path d="M8 5v14l11-7z" />
                          </svg>
                        </div>
                      </div>
                      {item.vote_average ? (
                        <div className="absolute top-2 right-2 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold">
                          <StarIcon className="h-3 w-3 fill-red-500 text-red-500" />
                          {item.vote_average.toFixed(1)}
                        </div>
                      ) : null}
                    </div>
                    <p className="mt-2 text-sm font-semibold text-white line-clamp-1 group-hover:text-red-400 transition-colors">
                      {item.title}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {item.release_date?.slice(0, 4) || "TBA"}
                    </p>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}

        {hasReviews ? <ReviewsSection reviews={reviews} /> : null}

        {hasProviders ? (
          <WhereToWatchSection providers={usProviders!} />
        ) : null}

        {hasProduction ? (
          <ProductionSection
            companies={movie.production_companies}
            countries={movie.production_countries}
            languages={movie.spoken_languages}
          />
        ) : null}

        {hasKeywords ? <KeywordsSection keywords={keywords} /> : null}

      </main>

      <MediaPlayer
        isOpen={trailerOpen && !!trailer}
        onClose={() => setTrailerOpen(false)}
      >
        {trailer ? (
          <iframe
            src={`https://www.youtube.com/embed/${trailer.key}?autoplay=1&rel=0`}
            className="absolute inset-0 h-full w-full border-none"
            allow="autoplay; encrypted-media; fullscreen"
            allowFullScreen
          />
        ) : null}
      </MediaPlayer>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import SmartImage from "@/components/shared/SmartImage";
import EpisodeList from "@/components/shared/EpisodeList";
import MediaGallery from "@/components/shared/MediaGallery";
import AboutSection from "@/components/shared/AboutSection";
import type { TVEpisode, TVSeriesDetails, TMDBWatchProviderResult, TMDBKeyword } from "@/utils/tmdb";
import { getTVEpisodeEmbedUrl } from "@/utils/embed";
import MediaPlayer from "@/components/shared/MediaPlayer";
import {
  KeywordsSection,
  ProductionSection,
  ReviewsSection,
  WhereToWatchSection,
} from "@/components/shared/DetailSections";
import {
  ChevronLeft,
  ChevronRight,
  StarIcon,
  TrendingUp,
  Calendar,
  ClockIcon,
  ClapperboardIcon,
  Tv,
} from "lucide-react";

interface TVSeriesDetailClientProps {
  initialEpisodes: TVEpisode[];
  initialSeason: number;
  /** Page of the season grid the URL asked for (?page=N). */
  initialPage?: number;
  seriesData: TVSeriesDetails;
  seriesId: string;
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

function formatDate(value: string | null | undefined) {
  if (!value) return "TBA";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "TBA";
  return dateFormatter.format(date);
}

function formatRuntime(runtime: number | null | undefined) {
  if (!runtime || runtime <= 0) return "Runtime unavailable";
  const hours = Math.floor(runtime / 60);
  const minutes = runtime % 60;
  if (!hours) return `${minutes}m`;
  if (!minutes) return `${hours}h`;
  return `${hours}h ${minutes}m`;
}

function formatNumber(value: number | null | undefined) {
  if (!value) return "N/A";
  if (value >= 10000) {
    return value.toLocaleString("en-US", { maximumFractionDigits: 0 });
  }
  return value.toFixed(1);
}

function getContentRating(series: TVSeriesDetails, region = "US") {
  return (
    series.content_ratings?.results?.find(
      (entry) => entry.iso_3166_1 === region,
    )?.rating ?? null
  );
}

function pickTrailer(series: TVSeriesDetails) {
  const videos = series.videos?.results ?? [];
  return (
    videos.find(
      (video) => video.site === "YouTube" && video.type === "Trailer" && video.official,
    ) ??
    videos.find((video) => video.site === "YouTube" && video.type === "Trailer") ??
    videos.find((video) => video.site === "YouTube")
  );
}

function pickLogo(series: TVSeriesDetails) {
  const logos = series.images?.logos ?? [];
  return (
    logos.find((logo) => logo.iso_639_1 === "en") ??
    logos.find((logo) => logo.iso_639_1 === null) ??
    logos[0]
  );
}

function getRelatedTitles(series: TVSeriesDetails) {
  const items = [
    ...(series.recommendations?.results ?? []),
    ...(series.similar?.results ?? []),
  ];
  const seen = new Set<number>();
  return items.filter((item) => {
    if (!item.poster_path || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

function getEpisodeEmbedUrl(seriesId: string, season: number, episode: number) {
  return getTVEpisodeEmbedUrl(seriesId, season, episode);
}

function getShowYearLabel(series: TVSeriesDetails) {
  const firstYear = series.first_air_date?.slice(0, 4);
  const lastYear = series.last_air_date?.slice(0, 4);
  if (!firstYear) return "Unknown";
  if (series.status === "Ended" && lastYear && firstYear !== lastYear) {
    return `${firstYear} - ${lastYear}`;
  }
  if (series.status !== "Ended" && lastYear) {
    return `${firstYear} - ${lastYear === firstYear ? "Present" : lastYear}`;
  }
  return firstYear;
}

function getUsProviders(
  data: Record<string, TMDBWatchProviderResult> | undefined,
) {
  return data?.US ?? null;
}

export default function TVSeriesDetailClient({
  initialEpisodes,
  initialSeason,
  initialPage = 1,
  seriesData,
  seriesId,
}: TVSeriesDetailClientProps) {
  const [currentEpisode, setCurrentEpisode] = useState({
    episode: initialEpisodes[0]?.episode_number ?? 1,
    season: initialSeason,
  });
  const [currentEpisodeData, setCurrentEpisodeData] = useState<TVEpisode | null>(
    initialEpisodes[0] ?? null,
  );
  // Lifted out of EpisodeList: the page list and the in-player drawer render two
  // independent instances, and a season picked in one must be reflected in both.
  const [selectedSeason, setSelectedSeason] = useState(initialSeason);
  const [showPlayer, setShowPlayer] = useState(false);
  const [trailerOpen, setTrailerOpen] = useState(false);

  // `selectedSeason` only ever changes through handleSeasonChange, so advancing
  // this eagerly keeps onEpisodesLoaded's identity stable without an extra render.
  const selectedSeasonRef = useRef(selectedSeason);

  const relatedRowRef = useRef<HTMLDivElement>(null);

  const scrollRelated = (direction: "left" | "right") => {
    if (!relatedRowRef.current) return;
    const amount = 600;
    relatedRowRef.current.scrollBy({
      left: direction === "left" ? -amount : amount,
      behavior: "smooth",
    });
  };

  const handleEpisodeSelect = useCallback(
    (seasonNum: number, episodeNum: number, episode?: TVEpisode) => {
      selectedSeasonRef.current = seasonNum;
      setSelectedSeason(seasonNum);
      setCurrentEpisode({ season: seasonNum, episode: episodeNum });
      if (episode) setCurrentEpisodeData(episode);
      setShowPlayer(true);
    },
    [],
  );

  const handleSeasonChange = useCallback((season: number) => {
    selectedSeasonRef.current = season;
    setSelectedSeason(season);
    // Point the player at the newly chosen season so the hero Play/Resume button
    // and the drawer both act on it, instead of resuming whatever was last watched.
    setCurrentEpisode({ season, episode: 1 });
    setCurrentEpisodeData(null);
  }, []);

  const handleEpisodesLoaded = useCallback(
    (season: number, episodes: TVEpisode[]) => {
      if (season !== selectedSeasonRef.current) return;
      const first = episodes[0];
      if (!first) return;
      // Only fill the gap left by handleSeasonChange; never overwrite the episode
      // the user is actually on.
      setCurrentEpisodeData((prev) => prev ?? first);
    },
    [],
  );

  const heroBackdrop = tmdbImage(seriesData.backdrop_path, "w1280");
  const logo = pickLogo(seriesData);
  const trailer = pickTrailer(seriesData);
  const relatedTitles = getRelatedTitles(seriesData).slice(0, 12);
  const cast = [...(seriesData.credits?.cast ?? [])]
    .sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
    .slice(0, 10);
  const creators = seriesData.created_by.slice(0, 3);
  const showYears = getShowYearLabel(seriesData);
  const contentRating = getContentRating(seriesData);
  const runtime =
    currentEpisodeData?.runtime ?? seriesData.episode_run_time?.[0] ?? null;
  const matchScore = seriesData.vote_average
    ? Math.round(seriesData.vote_average * 10)
    : null;

  const backdrops = (seriesData.images?.backdrops ?? []).slice(0, 12);
  const posters = (seriesData.images?.posters ?? []).slice(0, 8);
  const reviews = (seriesData.reviews?.results ?? []).slice(0, 10);
  const usProviders = getUsProviders(seriesData["watch/providers"]?.results);
  const keywords = (seriesData.keywords?.results ?? []) as TMDBKeyword[];
  const imdbId = seriesData.external_ids?.imdb_id;

  const hasReviews = reviews.length > 0;
  const hasProviders = usProviders && (usProviders.flatrate?.length || usProviders.rent?.length || usProviders.buy?.length);
  const hasKeywords = keywords.length > 0;
  const hasProduction = seriesData.production_companies.length > 0 || seriesData.networks.length > 0 || seriesData.production_countries.length > 0 || seriesData.spoken_languages.length > 0;

  return (
    <div className="min-h-screen bg-black text-white pt-16">
      <section className="relative h-[80vh] min-h-[500px] w-full overflow-hidden">
        {heroBackdrop ? (
          <SmartImage
            src={heroBackdrop}
            alt={seriesData.name}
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
              {seriesData.name}
            </h1>

            <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
              {matchScore !== null ? (
                <span className="font-semibold text-green-400">
                  {matchScore}% Match
                </span>
              ) : null}
              {showYears ? (
                <span className="text-white/70">{showYears}</span>
              ) : null}
              {contentRating ? (
                <span className="rounded border border-white/30 px-1.5 py-0.5 text-xs font-medium text-white/80">
                  {contentRating}
                </span>
              ) : null}
              <span className="text-white/70">
                {seriesData.number_of_seasons}{" "}
                {seriesData.number_of_seasons === 1 ? "Season" : "Seasons"}
              </span>
              {seriesData.episode_run_time?.[0] ? (
                <span className="text-white/70">
                  {formatRuntime(seriesData.episode_run_time[0])}
                </span>
              ) : null}
            </div>

            <div className="mb-4 flex flex-wrap gap-2">
              {seriesData.genres.slice(0, 4).map((genre) => (
                <span
                  key={genre.id}
                  className="rounded bg-white/15 px-2.5 py-0.5 text-xs font-medium text-white/90"
                >
                  {genre.name}
                </span>
              ))}
            </div>

            <p className="mb-6 max-w-xl text-sm leading-relaxed text-white/65 line-clamp-3 md:text-base">
              {seriesData.overview || "Story details are not available for this series yet."}
            </p>

            <div className="flex items-center gap-3">
              <button
                onClick={() => setShowPlayer(true)}
                className="inline-flex items-center gap-2 rounded bg-white px-8 py-2.5 text-sm font-bold text-black hover:bg-white/90 transition"
              >
                <svg className="h-4 w-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
                {currentEpisodeData?.name ? "Resume" : "Play"}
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
              <p className="text-sm font-semibold text-white">
                {currentEpisodeData?.name
                  ? `S${currentEpisode.season}:E${currentEpisode.episode} Â· ${currentEpisodeData.name}`
                  : `${seriesData.name}`}
              </p>
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                {runtime ? <span>{formatRuntime(runtime)}</span> : null}
                {currentEpisodeData?.air_date ? (
                  <span>{formatDate(currentEpisodeData.air_date)}</span>
                ) : null}
              </div>
            </div>
          }
          showEpisodes
          seriesId={seriesId}
          seasons={seriesData.seasons?.filter((s) => s.season_number > 0) ?? []}
          initialEpisodes={initialEpisodes}
          initialSeason={initialSeason}
          selectedSeason={selectedSeason}
          onSeasonChange={handleSeasonChange}
          onEpisodesLoaded={handleEpisodesLoaded}
          currentEpisode={currentEpisode}
          onSelectEpisode={handleEpisodeSelect}
        >
          <iframe
            src={getEpisodeEmbedUrl(
              seriesId,
              currentEpisode.season,
              currentEpisode.episode,
            )}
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

        <section className="mb-10">
          <EpisodeList
            currentEpisode={currentEpisode}
            initialEpisodes={initialEpisodes}
            initialPage={initialPage}
            initialSeason={initialSeason}
            selectedSeason={selectedSeason}
            onSeasonChange={handleSeasonChange}
            onEpisodesLoaded={handleEpisodesLoaded}
            onEpisodeSelect={handleEpisodeSelect}
            seasons={seriesData.seasons || []}
            seriesId={seriesId}
            variant="grid"
          />
        </section>

        {seriesData.overview ? (
          <AboutSection
            title={seriesData.name}
            overview={seriesData.overview}
            tagline={seriesData.tagline}
            imdbId={imdbId}
            stats={[
              {
                label: "Popularity",
                value: formatNumber(seriesData.popularity),
                icon: TrendingUp,
                iconClass: "text-red-400",
              },
              {
                label: "First aired",
                value: formatDate(seriesData.first_air_date),
                icon: Calendar,
                iconClass: "text-sky-400",
              },
              {
                label: "Status",
                value: seriesData.status || "Unknown",
                icon: ClockIcon,
                iconClass: "text-emerald-400",
              },
              ...(seriesData.number_of_seasons
                ? [
                    {
                      label: "Seasons",
                      value: `${seriesData.number_of_seasons} · ${
                        seriesData.number_of_episodes ?? 0
                      } episodes`,
                      icon: Tv,
                      iconClass: "text-amber-400",
                    },
                  ]
                : []),
              ...(seriesData.genres.length
                ? [
                    {
                      label: "Genres",
                      value: seriesData.genres
                        .map((genre) => genre.name)
                        .join(" · "),
                      icon: ClapperboardIcon,
                      iconClass: "text-violet-400",
                    },
                  ]
                : []),
              ...(seriesData.networks.length
                ? [
                    {
                      label: "Network",
                      value: seriesData.networks
                        .map((network) => network.name)
                        .join(" · "),
                      icon: Tv,
                      iconClass: "text-sky-400",
                    },
                  ]
                : []),
            ]}
            crewGroups={[
              { label: "Created by", people: creators },
              {
                label: "Director",
                people: (seriesData.credits?.crew ?? [])
                  .filter((member) => member.job === "Director")
                  .slice(0, 3)
                  .map((member) => ({
                    id: member.id,
                    name: member.name,
                    profile_path: member.profile_path,
                  })),
              },
              {
                label: "Writer",
                people: (seriesData.credits?.crew ?? [])
                  .filter((member) =>
                    ["Screenplay", "Writer", "Story", "Teleplay"].includes(
                      member.job ?? "",
                    ),
                  )
                  .slice(0, 3)
                  .map((member) => ({
                    id: member.id,
                    name: member.name,
                    profile_path: member.profile_path,
                  })),
              },
            ]}
          />
        ) : null}

        <MediaGallery
          title={seriesData.name}
          backdrops={backdrops}
          posters={posters}
        />

        {relatedTitles.length ? (
          <section className="mb-10 border-t border-zinc-800 pt-8">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xl font-bold text-white">More Like This</h2>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => scrollRelated("left")}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-white transition"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={() => scrollRelated("right")}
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
                    href={`/tv-series/${item.id}`}
                    className="group flex-shrink-0 w-[150px]"
                  >
                    <div className="relative aspect-[2/3] w-full overflow-hidden rounded-sm bg-zinc-800">
                      {poster ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={poster}
                          alt={item.name}
                          loading="lazy"
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover transition duration-300 group-hover:scale-110 group-hover:opacity-60"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center px-3 text-center text-xs text-zinc-500">
                          {item.name}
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
                      {item.name}
                    </p>
                    <p className="text-xs text-zinc-500">
                      {item.first_air_date?.slice(0, 4) || "TBA"}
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
            companies={seriesData.production_companies}
            networks={seriesData.networks}
            countries={seriesData.production_countries}
            languages={seriesData.spoken_languages}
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

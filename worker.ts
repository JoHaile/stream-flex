// Custom Worker entry point. It wraps the fetch handler that
// `opennextjs-cloudflare build` generates so we can add two things Next's
// built-in Cloudflare image handler does not do on its own:
//
//  1. Long-lived `Cache-Control` on optimized images. Workers Cache (enabled in
//     wrangler.jsonc) only stores responses that carry caching headers, and
//     OpenNext leaves TMDB images uncached because their upstream response is
//     not `immutable`. Without this every image view re-runs the resize.
//  2. A graceful fallback. When the Cloudflare Images quota is exhausted
//     (error 9422) the handler throws; we stream the original TMDB file
//     instead of returning a 500 and breaking the artwork.
//
// `.open-next/worker.js` only exists after a build, so this file is excluded
// from the Next.js type check (see tsconfig.json). `@ts-ignore` (not
// `@ts-expect-error`) is correct here: it must not fail once the module exists.
/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-ignore - generated at build time
import openNextWorker from "./.open-next/worker.js";

const IMAGE_PATH = "/_next/image";

// TMDB artwork paths are stable, so the optimized bytes can be cached for a
// month at the edge and in the browser. `stale-while-revalidate` keeps repeat
// views instant while the cache refreshes in the background.
const IMAGE_CACHE_CONTROL =
  "public, max-age=2592000, stale-while-revalidate=604800";

type WorkerContext = {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException?(): void;
};

const handler = openNextWorker as {
  fetch(
    request: Request,
    env: Record<string, unknown>,
    ctx: WorkerContext,
  ): Promise<Response>;
};

function isImageRequest(request: Request) {
  const { pathname } = new URL(request.url);
  return pathname === IMAGE_PATH || pathname === `${IMAGE_PATH}/`;
}

/**
 * Resolves the TMDB source of an `/_next/image` request. Returns null when the
 * source is missing or is not a TMDB image, so the fallback can never be used
 * to proxy arbitrary URLs.
 */
function artworkSource(request: Request): URL | null {
  const src = new URL(request.url).searchParams.get("url");
  if (!src) return null;

  try {
    const url = new URL(src);
    if (url.protocol !== "https:" || url.hostname !== "image.tmdb.org") {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

/**
 * Fetches the original TMDB file for an `/_next/image` request and streams it
 * back. This is the degraded path used when Cloudflare Images cannot resize
 * (quota error 9422, upstream 5xx, ...).
 *
 * The original bytes are returned instead of a 302 redirect: a redirect relies
 * on the client following it, and when the browser does not, the artwork is
 * simply broken. Streaming the file keeps the `<img>` working whatever the
 * client does, and the TMDB path already carries the requested size.
 */
async function originalArtwork(request: Request): Promise<Response | null> {
  const url = artworkSource(request);
  if (!url) return null;

  try {
    const upstream = await fetch(url, {
      headers: { accept: "image/avif,image/webp,image/*,*/*;q=0.8" },
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok || !upstream.body) {
      await upstream.body?.cancel();
      return null;
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "image/jpeg",
        // Keep the degraded artwork at the edge for an hour at most: enough to
        // stop re-fetching TMDB on every page view, short enough that the
        // optimizer takes over again soon after the monthly quota resets.
        "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
        "x-streamflex-fallback": "1",
      },
    });
  } catch {
    return null;
  }
}

const worker = {
  async fetch(
    request: Request,
    env: Record<string, unknown>,
    ctx: WorkerContext,
  ): Promise<Response> {
    if (!isImageRequest(request)) {
      return handler.fetch(request, env, ctx);
    }

    // A transform failure (for example the Images quota error 9422) rejects
    // rather than returning a response, so this is the quota path.
    let response: Response;
    try {
      response = await handler.fetch(request, env, ctx);
    } catch (error) {
      const fallback = await originalArtwork(request);
      if (fallback) return fallback;
      console.warn(
        "[images] transform failed and the original artwork is unavailable",
        request.url,
        error instanceof Error ? error.message : String(error),
      );
      throw error;
    }

    // Upstream trouble (TMDB timeouts) also degrades to the original file;
    // client errors such as a bad `url` or `w` are passed through untouched.
    if (response.status >= 500) {
      const fallback = await originalArtwork(request);
      if (fallback) return fallback;
    }

    // Leave error responses and already-cacheable (immutable) assets alone.
    if (!response.ok || response.headers.has("Cache-Control")) {
      return response;
    }

    const headers = new Headers(response.headers);
    headers.set("Cache-Control", IMAGE_CACHE_CONTROL);

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  },
};

export default worker;

// The generated worker exposes these Durable Object classes; keep them
// exported so the bundler does not drop them.
// @ts-ignore - generated at build time
export {
  DOQueueHandler,
  DOShardedTagCache,
  BucketCachePurge,
} from "./.open-next/worker.js";

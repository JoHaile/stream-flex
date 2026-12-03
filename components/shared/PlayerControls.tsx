"use client";

import { useEffect, useRef, useState } from "react";
import { PauseIcon, PlayIcon, Volume2Icon, VolumeXIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  /**
   * The player frame element. The provider iframe lives inside it, so the
   * control bar can reach its contentWindow and post playback commands.
   */
  frameEl: HTMLDivElement | null;
};

/**
 * The provider's own control bar sits inside a cross-origin iframe and breaks
 * when its pop-under ad is blocked (the ad hook swallows input and the controls
 * never return). We cannot touch that DOM, but the player accepts postMessage
 * commands and reports state upward through the embed relay chain:
 *
 *   our page -> vsembed -> landing -> player  ({ player: true, action })
 *   player -> landing -> vsembed -> our page  (PLAYER_EVENT)
 *
 * So this bar is our own UI that drives the stuck player from the outside.
 */
export default function PlayerControls({ frameEl }: Props) {
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubValue, setScrubValue] = useState(0);
  // The provider reports when its own controls are on screen. While they are,
  // the click-catcher steps aside so those controls stay clickable.
  const [uiVisible, setUiVisible] = useState(true);
  const scrubbingRef = useRef(false);

  const iframe = frameEl?.querySelector("iframe") as HTMLIFrameElement | null;

  const send = (action: string) => {
    iframe?.contentWindow?.postMessage({ player: true, action }, "*");
  };

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const d = e.data;
      if (!d) return;
      if (d.type === "PLAYER_UI") {
        setUiVisible(!!d.visible);
        return;
      }
      if (d.type !== "PLAYER_EVENT" || !d.data) return;
      const p = d.data;
      const status = p.player_status;
      // `seeked` fires mid-playback, so it must not flip the play state.
      if (status === "playing") setPlaying(true);
      else if (status === "paused" || status === "completed") setPlaying(false);
      if (typeof p.player_duration === "number" && p.player_duration > 0) {
        setDuration(p.player_duration);
      }
      if (typeof p.player_progress === "number" && !scrubbingRef.current) {
        setCurrent(p.player_progress);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // The player only reports progress every ~5s; fill the gaps locally so the
  // seek bar moves smoothly between events.
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      if (scrubbingRef.current) return;
      setCurrent((c) => (duration > 0 ? Math.min(c + 1, duration) : c + 1));
    }, 1000);
    return () => clearInterval(id);
  }, [playing, duration]);

  const togglePlay = () => send(playing ? "pause" : "play");

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    send(next ? "mute" : "unmute");
  };

  const startScrub = () => {
    scrubbingRef.current = true;
    setScrubbing(true);
    setScrubValue(current);
  };

  const endScrub = () => {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    setScrubbing(false);
    setCurrent(scrubValue);
    send(`seek${Math.floor(scrubValue)}`);
  };

  const shown = scrubbing ? scrubValue : current;

  return (
    <>
      {/* Click-to-toggle over the video. The provider's own click handler is
          broken once its pop-under is blocked, so this restores the behaviour.
          It only yields while the provider's controls are visible. */}
      <div
        onClick={togglePlay}
        aria-hidden="true"
        className={cn(
          "absolute inset-x-0 bottom-16 top-0 z-[5]",
          uiVisible ? "pointer-events-none" : "cursor-pointer",
        )}
      />

      <div className="absolute inset-x-0 bottom-0 z-20 flex items-center gap-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent px-3 pb-2 pt-8 text-white">
      <button
        onClick={togglePlay}
        aria-label={playing ? "Pause" : "Play"}
        className="rounded p-1 transition hover:bg-white/10"
      >
        {playing ? (
          <PauseIcon className="h-5 w-5" />
        ) : (
          <PlayIcon className="h-5 w-5" />
        )}
      </button>

      <span className="tabular-nums text-[11px] text-zinc-300">
        {formatTime(shown)}
      </span>

      <input
        type="range"
        min={0}
        max={duration || 0}
        step={0.1}
        value={shown}
        onPointerDown={startScrub}
        onPointerUp={endScrub}
        onKeyDown={(e) => {
          if (e.key.startsWith("Arrow")) startScrub();
        }}
        onKeyUp={endScrub}
        onChange={(e) => setScrubValue(Number(e.target.value))}
        className="h-1 flex-1 cursor-pointer appearance-none rounded-full bg-white/30 accent-white"
        aria-label="Seek"
      />

      <span className="tabular-nums text-[11px] text-zinc-300">
        {formatTime(duration)}
      </span>

      <button
        onClick={toggleMute}
        aria-label={muted ? "Unmute" : "Mute"}
        className="rounded p-1 transition hover:bg-white/10"
      >
        {muted ? (
          <VolumeXIcon className="h-5 w-5" />
        ) : (
          <Volume2Icon className="h-5 w-5" />
        )}
      </button>
      </div>
    </>
  );
}

function formatTime(total: number) {
  if (!Number.isFinite(total) || total < 0) total = 0;
  const s = Math.floor(total % 60);
  const m = Math.floor((total / 60) % 60);
  const h = Math.floor(total / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

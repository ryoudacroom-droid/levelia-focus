"use client";

import { memo, useEffect, useState } from "react";
import { getCurrentMonth, getCurrentSeason } from "@/lib/season";

interface LiveCountdownProps {
  kind: "season" | "month";
  offsetMs?: number;
  fallbackTimestamp?: number;
  className?: string;
}

function computeFormatted(kind: "season" | "month", nowMs: number): string {
  return (kind === "month" ? getCurrentMonth(nowMs) : getCurrentSeason(nowMs))
    .formatted;
}

function LiveCountdownImpl({
  kind,
  offsetMs = 0,
  fallbackTimestamp = 0,
  className = "",
}: LiveCountdownProps) {
  const [nowMs, setNowMs] = useState<number>(fallbackTimestamp);

  useEffect(() => {
    const tick = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      setNowMs(Date.now());
    };
    const initTimer = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 1000);
    const onVisibility = () => {
      if (!document.hidden) tick();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const displayNow = nowMs > 0 ? nowMs + offsetMs : fallbackTimestamp;
  const formatted = displayNow > 0 ? computeFormatted(kind, displayNow) : "—";

  return (
    <span dir="ltr" className={className}>
      {formatted}
    </span>
  );
}

export const LiveCountdown = memo(LiveCountdownImpl);

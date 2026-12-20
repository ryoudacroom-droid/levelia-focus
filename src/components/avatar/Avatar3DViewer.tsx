"use client";

import { memo } from "react";
import dynamic from "next/dynamic";

const Avatar3DCanvas = dynamic(() => import("./Avatar3DCanvas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-2xl bg-slate-950/60">
      <div className="h-24 w-16 animate-pulse rounded-2xl bg-slate-800/70" />
    </div>
  ),
});

interface Avatar3DViewerProps {
  avatarId: string | null | undefined;
  boost: number;
  lowPowerMode?: boolean;
  paused?: boolean;
  className?: string;
}

export const Avatar3DViewer = memo(function Avatar3DViewer({
  avatarId,
  boost,
  lowPowerMode = false,
  paused = false,
  className = "",
}: Avatar3DViewerProps) {
  return (
    <Avatar3DCanvas
      avatarId={avatarId}
      boost={boost}
      lowPowerMode={lowPowerMode}
      paused={paused}
      className={className}
    />
  );
});

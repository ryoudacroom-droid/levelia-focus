"use client";

import { characterBoostEnabled } from "@/lib/base-characters";
import { Portrait } from "./Portrait";
import { memo, Suspense } from "react";
import { lazy } from "react";

const Avatar3DCanvas = lazy(() => import("./Avatar3DCanvas"));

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
  const portrait = <Portrait id={avatarId} />;
  if (lowPowerMode) return <div className={`h-full w-full overflow-hidden p-2 ${className}`}>{portrait}</div>;
  return (
    <Suspense fallback={portrait}>
      <Avatar3DCanvas
        avatarId={avatarId}
        boost={characterBoostEnabled ? boost : 0}
        lowPowerMode={lowPowerMode}
        paused={paused}
        className={className}
      />
    </Suspense>
  );
});

import { useId, type ReactNode } from "react";
import { Lock } from "lucide-react";

const ticks = Array.from({ length: 60 }, (_, minute) => {
  const major = minute % 5 === 0;
  return (
    <line
      key={minute}
      x1="120" x2="120" y1="15" y2={major ? 25 : 21}
      transform={`rotate(${minute * 6} 120 120)`}
      strokeWidth={major ? 1.8 : 1}
      opacity={major ? 1 : 0.78}
    />
  );
});

interface FocusDialProps {
  children: ReactNode;
  time: string;
  progress: number;
  running: boolean;
  lockLabel?: string;
  completed: boolean;
}

export function FocusDial({ children, time, progress, running, lockLabel, completed }: FocusDialProps) {
  const gold = useId();
  const status = completed ? "complete" : running ? "running" : lockLabel ? "paused" : "idle";
  return (
    <div className="focus-scene">
      <div className="focus-dial" data-tutorial-id="timer" data-status={status}>
        <svg viewBox="0 0 240 240" aria-hidden="true" fill="none">
          <defs>
            <linearGradient id={gold} x1="0" y1="0" x2=".45" y2="1">
              <stop stopColor="var(--ring-light)" />
              <stop offset=".36" stopColor="var(--ring)" />
              <stop offset=".52" stopColor="var(--ring-light)" />
              <stop offset=".85" stopColor="var(--ring-deep)" />
              <stop offset="1" stopColor="var(--ring-light)" />
            </linearGradient>
          </defs>
          <circle cx="120" cy="120" r="114" stroke="var(--ring-deep)" strokeOpacity=".33" strokeWidth="3" />
          <circle
            className="focus-progress"
            cx="120" cy="120" r="114"
            transform="rotate(-90 120 120)"
            pathLength="1"
            stroke={`url(#${gold})`}
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeDasharray="1"
            strokeDashoffset={progress}
          />
          <g stroke="var(--ring)" strokeLinecap="round">{ticks}</g>
        </svg>
        <span className="focus-label">{children}</span>
        <bdi dir="ltr" className="focus-time" data-long={time.length > 5}>{time}</bdi>
        {lockLabel && (
          <span className="focus-lock">
            <Lock className="size-3" /> {lockLabel}
          </span>
        )}
      </div>
    </div>
  );
}

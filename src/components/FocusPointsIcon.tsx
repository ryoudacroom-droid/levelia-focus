import { forwardRef, useId, type SVGProps } from "react";

/** Currency only. Achievement and chest stars retain their five points. */
export const FocusPointsIcon = forwardRef<SVGSVGElement, SVGProps<SVGSVGElement>>(
  function FocusPointsIcon(props, ref) {
    const id = useId();
    return (
      <svg
        ref={ref}
        viewBox="0 0 24 24"
        width="1em"
        height="1em"
        aria-hidden="true"
        focusable="false"
        {...props}
      >
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2=".3" y2="1">
            <stop stopColor="#fff0bc" />
            <stop offset=".46" stopColor="#ffca58" />
            <stop offset="1" stopColor="#e59a1d" />
          </linearGradient>
          <radialGradient id={`${id}-light`}>
            <stop stopColor="#ffc247" stopOpacity=".48" />
            <stop offset="1" stopColor="#ffc247" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="12" cy="12" r="12" fill={`url(#${id}-light)`} />
        <path
          fill={`url(#${id})`}
          stroke="#854908"
          strokeWidth=".5"
          d="M11 1.8Q12-.7 13 1.8C14.8 8.1 15.9 9.2 22.2 11Q24.7 12 22.2 13C15.9 14.8 14.8 15.9 13 22.2Q12 24.7 11 22.2C9.2 15.9 8.1 14.8 1.8 13Q-.7 12 1.8 11C8.1 9.2 9.2 8.1 11 1.8Z"
        />
        <path fill="#fff5cc" opacity=".7" d="M12 3.5Q11 11 4 12Q10 10 12 3.5Z" />
      </svg>
    );
  },
);

"use client";

import { memo } from "react";

export type SeasonCrateArtVariant =
  | "standard"
  | "milestone"
  | "jackpot"
  | "opened"
  | "locked";

interface SeasonCrateArtProps {
  variant: SeasonCrateArtVariant;
  className?: string;
}

/**
 * Lightweight static SVG reward chest illustrations for the Season Pass track.
 * Zero external assets, zero WebGL, zero animations.
 */
export const SeasonCrateArt = memo(function SeasonCrateArt({
  variant,
  className = "h-12 w-12",
}: SeasonCrateArtProps) {
  if (variant === "opened") {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        {/* Raised open lid */}
        <path
          d="M12 24L17 12C17.8 10.2 19.6 9 21.6 9H42.4C44.4 9 46.2 10.2 47 12L52 24H12Z"
          fill="#262B38"
          stroke="#3E4452"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M15 20H49" stroke="#3E4452" strokeWidth="1.5" />
        {/* Dark empty interior */}
        <path
          d="M12 24H52L49 32H15L12 24Z"
          fill="#0D0F14"
          stroke="#262B38"
          strokeWidth="1.5"
        />
        {/* Chest body */}
        <rect
          x="13"
          y="30"
          width="38"
          height="22"
          rx="4"
          fill="#202430"
          stroke="#3E4452"
          strokeWidth="2"
        />
        {/* Subtle vertical straps */}
        <rect x="20" y="30" width="4" height="22" fill="#262B38" />
        <rect x="40" y="30" width="4" height="22" fill="#262B38" />
        {/* Center clasp */}
        <rect
          x="28"
          y="29"
          width="8"
          height="7"
          rx="2"
          fill="#3E4452"
        />
      </svg>
    );
  }

  if (variant === "locked") {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M13 28C13 21 18 16 25 16H39C46 16 51 21 51 28V31H13V28Z"
          fill="#202430"
          stroke="#262B38"
          strokeWidth="2"
        />
        <rect
          x="13"
          y="30"
          width="38"
          height="22"
          rx="4"
          fill="#181B23"
          stroke="#262B38"
          strokeWidth="2"
        />
        <rect x="20" y="17" width="4" height="35" fill="#262B38" />
        <rect x="40" y="17" width="4" height="35" fill="#262B38" />
        <rect x="13" y="29" width="38" height="3" fill="#262B38" />
        <rect
          x="27"
          y="25"
          width="10"
          height="11"
          rx="2.5"
          fill="#262B38"
          stroke="#3E4452"
          strokeWidth="1.5"
        />
      </svg>
    );
  }

  if (variant === "jackpot") {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        {/* Subtle crown crest */}
        <path
          d="M24 15L27 9L32 13L37 9L40 15H24Z"
          fill="#F5B942"
          stroke="#F7D070"
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
        {/* Lid */}
        <path
          d="M10 27C10 19.8 15.8 15 23 15H41C48.2 15 54 19.8 54 27V31H10V27Z"
          fill="#4A3410"
          stroke="#F5B942"
          strokeWidth="2"
        />
        <path
          d="M15 24C16.5 20.5 19.5 18.5 23.5 18.5H40.5"
          stroke="#F7D070"
          strokeWidth="1.5"
          strokeLinecap="round"
          opacity="0.55"
        />
        {/* Body */}
        <rect
          x="10"
          y="30"
          width="44"
          height="24"
          rx="4.5"
          fill="#2B2010"
          stroke="#F5B942"
          strokeWidth="2"
        />
        {/* Gold straps */}
        <rect x="18" y="16" width="5" height="38" fill="#F5B942" opacity="0.88" />
        <rect x="41" y="16" width="5" height="38" fill="#F5B942" opacity="0.88" />
        {/* Center seam */}
        <rect x="10" y="29" width="44" height="3.5" fill="#F5B942" />
        {/* Emblem clasp */}
        <rect
          x="26"
          y="24"
          width="12"
          height="14"
          rx="3"
          fill="#F5B942"
          stroke="#F7D070"
          strokeWidth="1.5"
        />
        <path
          d="M32 27.5L33.2 30.2L36 30.5L33.9 32.3L34.5 35L32 33.6L29.5 35L30.1 32.3L28 30.5L30.8 30.2L32 27.5Z"
          fill="#0D0F14"
        />
      </svg>
    );
  }

  if (variant === "milestone") {
    return (
      <svg
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        aria-hidden="true"
      >
        {/* Lid */}
        <path
          d="M12 27C12 20.5 17 16 24 16H40C47 16 52 20.5 52 27V31H12V27Z"
          fill="#3A2B14"
          stroke="#F5B942"
          strokeWidth="2"
        />
        <path
          d="M17 24C18.5 21 21 19.5 24.5 19.5H39"
          stroke="#F7D070"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.4"
        />
        {/* Body */}
        <rect
          x="12"
          y="30"
          width="40"
          height="23"
          rx="4"
          fill="#221C13"
          stroke="#C89232"
          strokeWidth="2"
        />
        {/* Straps */}
        <rect x="19" y="17" width="4.5" height="36" fill="#C89232" opacity="0.85" />
        <rect x="40.5" y="17" width="4.5" height="36" fill="#C89232" opacity="0.85" />
        <rect x="12" y="29" width="40" height="3" fill="#F5B942" />
        {/* Clasp */}
        <rect
          x="26.5"
          y="25"
          width="11"
          height="12"
          rx="2.5"
          fill="#F5B942"
        />
        <circle cx="32" cy="31" r="2.2" fill="#0D0F14" />
      </svg>
    );
  }

  // standard (1★ reward crate)
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {/* Lid */}
      <path
        d="M13 28C13 21.5 18 17 24.5 17H39.5C46 17 51 21.5 51 28V31H13V28Z"
        fill="#282C36"
        stroke="#F5B942"
        strokeWidth="1.8"
      />
      <path
        d="M18 24.5C19.5 22 21.8 20.5 25 20.5H38"
        stroke="#F3F4F6"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.22"
      />
      {/* Body */}
      <rect
        x="13"
        y="30"
        width="38"
        height="22"
        rx="4"
        fill="#202430"
        stroke="#4B5563"
        strokeWidth="1.8"
      />
      {/* Straps */}
      <rect x="20" y="18" width="4" height="34" fill="#3E4452" />
      <rect x="40" y="18" width="4" height="34" fill="#3E4452" />
      <rect x="13" y="29" width="38" height="3" fill="#F5B942" opacity="0.85" />
      {/* Clasp */}
      <rect
        x="27"
        y="25.5"
        width="10"
        height="11"
        rx="2.5"
        fill="#F5B942"
      />
      <circle cx="32" cy="31" r="1.8" fill="#0D0F14" />
    </svg>
  );
});

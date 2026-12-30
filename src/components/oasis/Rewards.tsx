"use client";

import { useMemo } from "react";
import { Check } from "lucide-react";
import { ACHIEVEMENTS_CATALOG, getAchievementCounters } from "@/lib/focus-points";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import { FocusPointsIcon } from "../FocusPointsIcon";

export function RewardDot() {
  const { isAr } = useLanguage();
  return <span className="reward-dot" role="img" aria-label={isAr ? "مكافأة جاهزة للاستلام" : "Reward ready to collect"} />;
}

export function usePendingAchievements() {
  const { state } = useGameStore();
  return useMemo(() => {
    const counters = getAchievementCounters(state);
    return ACHIEVEMENTS_CATALOG
      .filter(a => counters[a.category] >= a.target && !state.claimedAchievementIds?.includes(a.id))
      .map(a => a.id);
  }, [state]);
}

export function AchievementList({ pending }: { pending: string[] }) {
  const { state, claimAchievement, pushToast } = useGameStore();
  const { isAr } = useLanguage();
  const counters = getAchievementCounters(state);
  const ordered = [...ACHIEVEMENTS_CATALOG].sort((a, b) =>
    Number(pending.includes(b.id)) - Number(pending.includes(a.id))
  );
  return <div className="oasis-awards">
    {ordered.map(a => {
      const claimed = state.claimedAchievementIds?.includes(a.id);
      const active = pending.includes(a.id);
      const title = isAr ? a.titleAr : a.titleEn;
      return <article key={a.id}>
        <div>
          <strong>{title}</strong>
          <p>{isAr ? a.descAr : a.descEn}</p>
          <small dir="ltr">{Math.min(a.target, counters[a.category])} / {a.target} · +{a.points} <FocusPointsIcon /></small>
        </div>
        {claimed ? <span><Check size={15}/>{isAr ? "تم الاستلام" : "Claimed"}</span> :
          <button disabled={!active} onClick={() => {
            const result = claimAchievement(a.id);
            if (result.ok) pushToast({
              title: isAr ? `تم استلام +${result.pointsAwarded} نقطة!` : `Claimed +${result.pointsAwarded} pts!`,
              description: title, focusPointsIcon: true, tone: "level",
            });
          }}>
            {isAr ? "استلام" : "Claim"}{active && <RewardDot />}
          </button>}
      </article>;
    })}
  </div>;
}

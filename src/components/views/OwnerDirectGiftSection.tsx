"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Gift, Loader2, Search, Send } from "lucide-react";
import {
  rpcOwnerSendDirectGift,
  type CloudProfileRow,
} from "@/lib/storage";
import { useGameStore } from "@/store/useGameStore";
import type { SubscriptionTier } from "@/types/game";

export function OwnerDirectGiftSection({
  profiles,
}: {
  profiles: CloudProfileRow[];
}) {
  const { pushToast } = useGameStore();

  const [search, setSearch] = useState("");
  const [targetUserId, setTargetUserId] = useState<string>(profiles[0]?.id ?? "");
  const [titleEn, setTitleEn] = useState("Special Gift from Levelia Focus");
  const [titleAr, setTitleAr] = useState("هدية خاصة من Levelia Focus");
  const [bodyEn, setBodyEn] = useState("Enjoy this special reward from the Owner!");
  const [bodyAr, setBodyAr] = useState("استمتع بهذه الهدية الخاصة من مالك الموقع!");
  const [star1, setStar1] = useState(0);
  const [star2, setStar2] = useState(0);
  const [star3, setStar3] = useState(0);
  const [expUnits, setExpUnits] = useState(0);
  const [subTier, setSubTier] = useState<SubscriptionTier>("none");
  const [subDays, setSubDays] = useState(30);
  const [sending, setSending] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => p.username.toLowerCase().includes(q));
  }, [profiles, search]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetUserId) return;
    if (
      star1 <= 0 &&
      star2 <= 0 &&
      star3 <= 0 &&
      expUnits <= 0 &&
      (subTier === "none" || subDays <= 0)
    ) {
      pushToast({
        title: "Add at least one reward",
        tone: "warning",
      });
      return;
    }

    setSending(true);
    const res = await rpcOwnerSendDirectGift({
      targetUserId,
      titleEn: titleEn.trim(),
      titleAr: titleAr.trim(),
      bodyEn: bodyEn.trim(),
      bodyAr: bodyAr.trim(),
      star1Crates: star1,
      star2Crates: star2,
      star3Crates: star3,
      generalExpUnits: expUnits,
      subTier: subTier === "none" ? "none" : subTier,
      subDays: subTier === "none" ? 0 : subDays,
    });
    setSending(false);

    if (res.error || !res.message) {
      pushToast({
        title: "Failed to Send Gift",
        description: res.error,
        tone: "warning",
      });
      return;
    }

    const target = profiles.find((p) => p.id === targetUserId);
    pushToast({
      title: `Gift Sent to ${target?.username ?? "Player"}!`,
      description: "Delivered directly to their Rewards Inbox.",
      tone: "level",
    });
    setStar1(0);
    setStar2(0);
    setStar3(0);
    setExpUnits(0);
    setSubTier("none");
  };

  return (
    <form
      onSubmit={(e) => void handleSend(e)}
      className="rpg-panel space-y-4 rounded-2xl border border-emerald-400/35 p-5 sm:p-6"
    >
      <div>
        <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-100">
          <Gift className="h-5 w-5 text-emerald-300" />
          Direct Gift Sender
        </h2>
        <p className="mt-0.5 text-xs text-slate-400">
          Send crates, General EXP (×10), or any 2× EXP subscription tier straight to a player&apos;s Inbox.
        </p>
      </div>

      {/* Recipient Picker */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-300">
            Search Player
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter username..."
              className="w-full rounded-xl border border-slate-700 bg-slate-950/80 py-2 ps-8 pe-3 text-xs text-slate-100 outline-none focus:border-emerald-400"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-300">
            Recipient
          </label>
          <select
            value={targetUserId}
            onChange={(e) => setTargetUserId(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 outline-none focus:border-emerald-400"
          >
            {filtered.map((p) => (
              <option key={p.id} value={p.id}>
                {p.username} ({p.role}) — Lv. {p.general_level}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Titles & Bodies */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-300">
            Title (EN)
          </label>
          <input
            type="text"
            dir="ltr"
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-300">
            Title (AR)
          </label>
          <input
            type="text"
            dir="rtl"
            value={titleAr}
            onChange={(e) => setTitleAr(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-300">
            Message (EN)
          </label>
          <input
            type="text"
            dir="ltr"
            value={bodyEn}
            onChange={(e) => setBodyEn(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 outline-none"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-300">
            Message (AR)
          </label>
          <input
            type="text"
            dir="rtl"
            value={bodyAr}
            onChange={(e) => setBodyAr(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-slate-100 outline-none"
          />
        </div>
      </div>

      {/* Rewards */}
      <div className="grid gap-3 sm:grid-cols-4">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-slate-300">
            1★ Crates
          </label>
          <input
            type="number"
            min={0}
            dir="ltr"
            value={star1}
            onChange={(e) => setStar1(Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0))}
            className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 font-mono text-xs text-slate-100"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-sky-300">
            2★ Crates
          </label>
          <input
            type="number"
            min={0}
            dir="ltr"
            value={star2}
            onChange={(e) => setStar2(Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0))}
            className="w-full rounded-xl border border-sky-500/45 bg-slate-950/80 px-3 py-2 font-mono text-xs text-sky-100"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-amber-300">
            3★ Crates
          </label>
          <input
            type="number"
            min={0}
            dir="ltr"
            value={star3}
            onChange={(e) => setStar3(Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0))}
            className="w-full rounded-xl border border-amber-400/45 bg-slate-950/80 px-3 py-2 font-mono text-xs text-amber-100"
          />
        </div>
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-emerald-300">
            General EXP (×10)
          </label>
          <input
            type="number"
            min={0}
            dir="ltr"
            value={expUnits}
            onChange={(e) => setExpUnits(Math.max(0, Number.parseInt(e.target.value || "0", 10) || 0))}
            className="w-full rounded-xl border border-emerald-400/45 bg-slate-950/80 px-3 py-2 font-mono text-xs text-emerald-100"
          />
          {expUnits > 0 && (
            <p dir="ltr" className="mt-1 font-mono text-[10px] text-emerald-300">
              = +{expUnits * 10} General EXP
            </p>
          )}
        </div>
      </div>

      {/* 2x Subscription Grant */}
      <div className="grid gap-3 rounded-xl border border-purple-500/35 bg-purple-950/15 p-3.5 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-[11px] font-semibold text-purple-200">
            2× Subscription Tier
          </label>
          <select
            value={subTier}
            onChange={(e) => setSubTier(e.target.value as SubscriptionTier)}
            className="w-full rounded-xl border border-purple-400/45 bg-slate-950 px-3 py-2 text-xs text-slate-100"
          >
            <option value="none">None</option>
            <option value="standard">2× Standard</option>
            <option value="premium">2× Premium (Loop 2: 1–50)</option>
            <option value="legendary">2× Legendary (Loop 2: 1–100)</option>
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[11px] font-semibold text-purple-200">
            Duration (Days)
          </label>
          <input
            type="number"
            min={1}
            dir="ltr"
            disabled={subTier === "none"}
            value={subDays}
            onChange={(e) => setSubDays(Math.max(1, Number.parseInt(e.target.value || "1", 10) || 1))}
            className="w-full rounded-xl border border-purple-400/45 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 disabled:opacity-40"
          />
        </div>

        <div className="flex items-end gap-2">
          {[7, 30, 365].map((d) => (
            <button
              key={d}
              type="button"
              disabled={subTier === "none"}
              onClick={() => setSubDays(d)}
              className="flex-1 rounded-lg border border-purple-400/45 bg-purple-500/15 py-2 font-mono text-[11px] font-bold text-purple-200 hover:bg-purple-500/25 disabled:opacity-40"
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={sending || !targetUserId}
          className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-sky-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:from-emerald-300 hover:to-sky-300 disabled:opacity-50"
        >
          {sending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          Send Direct Gift
        </button>
      </div>
    </form>
  );
}

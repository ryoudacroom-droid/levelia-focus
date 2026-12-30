"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Award, Trophy, Check, Clock, Flame, House, LayoutGrid, Settings, Swords, Timer, X } from "lucide-react";
import { useLanguage } from "@/store/useLanguageStore";
import { useGameStore } from "@/store/useGameStore";
import { AchievementList, RewardDot } from "./Rewards";
import { useTour } from "../guide/LiveTour";
import { labels, preferenceKey, readChoice, sceneFor, writeChoice, type Choice } from "./sky.mjs";

type Panel = "achievements" | "more" | "preferences" | "session" | "tasks" | "character" | null;
type Controls = {
  panel: Panel;
  show: (panel: Panel) => void;
  soundSlot: HTMLElement | null;
  wide: boolean;
  expand: () => void;
};
const Context = createContext<Controls | null>(null);
export const useOasis = () => useContext(Context)!;

const scenes = ["dawn", "day", "dusk", "night"] as const;
const en = {auto: "Automatic", dawn: "Sunrise", day: "Day", dusk: "Sunset", night: "Night"};
const menuSteps = ["fp", "inbox", "history", "study-hub", "top-up", "season-crates"];
const characterSteps = ["name", "character", "frame", "aura", "level", "xp", "daily", "season", "avatars"];

export function Oasis({ home, ranks, account, achievements, hasRewards, goRanks, immersive, studyBalance, goHome, goStats, menu, children }: {
  home: boolean;
  ranks: boolean;
  account: ReactNode;
  hasRewards: boolean;
  achievements: string[];
  goRanks: () => void;
  immersive: boolean;
  studyBalance: boolean;
  goHome: () => void;
  goStats: () => void;
  menu: ReactNode;
  children: ReactNode;
}) {
  const { isAr, t } = useLanguage();
  const { state } = useGameStore();
  const tour = useTour();
  const [choice, setChoice] = useState<Choice>("auto");
  const [scene, setScene] = useState<ReturnType<typeof sceneFor>>("day");
  const [failed, setFailed] = useState(false);
  const [wide, setWide] = useState(false);
  const [soundSlot, setSoundSlot] = useState<HTMLElement | null>(null);
  const [requested, show] = useState<Panel>(null);
  const panel = studyBalance ? "more" : tour.active
    ? tour.step === "account" ? "preferences" : menuSteps.includes(tour.step) ? "more" : characterSteps.includes(tour.step) ? "character" : null
    : requested;
  useEffect(() => {
    function back(event: Event) {
      if (tour.active || studyBalance || immersive) return;
      if (requested || wide) {
        event.preventDefault();
        show(null);
        setWide(false);
      } else if (!home) {
        event.preventDefault();
        goHome();
      }
    }
    window.addEventListener("tour-back", back);
    return () => window.removeEventListener("tour-back", back);
  }, [home, requested, wide, tour.active, studyBalance, immersive, goHome]);
  const names = isAr ? labels : en;
  const title = isAr ? "الشخصية والتطوير" : "Character & growth";
  const awardTitle = isAr ? "الإنجازات" : "Achievements";
  const more = isAr ? "المزيد" : "More";
  const settings = isAr ? "الإعدادات" : "Settings";

  useEffect(() => {
    const sync = () => {
      const next = readChoice();
      setChoice(next);
      setScene(sceneFor(next));
    };
    const storage = (e: StorageEvent) => { if (e.key === preferenceKey) sync(); };
    sync();
    window.addEventListener("storage", storage);
    return () => window.removeEventListener("storage", storage);
  }, []);
  useEffect(() => {
    const refresh = () => setScene(sceneFor(choice));
    const id = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [choice]);
  function choose(next: Choice) {
    setChoice(next);
    setScene(sceneFor(next));
    setFailed(!writeChoice(next));
  }
  function visit(fn: () => void, next: Panel = null) {
    fn();
    show(next);
    setWide(false);
    window.scrollTo(0, 0);
  }
  useEffect(() => {
    const exit = () => { if (!document.fullscreenElement) setWide(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setWide(false); };
    document.addEventListener("fullscreenchange", exit);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("fullscreenchange", exit);
      window.removeEventListener("keydown", key);
    };
  }, []);
  function expand() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (!wide) void document.documentElement.requestFullscreen?.().catch(() => {});
    setWide(!wide);
  }
  return (
    <Context.Provider value={{panel, show, soundSlot, wide, expand}}>
      <div data-oasis="" data-light={scene} className={wide && home ? "wide" : ""}>
        <div id="world" aria-hidden="true">{scenes.map(s => <div key={s} className={"sky " + s} />)}</div>
        {!immersive && <header>
          <button className="brand" onClick={() => visit(goHome)} aria-label="Levelia Focus">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/levelia-focus.svg" alt="" />
            <b dir="ltr">Levelia <em>Focus</em></b>
          </button>
          <nav className="glass" aria-label={t.nav.dashboard}>
            <button data-tutorial-id="dashboard" className={home && !panel ? "current" : ""} onClick={() => visit(goHome)}><House/>{isAr ? "الرئيسية" : "Home"}</button>
            <button className={panel === "character" ? "current" : ""} onClick={() => visit(goHome, "character")}><Swords/>{title}</button>
            <button data-tutorial-id="leaderboard" className={ranks && !panel ? "current" : ""} onClick={() => visit(goRanks)}><Trophy/>{isAr ? "التصنيف" : t.nav.leaderboardShort}</button>
            <button id="more" className={panel === "more" || panel === "achievements" || (!home && !ranks) ? "current" : ""} onClick={() => show("more")}><LayoutGrid/>{more}{hasRewards && <RewardDot />}</button>
          </nav>
          <div className="tools">
            <button className="glass round" aria-label={settings} onClick={() => show("preferences")}><Settings/></button>
            <span ref={setSoundSlot} hidden={!home} className="sound-slot" />
            <button className="glass streak" aria-label={t.nav.streakHistory} onClick={() => visit(goStats)}><Flame/><b>{state.streaks.pomodoro.current}</b></button>
          </div>
        </header>}
        <Sheet id="preferences" title={settings} open={panel === "preferences"}>
          <div onClick={e => {
            if ((e.target as Element).closest("button:not([aria-haspopup]):not([aria-pressed]), a")) show(null);
          }}>{account}</div>
          <button className="option" onClick={() => visit(goHome, "session")}><Timer/><span>{isAr ? "إعدادات الجلسة" : "Session settings"}<small>{isAr ? "المدة والصوت والتركيز العميق" : "Duration, sound and deep focus"}</small></span></button>
          <div className="choice-label"><h3>{isAr ? "خلفية الواحة" : "Oasis background"}</h3><b id="mode-summary">{names[choice]}</b></div>
          <button className="option" aria-pressed={choice === "auto"} onClick={() => choose("auto")}><Clock/><span>{isAr ? "تلقائي حسب ساعة الجهاز" : "Follow device time"}<small>{isAr ? "بدون استخدام موقعك" : "No location access needed"}</small></span><i className="mark"><Check/></i></button>
          <div className="sky-options">{scenes.map(s => <button key={s} data-sky={s} aria-pressed={choice === s} onClick={() => choose(s)}><span className={s}/>{names[s]}</button>)}</div>
          {failed && <p role="status">{isAr ? "تعذر حفظ التفضيل" : "Couldn’t save this preference"}</p>}
          <details className="details"><summary>{isAr ? "مواعيد التغيير التلقائي" : "Automatic schedule"}</summary><p>{names.dawn} 05:00 · {names.day} 08:00 · {names.dusk} 17:00 · {names.night} 19:00</p></details>
        </Sheet>
        <Sheet id="sections" title={more} open={panel === "more"} guide={studyBalance}>
          <div data-host="" className="oasis-menu" onClick={e => {
            if ((e.target as Element).closest("button:not([aria-haspopup]):not([aria-pressed]), a")) show(null);
          }}>{menu}</div>
          <div data-host=""><button className="oasis-link" onClick={() => show("achievements")}><Award size={20}/>{awardTitle}{achievements.length > 0 && <b>{achievements.length}<RewardDot /></b>}</button></div>
        </Sheet>
        <Sheet id="achievements" title={awardTitle} open={panel === "achievements"}>
          {panel === "achievements" && <div data-host=""><AchievementList pending={achievements}/></div>}
        </Sheet>
        {children}
      </div>
    </Context.Provider>
  );
}

export function Sheet({id, title, open, guide, children}: {
  guide?: boolean; id: string; title: string; open: boolean; children: ReactNode;
}) {
  const {show} = useOasis();
  const {t} = useLanguage();
  const tour = useTour();
  const dialog = useRef<HTMLDialogElement>(null);
  const guided = (tour.active || !!guide) && open;
  useEffect(() => {
    const el = dialog.current;
    if (!el || !open || guided) return;
    el.showModal();
    return () => el.close();
  }, [open, guided]);
  return (
    <dialog ref={dialog} role={guided ? "dialog" : undefined} data-guide-scroll="" id={id} className="card" open={guided || undefined} aria-label={title}
      onCancel={e => { e.preventDefault(); if (guided) window.dispatchEvent(new Event("tour-back", {cancelable:true})); else show(null); }}
      onClick={e => { if (e.target === e.currentTarget) show(null); }}>
      <div>
        <div className="sheethead"><h2>{title}</h2><button className="round" aria-label={t.common.close} onClick={() => show(null)}><X/></button></div>
        {children}
      </div>
    </dialog>
  );
}
"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { Crown, Swords } from "lucide-react";
import { AVATAR_CATALOG, avatarPoster, getAvatarById } from "@/lib/avatars";
import { fetchGlbBuffer } from "@/lib/glb-cache";
import { computeSessionRemainingMs, type PersistedTimerSession } from "@/lib/timer-persistence";
import { computeGroupRemainingMs } from "@/lib/study-group";
import { useGameStore } from "@/store/useGameStore";
import { useLanguage } from "@/store/useLanguageStore";
import type { connectOasis, ViewSnapshot } from "./host-adapter.mjs";

type Labels = ReturnType<ReturnType<typeof connectOasis>["labels"]>;
type Props = {
  session?: RefObject<PersistedTimerSession | null>;
  rest?: boolean;
  group?: { ends_at: string | null; duration_minutes: number };
  target?: HTMLElement | null;
};

export function Battle({session, rest = false, group, target}: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const {state, displayAvatar} = useGameStore();
  const {isAr} = useLanguage();
  const hero = getAvatarById(displayAvatar.selectedId);
  const [labels, setLabels] = useState<Labels | null>(null);
  const resting = useRef(rest);
  useEffect(() => { resting.current = rest; }, [rest]);
  const lowPower = !!state.avatar?.lowPowerMode;
  const end = group?.ends_at;
  const minutes = group?.duration_minutes;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const controller = new AbortController();
    let cancelled = false;
    let view: ReturnType<typeof connectOasis> | undefined;
    let lastLabel = "";
    const previous = { seed: 0, end: 0, duration: 0 };
    async function mount(canvas: HTMLCanvasElement) {
      // Begin the selected transfer while the renderer chunk is loading.
      const url = hero.glbUrl;
      const initial = url?.startsWith("/characters/v2/")
        ? fetchGlbBuffer(url, controller.signal).catch(() => null) : null;
      const {connectOasis, bases} = await import("./host-adapter.mjs");
      const baseId = bases.find(id => id === hero.id);
      let skin: HTMLCanvasElement | undefined;
      if (!baseId) {
        const {renderSkin} = await import("./skin");
        skin = await renderSkin(hero, controller.signal);
      }
      if (cancelled) return;
      const readSnapshot = (): ViewSnapshot => {
        const now = Date.now();
        const current = session?.current;
        const appearance = {baseId, appearanceId: hero.id};
        if (end && minutes) {
          const durationMs = minutes * 60000;
          return {...appearance, status:"running", durationMs, sessionVisualSeed:end,
            elapsedMs:durationMs - computeGroupRemainingMs(end, now)};
        }
        if (current?.mode === "focus") {
          const left = computeSessionRemainingMs(current, now);
          previous.end = current.status === "running" ? current.expectedEndAtMs : 0;
          previous.duration = current.durationMs;
          previous.seed = current.startedAtMs;
          return {...appearance, status:left === 0 ? "finished" : current.status === "paused" ? "paused" : "running",
            durationMs:current.durationMs, elapsedMs:current.durationMs-left,
            sessionVisualSeed:current.startedAtMs, outroMs:Math.max(0, now-current.expectedEndAtMs)};
        }
        const outroMs = now - previous.end;
        if (!current && previous.end && outroMs >= 0 && outroMs < 870) {
          return {...appearance, status:"finished", durationMs:previous.duration,
            elapsedMs:previous.duration, sessionVisualSeed:previous.seed, outroMs};
        }
        previous.end = 0;
        return {...appearance, status:resting.current || current?.mode === "rest" ? "break" : "idle", elapsedMs:0, sessionVisualSeed:0};
      };
      const posters = new Map<string, HTMLCanvasElement>();
      let first = initial;
      view = connectOasis({
        canvas, readSnapshot, readMotion: () => lowPower,
        customPortrait: id => id === hero.id && skin ? skin : posters.get(id),
        loadModel: async id => {
          const url = AVATAR_CATALOG.find(item => item.id === id)?.glbUrl;
          if (!url?.startsWith("/characters/v2/")) throw Error("Unknown local appearance");
          if (id === hero.id && first) {
            const early = first;
            first = null;
            const bytes = await early;
            if (bytes) return bytes;
          }
          return fetchGlbBuffer(url, controller.signal);
        },
        onError: async (_, id) => {
          if (cancelled) return;
          if (id) {
            try {
              // Unvisited GLB while offline: retain the moving actor, impacts and HUD.
              const image = new Image();
              image.src = avatarPoster(id);
              await image.decode();
              if (cancelled) return;
              const sprite = document.createElement("canvas");
              sprite.width = 510;
              sprite.height = 340;
              const width = Math.min(500, 310 * image.width / image.height);
              sprite.getContext("2d")!.drawImage(image, (510 - width) / 2, 16, width, 310);
              posters.set(id, sprite);
              return;
            } catch { /* Both assets unavailable. Keep the name visible. */ }
          }
          if (!cancelled) setFailed(true);
        },
        onFrame: next => {
          const key = [next.active, next.kills, next.foe, Math.ceil(next.hp), next.total].join("/");
          if (key !== lastLabel) {
            lastLabel = key;
            setLabels(next);
          }
        }
      });
    }
    void mount(el).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; controller.abort(); view?.dispose(); };
  }, [session, hero, end, minutes, lowPower]);

  const name = (id: string) => isAr ? getAvatarById(id).nameAr : getAvatarById(id).nameEn;
  const boss = isAr ? "الزعيم" : "Boss";
  const foe = typeof labels?.foe === "string" ? boss + " · " + name(labels.foe)
    : (isAr ? "وحش التشتت" : "Distraction");
  return <>
    <div className="oasis-arena" aria-hidden="true">
      <canvas key={hero.id} id="arena" ref={canvas}/>
      <span className="oasis-loading-actor" style={{backgroundImage: `url("${avatarPoster(hero.id)}")`}} />
      {failed && <span className="art-fallback">{name(hero.id)}</span>}
      {labels?.active && <>
        <div id="player" className="actor">{name(hero.id)} · <bdi>Lv. {state.general.level}</bdi></div>
        <div id="foe" className={labels.boss ? "actor boss" : "actor"}>{foe}<div><i style={{width: labels.hp + "%"}}/></div></div>
      </>}
    </div>
    {target && labels?.active && createPortal(<>
      {labels.boss ? <Crown/> : <Swords/>}
      {labels.boss ? (isAr ? "مواجهة الزعيم" : "Boss battle") : (isAr ? "معركة التركيز" : "Focus battle")}
      <bdi dir="ltr">{labels.kills} / {labels.total}</bdi>
    </>, target)}
  </>;
}
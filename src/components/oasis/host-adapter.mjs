// Import this client-side. It never calls a game action.
// Pass tiny already-authorized view snapshots rather than the game store.
import { mountBattle, battleFrame, bases, roster } from './duel.mjs'
export { bases, roster }
export function connectOasis({
  canvas,
  readSnapshot,
  loadModel,
  customPortrait,
  onError,
  readMotion,
  onFrame,
}) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const read = () => {
    const v = readSnapshot()
    return {
      baseId: v.baseId,
      appearanceId: v.appearanceId ?? v.baseId,
      status: v.status,
      elapsedMs: v.elapsedMs,
      durationMs: v.durationMs,
      seed: v.sessionVisualSeed,
      reducedMotion: motion.matches || Boolean(readMotion?.()),
      outroMs: v.outroMs,
    }
  }
  const stop = mountBattle(canvas, read, { loadModel, customPortrait, onError, onFrame })
  return {
    dispose: stop,
    labels() {
      const { active, foe, boss, kills, total, hp } = battleFrame(read())
      return { active, foe, boss, kills, total, hp }
    },
  }
}

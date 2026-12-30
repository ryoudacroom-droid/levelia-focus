// Display keys only. Never persist this list or use it to grant ownership.
export const bases = Object.freeze([
  'azure_sentinel',
  'arcane_mage',
  'hooded_mage',
  'female_scholar',
  'female_guardian',
  'female_sage',
])
export function roster(visibleItems, appearanceKey = (item) => item.id) {
  const basic = [],
    skins = []
  for (const item of visibleItems)
    (bases.includes(appearanceKey(item)) ? basic : skins).push(item)
  return { basic, skins }
}
// Repeatable boss choice per session. Use an opaque local seed, never send it anywhere.
export function bossAt(seed, slot, base) {
  let h = 17
  for (const c of String(seed) + '/' + slot)
    h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0
  const candidates = bases.filter((key) => key !== base)
  return candidates[h % candidates.length]
}
const unit = (v) => Math.max(0, Math.min(1, v))
const smooth = (t) => unit(t) ** 2 * (3 - 2 * unit(t))
export function battleFrame(input) {
  const {
    status = 'idle',
    elapsedMs = 0,
    durationMs,
    baseId,
    appearanceId,
    seed = '',
    reducedMotion = false,
  } = input
  const active = ['running', 'paused', 'finished'].includes(status)
  const max =
    Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : Infinity
  const ms = active
    ? Math.min(max, Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0))
    : 0
  const kills = Math.floor(ms / 60000),
    total = Math.floor(max / 60000)
  const end = status === 'finished' || (active && ms === max)
  const tail = end
    ? unit((input.outroMs ?? 1000) / 870) * 0.87
    : (ms % 60000) / 1000
  const endOnKill = end && kills > 0 && ms % 60000 === 0
  const death =
    !reducedMotion && kills > 0 && tail < 0.87 && (!end || endOnKill)
  const turn = death || endOnKill ? kills - 1 : kills
  const boss = active && (turn + 1) % 10 === 0
  const foe = boss
    ? bossAt(seed, Math.floor(turn / 10), baseId)
    : -((turn % 3) + 1)
  const phase = (ms % 60000) / 1000
  let attack = 'idle',
    p = 0
  if (active && !reducedMotion && (!end || death)) {
    if (death || phase >= 58.8) {
      attack = 'finisher'
      p = death ? 1.2 + tail : phase - 58.8
    } else {
      const slot = Math.floor(phase / 7)
      p = phase - slot * 7
      if (slot === 0 && kills) p -= 1.2
      if (p >= 0 && p < 2.8 && slot < 8)
        attack = ['dash', 'block', 'cast', 'counter'][slot % 4]
    }
  }
  const fin = attack === 'finisher',
    counter = attack === 'counter',
    dash = attack === 'dash' || fin || counter
  const strike = fin ? 1.2 : counter ? 1.58 : 0.9
  const travel = dash
    ? smooth((p - strike + 0.74) / 0.62) *
      (1 - smooth((p - strike - 0.24) / 0.58))
    : 0
  const swing = dash
    ? smooth((p - strike + 0.2) / 0.26) *
      (1 - smooth((p - strike - 0.23) / 0.39))
    : 0
  const wind = dash
    ? smooth((p - strike + 0.72) / 0.45) *
      (1 - smooth((p - strike + 0.24) / 0.18))
    : 0
  const hitTime = attack === 'cast' ? p - 1.25 : dash ? p - strike : -1
  const recoil =
    hitTime < 0 || hitTime > 0.52
      ? 0
      : Math.sin((Math.PI * hitTime) / 0.52) * (1 - hitTime / 0.66)
  const incoming = attack === 'block' || counter
  return {
    active,
    end,
    ms,
    kills,
    total: Number.isFinite(total) ? total : null,
    turn,
    foe,
    boss,
    actor: appearanceId ?? baseId,
    hp: endOnKill || death ? 0 : 100 - (phase / 60) * 100,
    attack,
    p,
    strike,
    travel,
    swing,
    wind,
    hitTime,
    recoil,
    incoming,
    death: death ? unit(tail / 0.74) : endOnKill ? 1 : 0,
    quiet: reducedMotion,
  }
}

// Auto is visual only. Sample actual rAF cadence, independent of the host timer.
export const tiers = [
  { name: 'low', scale: 1.25, blur: 0 },
  { name: 'balanced', scale: 1.5, blur: 0.5 },
  { name: 'high', scale: 2, blur: 1 },
]

export function autoQuality() {
  let level = 2, previous, slow = 0, fast = 0, holdUntil = 0
  const intervals = []
  function reset() {
    previous = undefined
    slow = fast = intervals.length = 0
  }
  return {
    get current() { return tiers[level] },
    reset,
    sample(now) {
      const delta = now - previous
      previous = now
      if (!(delta > 0 && delta < 500) || now < holdUntil) return false
      intervals.push(delta)
      if (intervals.length < 16) return false
      intervals.sort((a, b) => a - b)
      const median = intervals[8]
      intervals.length = 0
      slow = median > 25 ? slow + 1 : 0
      fast = median < 19 ? fast + 1 : 0
      let next = level
      if (slow >= 2 && level > 0) next = median > 45 ? 0 : level - 1
      if (fast >= 10 && level < 2) next = level + 1
      if (next === level) return false
      // Following recovery require a much longer stable interval before
      // increasing again. Never alternate on individual frame spikes.
      holdUntil = now + (next > level ? 15000 : 8000)
      level = next
      reset()
      return true
    },
  }
}

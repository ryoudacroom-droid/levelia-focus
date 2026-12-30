import rigs from './rig-data.mjs'

// The skin catalog remains independent of starter combat. No stats or timers live here.
const styles = new Map([
  ['azure_sentinel', { id: 'knight-male', move: 'lion', color: '#71caff', melee: true }],
  ['female_guardian', { id: 'knight-female', move: 'sun', color: '#ffae32', melee: true }],
  ['hooded_mage', { id: 'hunter-male', move: 'arrow', color: '#55ffab' }],
  ['female_scholar', { id: 'hunter-female', move: 'falcon', color: '#ffb337' }],
  ['arcane_mage', { id: 'mage-male', move: 'arcane', color: '#9861ff' }],
  ['female_sage', { id: 'mage-female', move: 'moon', color: '#17e6bc' }],
])

export const combatStyle = id => styles.get(id)

export function bindParts(model, id) {
  const style = combatStyle(id)
  if (!style) return model
  const [count, data] = rigs[style.id]
  if (count * 9 !== model.p.length) throw Error('Character and rig do not match')
  const groups = new Uint8Array(count)
  let n = 0, shift = 0, start = 0
  for (const byte of atob(data)) {
    const value = byte.charCodeAt(0)
    n |= (value & 127) << shift
    if (value & 128) { shift += 7; continue }
    const end = start + (n >>> 3)
    groups.fill(n & 7, start, end)
    start = end
    n = shift = 0
  }
  if (start !== count) throw Error('Invalid part map')
  return { ...model, groups, move: style.move }
}

// The animation clock and hit instant come exclusively from battleFrame.
export function attackPhase(frame, enemy = false) {
  if (enemy) return frame.incoming ? (frame.p - 0.07) / 0.71 : null
  if (frame.attack === 'idle') return null
  if (frame.attack === 'block') return (frame.p - 0.78) / 0.67
  return 1 + frame.hitTime / (frame.attack === 'cast' ? 0.82 : 0.54)
}

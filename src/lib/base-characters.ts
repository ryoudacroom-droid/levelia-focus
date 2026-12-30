/** Use these as presentation IDs. Keep persistent ownership and account IDs separate. */
export const baseCharacters = [
  { id: 'knight-male',   role: 'knight', gender: 'male',   ar: 'فارس', en: 'Male Knight', stem: 'Levelia-Male-Lion-Knight' },
  { id: 'knight-female', role: 'knight', gender: 'female', ar: 'فارسة', en: 'Female Knight', stem: 'SunKnight' },
  { id: 'hunter-male',   role: 'hunter', gender: 'male',   ar: 'صياد', en: 'Male Hunter', stem: 'Levelia-Forest-Hunter' },
  { id: 'hunter-female', role: 'hunter', gender: 'female', ar: 'صيادة', en: 'Female Hunter', stem: 'Falconer' },
  { id: 'mage-male',     role: 'mage',   gender: 'male',   ar: 'ساحر', en: 'Male Mage', stem: 'Levelia-Male-Wizard' },
  { id: 'mage-female',   role: 'mage',   gender: 'female', ar: 'ساحرة', en: 'Female Mage', stem: 'Female_Witch' },
] as const

export type BaseCharacter = (typeof baseCharacters)[number]
export type BaseCharacterId = BaseCharacter['id']

export function getBaseCharacter(id: unknown, legacy: ReadonlyMap<string, BaseCharacterId> = new Map()) {
  if (typeof id !== 'string') return undefined
  return baseCharacters.find(hero => hero.id === id)
    ?? baseCharacters.find(hero => hero.id === legacy.get(id))
}

export function characterFiles(hero: BaseCharacter, prefix = '') {
  const base = prefix.replace(/\/$/, '') + '/characters/v2/' + hero.stem
  return { model: base + '.glb', poster: base + '.webp' }
}

export const characterBoostEnabled = false
export const boostCopy = {
  ar: { label: 'تعزيز الشخصية', badge: 'قريبًا', message: 'هتقدر تفعّل هالة شخصيتك في تحديث جاي.', close: 'تمام' },
  en: { label: 'Character Boost', badge: 'Soon', message: 'You’ll be able to activate your character’s aura in a future update.', close: 'Got it' },
} as const

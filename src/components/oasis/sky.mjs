// Appearance preferences are local to this browser. No game store is needed.
export const preferenceKey = 'levelia.ui.oasis.sky.v1'
export const labels = {
  auto: 'تلقائي',
  dawn: 'الشروق',
  day: 'النهار',
  dusk: 'الغروب',
  night: 'الليل',
}
export function sceneFor(choice, localTime = new Date()) {
  if (choice !== 'auto' && Object.hasOwn(labels, choice)) return choice
  const hour = localTime.getHours()
  if (hour < 5 || hour >= 19) return 'night'
  if (hour < 8) return 'dawn'
  return hour < 17 ? 'day' : 'dusk'
}
export function preference(value) {
  return Object.hasOwn(labels, value) ? value : 'auto'
}
export function readChoice() {
  try {
    return preference(localStorage.getItem(preferenceKey))
  } catch {
    return 'auto'
  }
}
export function writeChoice(value) {
  try {
    localStorage.setItem(preferenceKey, preference(value))
    return true
  } catch {
    return false
  }
}

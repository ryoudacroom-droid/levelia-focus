export type HeroId =
  | 'azure_sentinel'
  | 'arcane_mage'
  | 'hooded_mage'
  | 'female_scholar'
  | 'female_guardian'
  | 'female_sage'
export const bases: readonly HeroId[]
export function roster<T>(
  visibleItems: readonly T[],
  appearanceKey: (item: T) => string,
): { basic: T[]; skins: T[] }
export interface ViewSnapshot {
  readonly baseId: HeroId | undefined
  readonly appearanceId?: string
  readonly status: 'idle' | 'running' | 'paused' | 'break' | 'finished'
  readonly elapsedMs: number
  readonly durationMs?: number
  readonly sessionVisualSeed: string | number
  readonly outroMs?: number
}
export function connectOasis(options: {
  canvas: HTMLCanvasElement
  readSnapshot: () => ViewSnapshot
  onFrame?: (labels: {active: boolean; foe: HeroId | number; boss: boolean; kills: number; total: number | null; hp: number}) => void
  readMotion?: () => boolean
  loadModel?: (
    appearanceId: string,
  ) => Promise<ArrayBuffer | { p: Float32Array; t: Uint32Array }>
  customPortrait?: (
    appearanceId: string,
    pose: number,
  ) => CanvasImageSource | undefined
  onError?: (err: unknown, appearanceId?: string) => void
}): {
  dispose: () => void
  labels: () => {
    active: boolean
    foe: HeroId | number
    boss: boolean
    kills: number
    total: number | null
    hp: number
  }
}

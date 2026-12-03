// Types for the engine shell (B-47).
export type Tier = 'truecolor' | '256' | '16' | 'none'
export function drawsRaster(tier: Tier): boolean
export function tierOf(env: Record<string, string | undefined>, opts?: { override?: string, isColorless?: boolean }): Tier

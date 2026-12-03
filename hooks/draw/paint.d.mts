// Types for the engine shell (B-47).
import type { Cell } from './picture.mjs'
import type { Tier } from '../core/tier.mjs'
export type Painted = { ch: string, fg?: string, bg?: string, dim?: boolean }
export function paint(grid: Cell[][], tier: Tier): Painted[][]

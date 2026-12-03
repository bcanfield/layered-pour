// Types for the engine shell (B-47).
import type { PourState } from './pour.mjs'
export type PouringGlass = { id: string, seed: string, start: number, shape: string, palette: string, owner: string, heartbeat: number, sweep?: number, pour: PourState }
export type PouringFile = { name: string, version: number, glass: PouringGlass } | { name: string, version: number, skip: 'newer' | 'unreadable' }
export type SweepAction =
  | { do: 'adopt' | 'mark', name: string, version: number, glass: PouringGlass }
  | { do: 'finish', name: string, version: number, glass: PouringGlass, poured: number }
export const DEAD_MS: number
export function plan(files: PouringFile[], opts: { now: number, owner: string, holdsGlass: boolean, mine?: string }): SweepAction[]

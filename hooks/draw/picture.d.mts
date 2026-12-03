// Types for the engine shell (B-47). Colours are descriptors (B-34, B-37); only Paint reads them.
import type { Layer, Open } from '../core/pour.mjs'
export type Cell = { ch: string, fg?: object, bg?: object }
export function picture(spec: {
  layers: Layer[], open?: Open | null, shape: string, palette: string, size: 'glance' | 'full' | 'band',
  phase: 'empty' | 'pouring' | 'finishing' | 'finished', foamStep?: number, columns?: number, name?: string, archetype?: string,
}): { grid: Cell[][], label: string, dropped: boolean }

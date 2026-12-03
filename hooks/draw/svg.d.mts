// Types for the engine shell (B-47).
import type { Painted } from './paint.mjs'
export type DrawnSvg = { source: string, width: number, height: number }
export function cellsSvg(rows: Painted[][]): DrawnSvg
export function rowSvgs(drawn: { glasses: Painted[][][], board: Painted[] }, H: number): DrawnSvg[]

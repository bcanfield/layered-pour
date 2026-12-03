// Types for the engine shell (B-47): only what the shell calls so far.
import type { PourState, Layer } from './pour.mjs'
export type Card = {
  format: 'layered-pour/card', v: 1, rules: number, id: string, seed: string, poured: string,
  shape: string, palette: string, archetype: string, name: string, layers: Layer[],
}
export function idOf(startMs: number, seed12: string): string
export function cardOf(glass: { id: string, seed: string, shape: string, palette: string, archetype: string, name: string, pour: PourState }, finishedAtMs: number): Card
export function cardText(card: object): string
export function readCard(text: string): { card: Card } | { skip: 'newer' | 'unreadable' }
export function pouringOf(glass: import('./sweep.mjs').PouringGlass): string
export function readPouring(text: string): { glass: import('./sweep.mjs').PouringGlass } | { skip: 'newer' | 'unreadable' }

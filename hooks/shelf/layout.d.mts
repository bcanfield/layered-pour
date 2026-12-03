// Types for the engine shell (B-47).
import type { Card } from '../core/card.mjs'
import type { Tier } from '../core/tier.mjs'
import type { Painted } from '../draw/paint.mjs'
export const GLASS_W: number
export const SLOT: number
export type Head = { type: 'head', h: number, title: string, text: string, notes: string[], notesColour?: string, tally: string }
export type Empty = { type: 'empty', h: number, text: string }
export type Row = {
  type: 'row', h: number, H: number, ids: string[], tags: (string | null)[],
  labels: { name: string[], archetype: string }[],
  draw: () => { glasses: Painted[][][], board: Painted[] },
}
export type Block = Head | Empty | Row
export function layout(cards: Card[], o: { columns: number, tier: Tier, all?: boolean, skipped?: { newer?: number, unreadable?: number } }): { blocks: Block[], per: number }
export function mounted(blocks: { h: number }[], scroll: { offset: number, bodyRows: number }): boolean[]
export function wrap(name: string, w?: number): string[]

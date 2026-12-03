// Types for the engine shell (B-47): what live.ts uses of pour.mjs. The pure core stays JS.
export type Kind = 'read' | 'edit' | 'run' | 'fail' | 'talk'
export type Layer = [Kind, number, [number, number, number, number], ...number[]]
export type Open = { opened: number, typed: boolean, counts: [number, number, number, number], spawns: number, compacted: number, fixedStreaks: number }
export type PourState = { layers: Layer[], open: Open | null, streaks: Record<string, number> }
export type PourEvent =
  | { t: 'typed', at: number, text: string, agentId?: string }
  | { t: 'tool', at: number, tool: string, input: unknown, agentId?: string, outcome: unknown }
  | { t: 'spawn' | 'compact' | 'tick' | 'seal', at: number }
export function initial(): PourState
export function step(state: PourState, e: PourEvent): PourState
export function isTypedPrompt(e: { text: string, agentId?: string }): boolean

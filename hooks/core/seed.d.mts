// Types for the engine shell (B-47).
export type Shape = 'highball' | 'pint' | 'coupe' | 'hurricane' | 'tiki' | 'flute'
export type Family = 'tavern' | 'tropic' | 'berry' | 'orchard' | 'smoke'
export function seedOf(sessionId: string, startMs: number): Promise<string>
export function drawsOf(seed12: string): Promise<{ shape: Shape, palette: Family, adj: number, noun: number }>

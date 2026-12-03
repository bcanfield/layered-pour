import type { On } from 'claude-code'

// An in-memory disk answering `$.fs` as the engine's would: versions, compare-and-set, create-once, ENOENT.
// Shared by the plugin tests (not itself a test file).

export type Disk = {
  files: Map<string, { text: string, version: number }>
  writes: { path: string, ifVersion?: number, text: string }[]
  reads: string[]
  lists: string[]
  removes: string[]
  renames: { from: string, to: string }[]
  toasts: any[]
  /** Writes `text` at `path` as another process would, raising its version. */
  put: (path: string, text: string) => void
  /** Runs once, just before the next conditional write to a path that starts with `prefix` is judged. */
  before: (prefix: string, f: () => void) => void
}

export function disk(on: On, seed: Record<string, string> = {}, { listDelay, failRead }: { listDelay?: () => Promise<void>, failRead?: (path: string) => boolean } = {}): Disk {
  let v = 0
  const hooks: { prefix: string, f: () => void }[] = []
  const d: Disk = {
    files: new Map(), writes: [], reads: [], lists: [], removes: [], renames: [], toasts: [],
    put: (p, text) => { d.files.set(p, { text, version: ++v }) },
    before: (prefix, f) => { hooks.push({ prefix, f }) },
  }
  for (const [p, text] of Object.entries(seed)) d.put(p, text)
  const enoent = (p: string) => ({ deny: `${p} failed: ENOENT` })
  on('fs.write', (_, e) => {
    d.writes.push({ path: e.path, ifVersion: e.ifVersion, text: e.text })
    if (e.ifVersion !== undefined) {
      const i = hooks.findIndex(h => e.path.startsWith(h.prefix))
      if (i >= 0) hooks.splice(i, 1)[0]!.f()
    }
    const cur = d.files.get(e.path)
    if (e.ifVersion !== undefined && (cur?.version ?? 0) !== e.ifVersion) return { value: { isSet: false, version: cur?.version ?? 0 } } as any
    d.files.set(e.path, { text: e.text, version: ++v })
    return { value: e.ifVersion !== undefined ? { isSet: true, version: v } : undefined } as any
  })
  on('fs.read', (_, e) => {
    d.reads.push(e.path)
    const f = d.files.get(e.path)
    if (failRead?.(e.path)) return { deny: `${e.path} failed: EACCES` }
    return f ? { value: f.text } : enoent(e.path)
  })
  on('fs.stat', (_, e) => {
    const f = d.files.get(e.path)
    return (f ? { value: { kind: 'file', size: f.text.length, mtimeMs: 0, isLink: false, version: f.version } } : enoent(e.path)) as any
  })
  on('fs.remove', (_, e) => { d.removes.push(e.path); return (d.files.delete(e.path) ? { value: undefined } : enoent(e.path)) as any })
  on('fs.rename', (_, e) => {
    d.renames.push({ from: e.from, to: e.to })
    const f = d.files.get(e.from)
    if (!f) return enoent(e.from) as any
    d.files.delete(e.from)
    d.files.set(e.to, { text: f.text, version: ++v })
    return { value: undefined } as any
  })
  on('fs.list', async (_, e) => {
    d.lists.push(e.path)
    if (listDelay) await listDelay()
    const dir = e.path.replace(/\/$/, '') + '/'
    const paths = [...d.files.keys()].filter(p => p.startsWith(dir))
    if (paths.length === 0) return enoent(e.path)
    const names = paths.filter(p => !p.slice(dir.length).includes('/'))
    return { value: names.map(p => ({ name: p.slice(dir.length), kind: 'file', size: d.files.get(p)!.text.length, mtimeMs: 0, isLink: false })) } as any
  })
  on('ui.toast', (_, e) => { d.toasts.push(e); return { value: undefined } })
  return d
}

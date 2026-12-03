// The sweep planner (spec §16.5, R-12, R-13): which pouring files to adopt, mark or finish. Pure.
//
// In: the files a sweep read of `pouring/`, each `{ name, version, glass }` (as `readPouring` gives the glass)
// or `{ name, version, skip }`; and `{ now, owner, holdsGlass, mine? }`: the time, this session's id,
// whether module memory already holds a glass, and the id of the glass Live is pouring (never planned).
// Out: actions for Disk and Live to carry out, in file order:
//   { do: 'adopt',  name, version, glass }            hot reload: keep pouring this file
//   { do: 'mark',   name, version, glass }            glass carries `sweep: now`; write it with ifVersion
//   { do: 'finish', name, version, glass, poured }    seal, classify, name, card at `poured`, delete
//
// Unreadable and newer files are never touched.

/** An own file is a hot reload's only while its heartbeat is under this old (R-12). */
export const ADOPT_MS = 90_000
/** A file whose heartbeat is older than this gets a mark. */
export const MARK_MS = 10 * 60_000
/** A mark this old means a dead owner. */
export const DEAD_MS = 3 * 60_000

export function plan(files, { now, owner, holdsGlass, mine }) {
  const out = []
  const readable = files.filter(f => f.glass && f.glass.id !== mine)
  const fresh = f => f.glass.owner === owner && now - f.glass.heartbeat < ADOPT_MS
  // the freshest own file is adopted, when memory holds no glass yet
  const adopt = holdsGlass ? null : readable.filter(fresh).sort((a, b) => b.glass.heartbeat - a.glass.heartbeat)[0] ?? null
  for (const f of readable) {
    const { name, version, glass } = f
    if (f === adopt) out.push({ do: 'adopt', name, version, glass })
    else if (glass.sweep !== undefined && now - glass.sweep >= DEAD_MS) out.push({ do: 'finish', name, version, glass, poured: glass.heartbeat })
    else if (glass.owner === owner && !fresh(f)) out.push({ do: 'finish', name, version, glass, poured: glass.heartbeat })
    else if (glass.sweep === undefined && now - glass.heartbeat > MARK_MS) out.push({ do: 'mark', name, version, glass: { ...glass, sweep: now } })
  }
  return out
}

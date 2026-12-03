// The Disk module (plan.md; spec §8, §16.1, §16.4, §17 "Reading", R-11): the one adapter over `$.fs` and `$.env`.
//
//   root($)          `<config>/layered-pour`, `<config>` being $CLAUDE_CONFIG_DIR, else $HOME/.claude
//   createCard       `cards/<id>.json`, created once with `ifVersion: 0`; a second create is already done
//   takenNames       every card's name, read the way /shelf reads: list `cards/`, then the memory cache,
//                    then `shelf-index.json`, and only then the file. Never rewrites the index.
//   readShelf        the shelf (§17 "Reading"): readable cards and the count skipped as newer or unreadable,
//                    from the same cache, index and files; rewrites the index (tmp/, then rename) when it changed
//
//   writePouring     `pouring/<id>.json`, always compare-and-set (§16.3): the version that stands, or null on a miss
//   readPouringFile  one pouring file with the version it stands at (stat, then read), or null when gone
//   listPouring      every `.json` in `pouring/`, read (the sweep's input, §16.5)
//   removePouring    removes a pouring file; with a version, only while it stands at it
//
import type { EngineInterface } from 'claude-code'
import { cardText, readCard, pouringOf, readPouring, type Card } from './core/card.mjs'
import type { PouringFile, PouringGlass } from './core/sweep.mjs'

type $ = EngineInterface

/** The mod's folder (§16.1). Literal variable names (§2). Windows without $HOME: $USERPROFILE (B-95). */
export async function root($: $): Promise<string> {
  const home = (await $.env.get('HOME')) || (await $.env.get('USERPROFILE'))
  const config = (await $.env.get('CLAUDE_CONFIG_DIR')) || `${home}/.claude`
  return `${config.replace(/\/+$/, '')}/layered-pour`
}

/** Card texts by path, kept for the module's life: only text that parses as a card (R-11). */
const cache = new Map<string, string>()

/** Creates the card's file once (§16.4, R-11): `'exists'` when a create already landed. */
export async function createCard($: $, card: { id: string }): Promise<'created' | 'exists'> {
  const path = `${await root($)}/cards/${card.id}.json`
  const text = cardText(card)
  const { isSet } = await $.fs.write(path, text, { ifVersion: 0 })
  if (isSet) cache.set(path, text)
  return isSet ? 'created' : 'exists'
}

/** The index's cards, or none when it is missing, unreadable or foreign (§17). */
async function indexOf($: $, dir: string): Promise<Record<string, string>> {
  try {
    const ix = JSON.parse(await $.fs.read(`${dir}/shelf-index.json`))
    return ix && ix.v === 1 && ix.cards && typeof ix.cards === 'object' ? ix.cards : {}
  } catch {
    return {}
  }
}

type CardFile = { name: string, text: string, read: ReturnType<typeof readCard> }

/** Index text only when it parses as a card (§17 "Reading"); anything else sends the reader to the file. */
function cardIn(index: Record<string, string>, name: string): string | undefined {
  const text = index[name]
  return typeof text === 'string' && 'card' in readCard(text) ? text : undefined
}

/**
 * Every `.json` in `cards/` with its text: memory, then the index, then the file. A file that can't be read
 * is still listed, as unreadable (§17's count). None when the folder is missing.
 */
async function cardFiles($: $, dir: string): Promise<{ files: CardFile[], index: Record<string, string> | null }> {
  let entries: { name: string, kind: string }[]
  try {
    entries = await $.fs.list(`${dir}/cards`)
  } catch {
    return { files: [], index: null }
  }
  let index: Record<string, string> | null = null
  const files: CardFile[] = []
  for (const { name, kind } of entries) {
    if (kind !== 'file' || !name.endsWith('.json')) continue
    const path = `${dir}/cards/${name}`
    let text = cache.get(path)
    if (text === undefined) {
      index ??= await indexOf($, dir)
      text = cardIn(index, name) ?? await $.fs.read(path).catch(() => undefined)
    }
    if (text === undefined) {
      files.push({ name, text: '', read: { skip: 'unreadable' } })
      continue
    }
    const read = readCard(text)
    if ('card' in read) cache.set(path, text)
    files.push({ name, text, read })
  }
  return { files, index }
}

/** A newer mod's card still holds its name, when it carries one as a string (§8: every card in `cards/`). */
function newerName(text: string): string[] {
  try {
    const { name } = JSON.parse(text)
    return typeof name === 'string' ? [name] : []
  } catch {
    return []
  }
}

/** The names on every card in `cards/` (§8): readable cards, and newer mods' cards. */
export async function takenNames($: $): Promise<Set<string>> {
  const { files } = await cardFiles($, await root($))
  return new Set(files.flatMap(f => ('card' in f.read ? [f.read.card.name] : f.read.skip === 'newer' ? newerName(f.text) : [])))
}

export type Shelf = { cards: Card[], skipped: { newer: number, unreadable: number } }

/**
 * The shelf (§17 "Reading"): every readable card, and the files skipped as newer or unreadable. The index is
 * rewritten (`tmp/`, then rename) only when it no longer holds exactly the parseable cards' texts.
 */
export async function readShelf($: $): Promise<Shelf> {
  const dir = await root($)
  const { files, index: seen } = await cardFiles($, dir)
  const shelf: Shelf = { cards: [], skipped: { newer: 0, unreadable: 0 } }
  const want: Record<string, string> = {}
  for (const { name, text, read } of files) {
    if ('card' in read) {
      shelf.cards.push(read.card)
      want[name] = text
    } else shelf.skipped[read.skip]++
  }
  const index = seen ?? await indexOf($, dir)
  const same = Object.keys(index).length === Object.keys(want).length && Object.entries(want).every(([k, t]) => index[k] === t)
  if (!same) {
    try {
      await $.fs.write(`${dir}/tmp/shelf-index.json`, JSON.stringify({ v: 1, cards: want }))
      await $.fs.rename(`${dir}/tmp/shelf-index.json`, `${dir}/shelf-index.json`)
    } catch {
      // the index is only a cache: the next open tries again
    }
  }
  return shelf
}

async function pouringPath($: $, id: string): Promise<string> {
  return `${await root($)}/pouring/${id}.json`
}

/** Writes the glass's pouring file only while it stands at `version` (0: only while absent). */
export async function writePouring($: $, glass: PouringGlass, version: number): Promise<number | null> {
  const r = await $.fs.write(await pouringPath($, glass.id), pouringOf(glass), { ifVersion: version })
  return r.isSet ? r.version : null
}

/** A pouring file read by name, with the version it stood at when read; null when it is gone. */
async function readNamed($: $, dir: string, name: string): Promise<PouringFile | null> {
  try {
    const { version } = await $.fs.stat(`${dir}/${name}`)
    const r = readPouring(await $.fs.read(`${dir}/${name}`))
    return 'glass' in r ? { name, version: version ?? 0, glass: r.glass } : { name, version: version ?? 0, skip: r.skip }
  } catch {
    return null
  }
}

export async function readPouringFile($: $, id: string): Promise<PouringFile | null> {
  return readNamed($, `${await root($)}/pouring`, `${id}.json`)
}

/** Every pouring file, read; none when the folder is missing. */
export async function listPouring($: $): Promise<PouringFile[]> {
  const dir = `${await root($)}/pouring`
  let entries: { name: string, kind: string }[]
  try {
    entries = await $.fs.list(dir)
  } catch {
    return []
  }
  const out: PouringFile[] = []
  for (const { name, kind } of entries) {
    if (kind !== 'file' || !name.endsWith('.json')) continue
    const f = await readNamed($, dir, name)
    if (f) out.push(f)
  }
  return out
}

/** Removes a pouring file; with `version`, only while it stands there. A missing file is already removed. */
export async function removePouring($: $, id: string, version?: number): Promise<void> {
  const path = await pouringPath($, id)
  try {
    if (version === undefined) await $.fs.remove(path)
    else await $.fs.remove(path, { ifVersion: version })
  } catch {
    // gone already
  }
}

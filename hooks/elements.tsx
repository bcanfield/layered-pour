// The elements adapter (plan.md, §12.2): painted cells -> an element tree. It never touches `$`
// (B-2): the caller hands it the resolved element table.
//
//   truecolor, 256  one `Raster`: each '#rrggbb' as 0x00RRGGBB, an absent colour as the terminal's default
//   16, none        `Text` runs, one per stretch of equal colours, with color / backgroundColor / dimColor
//
//   mono            the desktop's beside glass (§13): Text in a `mono` Box, each glyph in its own `width={1}` Box,
//                   since the desktop's face may lack half blocks and an unboxed glyph would shift its row
//   svg             off the terminal (§13, §17): one `Svg` of the same cells, 8×16 px each (draw/svg.mjs)
//
// The seat picks the way (`via`); a BesidePrompt cell refuses Raster and Svg, so it asks for runs or mono.

import type { Painted } from './draw/paint.mjs'
import { drawsRaster, type Tier } from './core/tier.mjs'
import { cellsSvg } from './draw/svg.mjs'

const DEFAULT = 0x01000000
const word = (hex: string | undefined) => (hex ? parseInt(hex.slice(1), 16) : DEFAULT)

function toBase64(bytes: Uint8Array): string {
  const native = (bytes as Uint8Array & { toBase64?: () => string }).toBase64
  if (native) return native.call(bytes)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!)
  return btoa(bin)
}

/** RasterProps for a painted grid; short rows are padded with blank default cells. */
export function rasterOf(rows: Painted[][], key: string) {
  const columns = Math.max(1, ...rows.map(r => r.length))
  const words = new Uint32Array(columns * rows.length * 3)
  rows.forEach((row, y) => {
    for (let x = 0; x < columns; x++) {
      const c = row[x], i = (y * columns + x) * 3
      words[i] = (c?.ch ?? ' ').codePointAt(0)!
      words[i + 1] = word(c?.fg)
      words[i + 2] = word(c?.bg)
    }
  })
  return { key, columns, rows: rows.length, cells: toBase64(new Uint8Array(words.buffer)) }
}

/** Consecutive cells of one colour as one run. */
function runsOf(row: Painted[]) {
  const runs: Painted[] = []
  for (const c of row) {
    const last = runs[runs.length - 1]
    if (last && last.fg === c.fg && last.bg === c.bg && !!last.dim === !!c.dim) last.ch += c.ch
    else runs.push({ ...c })
  }
  return runs
}

type Els = { Box: any, Text: any, Raster?: any, Svg?: any }
export type Via = 'raster' | 'runs' | 'mono' | 'svg'

/**
 * The painted grid as one element, drawn the way the seat asks (`via`): a Raster only in truecolor and 256
 * (§12.2), an Svg only where the table has one; otherwise Text runs.
 */
export function cellsElement(els: Els, rows: Painted[][], tier: Tier, { key, via, alt = 'Layered Pour glass' }: { key: string, via: Via, alt?: string }) {
  const { Box, Text, Raster, Svg } = els
  if (via === 'raster' && Raster && drawsRaster(tier)) return <Raster {...rasterOf(rows, key)} />
  if (via === 'svg' && Svg) return svgElement(Svg, cellsSvg(rows), key, alt)
  if (via === 'mono') {
    return (
      <Box mono flexDirection="column">
        {rows.map(row => (
          <Box flexDirection="row">
            {row.map(c => <Box width={1}><Text color={c.fg} backgroundColor={c.bg} dimColor={c.dim}>{c.ch}</Text></Box>)}
          </Box>
        ))}
      </Box>
    )
  }
  return (
    <Box flexDirection="column">
      {rows.map(row => (
        <Box flexDirection="row">
          {runsOf(row).map(r => <Text color={r.fg} backgroundColor={r.bg} dimColor={r.dim} wrap="truncate">{r.ch}</Text>)}
        </Box>
      ))}
    </Box>
  )
}

/** An Svg element for a drawn SVG, at its own CSS size. */
export function svgElement(Svg: any, s: { source: string, width: number, height: number }, key: string, alt: string) {
  return <Svg key={key} source={s.source} alt={alt} width={s.width} height={s.height} />
}

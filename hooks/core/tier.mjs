// §12.1 Picking the colour tier (terminal only). Ported from tier() in prototype/colour-tier's
// colour-probe/hooks/register.tsx, plus the isColorless check and the /pour colors override.

/** @typedef {'truecolor' | '256' | '16' | 'none'} Tier */

/** The tiers `/pour colors` can pin; anything else (`auto`, absent, unknown) means detect. */
export const TIERS = Object.freeze(['truecolor', '256', '16', 'none'])

/** Whether a tier draws blocks (Raster, the shelf's ▀ plank): truecolor and 256 (§12.2). */
export const drawsRaster = tier => tier === 'truecolor' || tier === '256'

/**
 * The tier to draw in. First match wins: the override, then none, then truecolor (256 when tmux clamps it), then
 * 256, else 16.
 * @param {Record<string, string | undefined>} env
 * @param {{ override?: string, isColorless?: boolean }} [opts]
 * @returns {Tier}
 */
export function tierOf(env, { override, isColorless } = {}) {
  if (override && TIERS.includes(override)) return /** @type {Tier} */ (override)
  if (isColorless || env.NO_COLOR || env.FORCE_COLOR === '0' || env.TERM === 'dumb') return 'none'
  const clamped = !!env.TMUX && !env.CLAUDE_CODE_TMUX_TRUECOLOR
  const truecolor = env.FORCE_COLOR === '3' || /^(truecolor|24bit)$/i.test(env.COLORTERM ?? '') ||
    /^(xterm-kitty|xterm-ghostty|wezterm|alacritty)$/.test(env.TERM ?? '') ||
    /^(iTerm\.app|vscode)$/.test(env.TERM_PROGRAM ?? '')
  if (truecolor) return clamped ? '256' : 'truecolor'
  if (env.FORCE_COLOR === '2' || /256/.test(env.TERM ?? '') || env.TERM_PROGRAM === 'Apple_Terminal') return '256'
  return '16'
}

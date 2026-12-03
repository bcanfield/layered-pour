// Glass names (spec §8): "The <Adjective> <Noun>". The archetype picks the adjective table, one
// noun table is shared, and the seed's name draw (seed.mjs drawsOf) picks one word from each.
// The tables are T15's Answer verbatim. Editing words is free (names are frozen on cards);
// changing the grammar is a one-way door.

/** @type {Readonly<Record<string, readonly string[]>>} */
export const ADJECTIVES = {
  'neat': ['Quiet', 'Candid', 'Thoughtful', 'Gentle', 'Chatty', 'Mellow', 'Earnest', 'Unhurried',
    'Musing', 'Pensive', 'Curious', 'Wistful', 'Frank', 'Lucid', 'Plain', 'Breezy', 'Leisurely',
    'Courteous', 'Talkative', 'Sincere', 'Genial', 'Easygoing', 'Reflective', 'Tranquil'],
  'splash': ['Brief', 'Little', 'Tiny', 'Fleeting', 'Passing', 'Small', 'Slight', 'Light', 'Dainty',
    'Wee', 'Modest', 'Humble', 'Spare', 'Petite', 'Momentary', 'Faint', 'Scant', 'Trim', 'Pocket',
    'Minor', 'Short', 'Thin', 'Shy', 'Glancing'],
  'shooter': ['Quick', 'Brisk', 'Swift', 'Snappy', 'Rapid', 'Sharp', 'Zippy', 'Speedy', 'Zesty',
    'Prompt', 'Fast', 'Nippy', 'Lively', 'Punchy', 'Spry', 'Instant', 'Racing', 'Flying', 'Darting',
    'Keen', 'Agile', 'Jaunty', 'Ready', 'Express'],
  'murky': ['Stormy', 'Cloudy', 'Foggy', 'Misty', 'Muddy', 'Squally', 'Choppy', 'Rainy', 'Gusty',
    'Overcast', 'Drizzly', 'Brackish', 'Weathered', 'Hazy', 'Tangled', 'Knotty', 'Bumpy', 'Rocky',
    'Rugged', 'Tousled', 'Windswept', 'Gritty', 'Thorny', 'Blustery'],
  'long pour': ['Patient', 'Endless', 'Steadfast', 'Tireless', 'Enduring', 'Sprawling', 'Epic',
    'Grand', 'Vast', 'Mighty', 'Seasoned', 'Devoted', 'Dogged', 'Stalwart', 'Relentless', 'Ample',
    'Generous', 'Towering', 'Lengthy', 'Winding', 'Unbroken', 'Boundless', 'Lasting', 'Faithful'],
  'sunrise': ['Rising', 'Dawning', 'Golden', 'Bright', 'Early', 'Waking', 'Climbing', 'Ascending',
    'Kindling', 'Blooming', 'Budding', 'Warming', 'Glowing', 'Radiant', 'Hopeful', 'Gleaming',
    'Unfolding', 'Lifting', 'Soaring', 'Morning', 'Amber', 'Rosy', 'Blushing', 'Awakening'],
  'pousse-café': ['Striped', 'Banded', 'Motley', 'Patchwork', 'Ribboned', 'Woven', 'Tartan', 'Plaid',
    'Mosaic', 'Marbled', 'Brindled', 'Dappled', 'Speckled', 'Variegated', 'Harlequin', 'Rainbow',
    'Prismatic', 'Painted', 'Quilted', 'Tiered', 'Ringed', 'Assorted', 'Spangled', 'Juggling'],
  'highball': ['Steady', 'Focused', 'Pure', 'Constant', 'True', 'Loyal', 'Direct', 'Unswerving',
    'Resolute', 'Purposeful', 'Attentive', 'Measured', 'Clean', 'Solid', 'Dedicated', 'Singular',
    'Unwavering', 'Sterling', 'Single', 'Absorbed', 'Wholehearted', 'Diligent', 'Determined', 'Upright'],
  'black & tan': ['Twin', 'Paired', 'Doubled', 'Dual', 'Mingled', 'Blended', 'Braided', 'Twined',
    'Entwined', 'Balanced', 'Matched', 'Harmonious', 'Interlaced', 'Interwoven', 'Mixed', 'Mirrored',
    'Kindred', 'Tandem', 'Twofold', 'Tawny', 'Bronzed', 'Russet', 'Chestnut', 'Mahogany'],
}

/** @type {readonly string[]} */
export const NOUNS = ['Lantern', 'Compass', 'Lighthouse', 'Anchor', 'Meridian', 'Comet', 'Lagoon',
  'Canyon', 'Meadow', 'Ferry', 'Kettle', 'Hearth', 'Cellar', 'Junction', 'Tide', 'Ember', 'Willow',
  'Heron', 'Otter', 'Fox', 'Badger', 'Sparrow', 'Finch', 'Owl', 'Falcon', 'Barrel', 'Cask',
  'Decanter', 'Carafe', 'Coaster', 'Saucer', 'Alcove', 'Veranda', 'Porch', 'Attic', 'Lodge',
  'Bridge', 'Quay', 'Pier', 'Inlet', 'Ridge', 'Summit', 'Valley', 'Grove', 'Thicket', 'Prairie',
  'Delta', 'Glacier', 'Nebula', 'Eclipse', 'Equinox', 'Solstice', 'Zenith', 'Horizon', 'Waltz',
  'Ballad', 'Sonata', 'Chorus', 'Overture', 'Refrain', 'Fanfare', 'Lullaby', 'Serenade', 'Almanac']

/**
 * Mint a name from the seed's draws for an archetype, avoiding names in `taken` (those already on
 * the shelf). If the drawn name is taken, walk k = 1, 2, …: noun (noun + k) mod 64, adjective
 * (adj + floor((noun + k) / 64)) mod 24, so the adjective advances when the noun wraps. If all
 * 1,536 names are taken, the drawn name is accepted.
 * @param {{adj: number, noun: number}} draws @param {string} archetype
 * @param {{has(name: string): boolean}} [taken] @returns {string}
 */
export function mint({ adj, noun }, archetype, taken = new Set()) {
  const A = ADJECTIVES[archetype], N = NOUNS.length
  /** @param {number} k */
  const at = k => `The ${A[(adj + Math.floor((noun + k) / N)) % A.length]} ${NOUNS[(noun + k) % N]}`
  for (let k = 0; k < A.length * N; k++) if (!taken.has(at(k))) return at(k)
  return at(0)
}

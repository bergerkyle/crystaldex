export interface PokemonStats {
  hp: number
  attack: number
  defense: number
  specialAttack: number
  specialDefense: number
  speed: number
}

export interface PokemonListItem {
  name: string
  region: string
  frontSprite: string
  shinyPalette: {
    color1: string
    color2: string
  } | null
  types: string[]
  stats: PokemonStats
}

export interface EvolutionTarget {
  name: string
  region: string
}

export interface Evolution {
  method: 'level' | 'item' | 'trade' | 'happiness' | 'stat'
  level?: number
  item?: string
  itemName?: string
  itemDescription?: string
  condition?: string
  to: EvolutionTarget
}

export interface EvolutionSource {
  method: Evolution['method']
  level?: number
  item?: string
  itemName?: string
  itemDescription?: string
  condition?: string
  from: EvolutionTarget
}

export interface Move {
  level: number
  key: string
  name: string
  description: string
  power: number
  type: string
  category: string
  accuracy: number
  pp: number
}

export interface TmMove {
  label: string
  key: string
  name: string
  description: string
  power: number
  type: string
  category: string
  accuracy: number
  pp: number
}

export interface MoveCatalogItem {
  key: string
  name: string
  description: string
  power: number
  type: string
  category: string
  accuracy: number
  pp: number
  // Lowercased MOVE_TARGET_* suffix, e.g. 'selected', 'both_foes'.
  target: string
  // Lowercased MOVEFLAG_* suffixes, e.g. ['contact', 'punch'].
  flags: string[]
}

export interface MoveLearner {
  name: string
  region: string
  detail: string
}

export interface MoveDetailItem extends MoveCatalogItem {
  tutors?: { location: string; region: string; route: string; cost: string }[]
  learners?: {
    levelUp: MoveLearner[]
    tm: MoveLearner[]
    tutor: MoveLearner[]
    egg: MoveLearner[]
  }
}

const NEVER_MISS_MOVES = new Set([
  'SANDSTORM',
  'HAIL',
  'RAIN_DANCE',
  'SUNNY_DAY',
  'SWIFT',
  'FAINT_ATTACK',
  'VITAL_THROW',
  'SHADOW_PUNCH',
  'AERIAL_ACE',
  'MAGICAL_LEAF',
  'SHOCK_WAVE',
  'AURA_SPHERE',
])

export function moveAccuracy(move: {
  key: string
  accuracy: number
  target?: string
}): number {
  return move.target === 'field' || NEVER_MISS_MOVES.has(move.key)
    ? 0
    : move.accuracy
}

export interface ItemListItem {
  key: string
  name: string
  description: string
  iconUrl: string | null
}

export interface ItemWildHolder {
  name: string
  region: string
  rate: number
}

export interface ItemDetail extends ItemListItem {
  maps: string[]
  marts: string[]
  wildHolders: ItemWildHolder[]
}

export interface Sprites {
  front: string
  back: string
}

export interface Ability {
  name: string
  description: string
  hidden: boolean
}

export interface HeldItem {
  key: string
  name: string
  description: string
  rate: number
}

export interface ShinyPalette {
  color1: string
  color2: string
}

export type EncounterMethod =
  'grass' | 'water' | 'fishing' | 'fixed' | 'headbutt' | 'rocksmash'

// Headbutt trees: common trees use a tree set's first table, rare trees its
// second.
export type HeadbuttTree = 'common' | 'rare'

export type FishingRod = 'old' | 'good' | 'super'

export type EncounterTime = 'morn' | 'day' | 'nite'

export interface EncounterPokemon {
  name: string
  region: string
}

export interface EncounterRate {
  pokemon: EncounterPokemon
  rate: number
}

export interface RouteGrassEncounters {
  time: EncounterTime
  encounters: EncounterRate[]
}

export interface MapConnection {
  direction: 'north' | 'south' | 'west' | 'east'
  route: string
}

export interface ShrineService {
  kind: 'align' | 'typeColors' | 'shiny' | 'invert' | 'wash'
  hpType: string | null
  blessing: string | null
  legendary: boolean
  itemKey: string | null
  money: number | null
  freeIfAltered: boolean
}

export interface Shrine {
  id: string
  name: string
  region: string
  route: string
  services: ShrineService[]
}

export interface LocationInfo {
  mapUrl: string | null
  connections: MapConnection[]
  warps: string[]
  shrines: Shrine[]
}

export interface RouteEncounter {
  region: string
  route: string
  grass: RouteGrassEncounters[]
  water: EncounterRate[]
  fishing: RouteFishingEncounters[]
  fixed: EncounterRate[]
  headbutt: RouteHeadbuttEncounters[]
  rockSmash: EncounterRate[]
}

export interface RouteHeadbuttEncounters {
  tree: HeadbuttTree
  encounters: EncounterRate[]
}

export interface RouteFishingEncounters {
  rod: FishingRod
  time?: EncounterTime
  encounters: EncounterRate[]
}

export interface PokemonEncounter {
  region: string
  route: string
  method: EncounterMethod
  rate: number
  time?: EncounterTime
  rod?: FishingRod
  tree?: HeadbuttTree
}

export interface PokemonDetail {
  name: string
  region: string
  types: string[]
  stats: PokemonStats
  sourceComparison: {
    statDiffs: Partial<Record<keyof PokemonStats, number>>
    sourceTypes: string[] | null
  } | null
  evolutions: Evolution[]
  evolutionSources: EvolutionSource[]
  moves: Move[]
  eggMoves: Omit<TmMove, 'label'>[]
  tmMoves: TmMove[]
  sprites: Sprites
  shinyPalette: ShinyPalette | null
  abilities: Ability[]
  heldItems: HeldItem[]
  encounters: PokemonEncounter[]
}

// Display order and colors requested for the stat bars.
export const STAT_DISPLAY: {
  key: keyof PokemonStats
  label: string
  color: string
}[] = [
  { key: 'hp', label: 'HP', color: '#e53935' }, // red
  { key: 'attack', label: 'Attack', color: '#fb8c00' }, // orange
  { key: 'defense', label: 'Defense', color: '#1e88e5' }, // blue
  { key: 'specialAttack', label: 'Special Attack', color: '#8e24aa' }, // purple
  { key: 'specialDefense', label: 'Special Defense', color: '#43a047' }, // green
  { key: 'speed', label: 'Speed', color: '#fbc02d' }, // yellow
]

// Highest possible base stat, used to scale the bar widths.
export const MAX_STAT = 255

// Alternate-form regional variants (in the `alt` folder) are stored as the
// base species name prefixed with a single letter.
const REGIONAL_FORMS: Record<string, string> = {
  a: 'Alolan',
  g: 'Galarian',
  h: 'Hisuian',
}

export function formatName(
  raw: string,
  region?: string,
  allNames?: Set<string>,
): string {
  let base = raw
  let suffix = ''
  let prefix = ''

  // Mega forms are stored as `<name><x|y|z>` (e.g. charizardx, gardevoiry).
  // Display them as "Charizard X", "Gardevoir Y", etc.
  if (region === 'mega' && /[xyz]$/i.test(base)) {
    suffix = ` ${base.slice(-1).toUpperCase()}`
    base = base.slice(0, -1)
  }

  // Regional forms live in the `alt` folder as the base species with a
  // one-letter prefix: a=Alolan, g=Galarian, h=Hisuian (e.g. `agolem` ->
  // "Alolan Golem"). Only treat it as a regional form when the un-prefixed
  // species actually exists, so unrelated alt entries stay untouched.
  if (region !== 'mega' && base.length > 1) {
    const label = REGIONAL_FORMS[base[0].toLowerCase()]
    const candidate = base.slice(1).toLowerCase()
    if (label && allNames?.has(candidate)) {
      prefix = `${label} `
      base = base.slice(1)
    }
  }

  return (
    prefix +
    base
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (char) => char.toUpperCase()) +
    suffix
  )
}

// Turn an ALL_CAPS constant like HOENNITE_X or QUICK_ATTACK into "Hoennite X".
export function formatConstant(raw: string): string {
  return raw
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

export function formatLocation(raw: string): string {
  return raw
    .split('_')
    .filter(Boolean)
    .map((segment) => {
      if (/^\d+[a-z]$/i.test(segment)) return segment.toUpperCase()
      if (/^[A-Z]?[0-9]+[A-Z]$/i.test(segment)) return segment.toUpperCase()
      const lower = segment.toLowerCase()
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

export function formatAsmIdentifier(raw: string): string {
  const normalized = raw
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    .trim()

  if (!normalized) return ''

  return normalized
    .split(/\s+/)
    .map((segment) => {
      if (/^[A-Z0-9]+$/.test(segment)) return segment
      const lower = segment.toLowerCase()
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

export function formatEncounterMethod(method: EncounterMethod): string {
  if (method === 'grass') return 'Grass'
  if (method === 'water') return 'Surf'
  if (method === 'fixed') return 'Fixed'
  if (method === 'headbutt') return 'Headbutt'
  if (method === 'rocksmash') return 'Rock Smash'
  return 'Fishing'
}

export function formatHeadbuttTree(tree?: HeadbuttTree): string {
  if (tree === 'rare') return 'Rare Tree'
  if (tree === 'common') return 'Common Tree'
  return 'Any Tree'
}

export function formatFishingRod(rod?: FishingRod): string {
  if (!rod) return 'Any'
  if (rod === 'old') return 'Old Rod'
  if (rod === 'good') return 'Good Rod'
  return 'Super Rod'
}

export function formatEncounterTime(time?: EncounterTime): string {
  if (!time) return 'Any'
  if (time === 'morn') return 'Morning'
  if (time === 'nite') return 'Night'
  return 'Day'
}

const REGION_DISPLAY_ORDER = ['kanto', 'johto', 'hoenn'] as const

export type RegionGroup = (typeof REGION_DISPLAY_ORDER)[number] | 'other'

export function regionGroup(region: string): RegionGroup {
  const key = region.toLowerCase()
  return (REGION_DISPLAY_ORDER as readonly string[]).includes(key)
    ? (key as RegionGroup)
    : 'other'
}

export function regionGroupLabel(group: string): string {
  return group === 'other' ? 'Other' : formatName(group)
}

export function compareRegionOrder(left: string, right: string): number {
  const leftIndex = REGION_DISPLAY_ORDER.indexOf(
    left.toLowerCase() as (typeof REGION_DISPLAY_ORDER)[number],
  )
  const rightIndex = REGION_DISPLAY_ORDER.indexOf(
    right.toLowerCase() as (typeof REGION_DISPLAY_ORDER)[number],
  )
  const normalizedLeft = leftIndex === -1 ? Number.MAX_SAFE_INTEGER : leftIndex
  const normalizedRight =
    rightIndex === -1 ? Number.MAX_SAFE_INTEGER : rightIndex
  return normalizedLeft !== normalizedRight
    ? normalizedLeft - normalizedRight
    : left.localeCompare(right)
}

export function compareLocationOrder(left: string, right: string): number {
  return formatLocation(left).localeCompare(formatLocation(right), undefined, {
    numeric: true,
    sensitivity: 'base',
  })
}

// Display name for an evolution's item, preferring the resolved catalog name
// (e.g. "Water Stone") and falling back to a formatted constant.
export function evolutionItemName(evo: Evolution | EvolutionSource): string {
  if (!evo.item) return ''
  return evo.itemName ?? formatConstant(evo.item)
}

// Human-readable description of an evolution's trigger (without the target name).
export function evolutionMethodText(evo: Evolution): string {
  switch (evo.method) {
    case 'level':
      return `at Lv. ${evo.level}`
    case 'item':
      return `with ${evo.item ? evolutionItemName(evo) : 'an item'}`
    case 'trade':
      return evo.item
        ? `when traded holding ${evolutionItemName(evo)}`
        : 'when traded'
    case 'happiness':
      return 'with high friendship'
    case 'stat':
      return `at Lv. ${evo.level} (${evo.condition ? formatConstant(evo.condition) : ''})`
    default:
      return ''
  }
}

export function evolutionSourceMethodText(evo: EvolutionSource): string {
  return evolutionMethodText({
    method: evo.method,
    level: evo.level,
    item: evo.item,
    condition: evo.condition,
    to: evo.from,
  })
}

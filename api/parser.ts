// All GitHub fetch helpers and ASM parsing logic.

export const REPO = 'aaronjeter/CrystalShireEngine'
export const REF = 'LevelScaling'
export const BASE_STATS_DIR = 'data/pokemon/base_stats'

const MOVES_ASM_PATH = 'data/moves/moves.asm'
const MOVE_NAMES_PATH = 'data/moves/names.asm'
const MOVE_CONSTANTS_PATH = 'constants/move_constants.asm'
const MOVE_DESCRIPTIONS_PATH = 'data/moves/descriptions.asm'
const MOVE_ATTRIBUTES_PATH = 'data/moves/move_attributes.asm'
export const ITEM_CONSTANTS_PATH = 'constants/item_constants.asm'
const ITEM_NAMES_PATH = 'data/items/names.asm'
const ITEM_DESCRIPTIONS_PATH = 'data/items/descriptions.asm'
const ITEM_MARTS_PATH = 'data/items/marts.asm'
const ABILITY_CONSTANTS_PATH = 'constants/ability_constants.asm'
const ABILITY_NAMES_PATH = 'data/abilities/names.asm'
const SPECIES_ABILITIES_PATH = 'data/abilities/species_abilities.asm'
const ABILITIES_DESCRIPTIONS_PATH = 'data/abilities/descriptions.asm'
const WILD_PROBABILITIES_PATH = 'data/wild/probabilities.asm'
const WILD_GRASS_PATHS = [
  'game/data/wild/hoenn_grass.asm',
  'game/data/wild/kanto_grass.asm',
  'game/data/wild/johto_grass.asm',
] as const
const WILD_WATER_PATHS = [
  'game/data/wild/hoenn_water.asm',
  'game/data/wild/kanto_water.asm',
  'game/data/wild/johto_water.asm',
] as const
const WILD_FISH_PATH = 'game/data/wild/fish.asm'
export const MAPS_DIR = 'game/maps/'

// Region folder of a map script at game/maps/<region>/[subdirs/]X.asm, or '' when
// the script sits directly under game/maps/.
export function mapRegionFromPath(path: string): string {
  const segments = path.split('/')
  return segments.length > 3 ? (segments[2] ?? '') : ''
}

const MAPS_PATH = 'game/data/maps/maps.asm'
const TREEMONS_PATH = 'game/data/wild/treemons.asm'
const TREEMON_MAPS_PATH = 'game/data/wild/treemon_maps.asm'

export const SPRITE_BASE = `https://raw.githubusercontent.com/${REPO}/${REF}/gfx/pokemon`

// ---------------------------------------------------------------------------
// Shared interfaces
// ---------------------------------------------------------------------------

export interface PokemonStats {
  hp: number
  attack: number
  defense: number
  specialAttack: number
  specialDefense: number
  speed: number
}

export interface PokemonTypes {
  primary: string
  secondary: string
}

export interface PokemonEntry {
  name: string
  region: string
  path: string
}

export interface ShinyPalette {
  color1: string
  color2: string
}

export interface EvolutionTarget {
  name: string
  region: string
}

export interface Evolution {
  method: 'level' | 'item' | 'trade' | 'happiness' | 'stat'
  level?: number
  item?: string
  condition?: string
  to: EvolutionTarget
}

export interface Move {
  level: number
  move: string
}

export interface EvosAttacks {
  evolutions: Evolution[]
  moves: Move[]
  learnsetOf?: string
}

export interface MoveDef {
  key: string
  name: string
  description: string
  power: number
  type: string
  category: 'physical' | 'special' | 'status'
  accuracy: number
  pp: number
  // Lowercased MOVE_TARGET_* suffix, e.g. 'selected', 'both_foes'.
  target: string
  // Lowercased MOVEFLAG_* suffixes, e.g. ['contact', 'punch'].
  flags: string[]
}

export type MoveStats = Omit<
  MoveDef,
  'name' | 'key' | 'description' | 'target' | 'flags'
>

export interface MoveAttributes {
  target: string
  flags: string[]
}

export interface TmHmDef {
  move: string
  label: string
  sort: number
}

export interface AbilityDef {
  key: string
  name: string
  description: string
}

// A species' ability slots (ABILITY_* constants); null when NO_ABILITY.
export interface SpeciesAbilities {
  ability1: string | null
  ability2: string | null
  hidden: string | null
}

export interface ItemDef {
  key: string
  name: string
  description: string
}

export interface HeldItems {
  item1: string | null
  item2: string | null
}

export interface ItemScriptLocationIndex {
  mapsByItem: Map<string, string[]>
  martsByItem: Map<string, string[]>
}

export type EncounterMethod =
  'grass' | 'water' | 'fishing' | 'fixed' | 'headbutt' | 'rocksmash'

// Headbutt trees: common trees (score bad/good) use a set's first table, rare
// trees use its second table.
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

export interface WildEncounterData {
  routes: RouteEncounter[]
  pokemon: Map<string, PokemonEncounter[]>
}

export interface TreeNode {
  path: string
  type: string
  sha: string
}

let wildEncounterDataPromise: Promise<WildEncounterData> | null = null
let itemScriptLocationPromise: Promise<ItemScriptLocationIndex> | null = null
let mapSourcesPromise: Promise<MapSource[]> | null = null

export interface MapSource {
  path: string
  source: string
}

export function resetWildEncounterCache(): void {
  wildEncounterDataPromise = null
}

export function resetItemScriptLocationCache(): void {
  itemScriptLocationPromise = null
  mapSourcesPromise = null
}

// ---------------------------------------------------------------------------
// GitHub fetch helpers
// ---------------------------------------------------------------------------

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'crystaldex-pokedex',
    Accept: 'application/vnd.github+json',
  }
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`
  }
  return headers
}

// Fetch the full repo file tree. Each blob carries its git SHA, which lets us
// detect when an individual file has been edited between cache refreshes.
export async function fetchTree(): Promise<TreeNode[]> {
  const url = `https://api.github.com/repos/${REPO}/git/trees/${REF}?recursive=1`
  const res = await fetch(url, { headers: githubHeaders() })
  if (!res.ok) {
    throw new Error(`GitHub tree request failed (${res.status})`)
  }
  const data = (await res.json()) as { tree?: TreeNode[] }
  return data.tree ?? []
}

export async function fetchRaw(path: string): Promise<string> {
  const url = `https://raw.githubusercontent.com/${REPO}/${REF}/${path}`
  const res = await fetch(url, {
    headers: { 'User-Agent': 'crystaldex-pokedex' },
  })
  if (!res.ok) throw new Error(`Failed to fetch ${path} (${res.status})`)
  return res.text()
}

// Every maps/**/*.asm script, fetched once and shared by the item-location,
// fixed-encounter and trainer parsers (a sync would otherwise download the
// ~1000 map files once per parser).
export function fetchMapSources(tree?: TreeNode[]): Promise<MapSource[]> {
  if (!mapSourcesPromise) {
    mapSourcesPromise = (async () => {
      const nodes = tree ?? (await fetchTree())
      const paths = nodes
        .filter(
          (node) =>
            node.type === 'blob' &&
            node.path.startsWith(MAPS_DIR) &&
            node.path.endsWith('.asm'),
        )
        .map((node) => node.path)
      const sources: MapSource[] = []
      let next = 0
      const workers = Array.from(
        { length: Math.min(16, paths.length) },
        async () => {
          while (next < paths.length) {
            const path = paths[next++]
            sources.push({ path, source: await fetchRaw(path) })
          }
        },
      )
      await Promise.all(workers)
      return sources.sort((a, b) => a.path.localeCompare(b.path))
    })()
    mapSourcesPromise.catch(() => {
      mapSourcesPromise = null
    })
  }
  return mapSourcesPromise
}

// ---------------------------------------------------------------------------
// Tree / entry helpers
// ---------------------------------------------------------------------------

export function entriesFromTree(tree: TreeNode[]): PokemonEntry[] {
  return tree
    .filter(
      (node) =>
        node.type === 'blob' &&
        node.path.startsWith(`${BASE_STATS_DIR}/`) &&
        node.path.endsWith('.asm'),
    )
    .map((node) => {
      const relative = node.path.slice(BASE_STATS_DIR.length + 1)
      const segments = relative.split('/')
      const file = segments.pop() ?? relative
      return {
        name: file.replace(/\.asm$/, ''),
        region: segments.join('/'),
        path: node.path,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

// ---------------------------------------------------------------------------
// Base stats / type parsers
// ---------------------------------------------------------------------------

// The base stats line looks like: `db  80, 105,  65, 130,  60,  75`
// in file order: hp, attack, defense, speed, special attack, special defense.
const STAT_LINE =
  /^\s*db\s+(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/m

export function parseStats(source: string): PokemonStats | null {
  const match = source.match(STAT_LINE)
  if (!match) return null
  return {
    hp: Number(match[1]),
    attack: Number(match[2]),
    defense: Number(match[3]),
    speed: Number(match[4]),
    specialAttack: Number(match[5]),
    specialDefense: Number(match[6]),
  }
}

const TYPE_LINE = /^\s*db\s+([A-Z][A-Z_]*)\s*,\s*([A-Z][A-Z_]*)/m

function normalizeType(value: string): string {
  return value.replace(/_TYPE$/, '').toLowerCase()
}

export function parseTypes(source: string): PokemonTypes | null {
  const match = source.match(TYPE_LINE)
  if (!match) return null
  return {
    primary: normalizeType(match[1]),
    secondary: normalizeType(match[2]),
  }
}

// ---------------------------------------------------------------------------
// Evolution / learnset parsers
// ---------------------------------------------------------------------------

// Normalize a species/label into a key that matches base_stats filenames,
// e.g. "SceptileX" and "sceptilex" both become "sceptilex".
export function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function resolveTarget(
  species: string,
  entries: PokemonEntry[],
): EvolutionTarget {
  const key = normalizeKey(species)
  const entry = entries.find((e) => normalizeKey(e.name) === key)
  return entry
    ? { name: entry.name, region: entry.region }
    : { name: species.toLowerCase(), region: '' }
}

function parseEvolution(
  line: string,
  entries: PokemonEntry[],
): Evolution | null {
  const trimmed = line.trim()
  if (trimmed.startsWith(';')) return null

  let m: RegExpMatchArray | null

  if (
    (m = trimmed.match(/^dbbw\s+EVOLVE_LEVEL\s*,\s*(\d+)\s*,\s*([A-Z0-9_]+)/))
  ) {
    return {
      method: 'level',
      level: Number(m[1]),
      to: resolveTarget(m[2], entries),
    }
  }
  if (
    (m = trimmed.match(
      /^dbww\s+EVOLVE_ITEM\s*,\s*([A-Z0-9_]+)\s*,\s*([A-Z0-9_]+)/,
    ))
  ) {
    return { method: 'item', item: m[1], to: resolveTarget(m[2], entries) }
  }
  if (
    (m = trimmed.match(
      /^dbww\s+EVOLVE_TRADE\s*,\s*(-1|[A-Z0-9_]+)\s*,\s*([A-Z0-9_]+)/,
    ))
  ) {
    return {
      method: 'trade',
      item: m[1] === '-1' ? undefined : m[1],
      to: resolveTarget(m[2], entries),
    }
  }
  if (
    (m = trimmed.match(
      /^dbbw\s+EVOLVE_HAPPINESS\s*,\s*([A-Z0-9_]+)\s*,\s*([A-Z0-9_]+)/,
    ))
  ) {
    return {
      method: 'happiness',
      condition: m[1],
      to: resolveTarget(m[2], entries),
    }
  }
  if (
    (m = trimmed.match(
      /^dbbbw\s+EVOLVE_STAT\s*,\s*(\d+)\s*,\s*([A-Z0-9_]+)\s*,\s*([A-Z0-9_]+)/,
    ))
  ) {
    return {
      method: 'stat',
      level: Number(m[1]),
      condition: m[2],
      to: resolveTarget(m[3], entries),
    }
  }
  return null
}

// Split an evos_attacks_<region>.asm file into blocks keyed by normalized name.
export function parseEvosAttacksFile(
  source: string,
  entries: PokemonEntry[],
): Map<string, EvosAttacks> {
  const result = new Map<string, EvosAttacks>()
  let key: string | null = null
  let current: EvosAttacks | null = null

  for (const line of source.split('\n')) {
    const label = line.match(/^(\w+)EvosAttacks:/)
    if (label) {
      key = normalizeKey(label[1])
      current = { evolutions: [], moves: [] }
      result.set(key, current)
      continue
    }
    if (!current) continue

    const learnset = line.match(/^\s*learnset_of\s+(\w+)/)
    if (learnset) {
      current.learnsetOf = normalizeKey(learnset[1])
      continue
    }

    const move = line.match(/^\s*dbw\s+(\d+)\s*,\s*([A-Z0-9_]+)/)
    if (move) {
      current.moves.push({ level: Number(move[1]), move: move[2] })
      continue
    }

    const evo = parseEvolution(line, entries)
    if (evo) current.evolutions.push(evo)
  }

  return result
}

export function resolveLearnsetReferences(
  blocksByRegion: Map<string, Map<string, EvosAttacks>>,
): void {
  const fallback = new Map<string, EvosAttacks>()
  const regionByBlock = new Map<EvosAttacks, Map<string, EvosAttacks>>()
  for (const blocks of blocksByRegion.values()) {
    for (const [key, block] of blocks) {
      if (!fallback.has(key)) fallback.set(key, block)
      regionByBlock.set(block, blocks)
    }
  }

  const resolve = (block: EvosAttacks, visited: Set<EvosAttacks>): Move[] => {
    if (visited.has(block)) return []
    if (!block.learnsetOf) return block.moves
    visited.add(block)
    const target =
      regionByBlock.get(block)?.get(block.learnsetOf) ??
      fallback.get(block.learnsetOf)
    return target ? [...block.moves, ...resolve(target, visited)] : block.moves
  }

  const resolved = new Map<EvosAttacks, Move[]>()
  for (const blocks of blocksByRegion.values()) {
    for (const block of blocks.values()) {
      if (block.learnsetOf) resolved.set(block, resolve(block, new Set()))
    }
  }
  for (const [block, moves] of resolved) block.moves = moves
}

export async function fetchEvosAttacks(
  region: string,
  entries: PokemonEntry[],
): Promise<Map<string, EvosAttacks>> {
  const source = await fetchRaw(`data/pokemon/evos_attacks_${region}.asm`)
  return parseEvosAttacksFile(source, entries)
}

// ---------------------------------------------------------------------------
// Move catalog parsers
// ---------------------------------------------------------------------------

// A move line looks like (effect, power, type, category, accuracy, pp, chance):
//   move EFFECT_NORMAL_HIT, 40, NORMAL, PHYSICAL, 100, 35, 0   ;POUND
const MOVE_LINE =
  /^\s*move\s+\w+\s*,\s*(\d+)\s*,\s*([A-Z0-9_]+)\s*,\s*(PHYSICAL|SPECIAL|STATUS)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*\d+/

function parseMoveStats(source: string): MoveStats[] {
  const moves: MoveStats[] = []
  for (const line of source.split('\n')) {
    const m = line.match(MOVE_LINE)
    if (!m) continue
    moves.push({
      power: Number(m[1]),
      // Type constants like PSYCHIC_TYPE / CURSE_TYPE drop the _TYPE suffix.
      type:
        m[2] === 'CURSE_TYPE'
          ? 'ghost'
          : m[2].replace(/_TYPE$/, '').toLowerCase(),
      category: m[3].toLowerCase() as MoveDef['category'],
      accuracy: Number(m[4]),
      pp: Number(m[5]),
    })
  }
  return moves
}

// Ordered move id constants from move_constants.asm (drops NO_MOVE). These are
// the canonical keys referenced by learnsets and TM/HM lists, and they are
// index-aligned with moves.asm and names.asm.
function parseMoveConstants(source: string): string[] {
  const keys: string[] = []
  let started = false
  for (const line of source.split('\n')) {
    if (!started) {
      if (/^\s*const_def\b/.test(line)) started = true
      continue
    }
    if (/\bNUM_ATTACKS\b/.test(line)) break
    const m = line.match(/^\s*const\s+([A-Z0-9_]+)/)
    if (m && m[1] !== 'NO_MOVE') keys.push(m[1])
  }
  return keys
}

function parseMoveNames(source: string): string[] {
  const names: string[] = []
  for (const line of source.split('\n')) {
    const m = line.match(/^\s*li\s+"([^"]*)"/)
    if (m) names.push(m[1])
  }
  return names
}

function parseMoveDescriptions(source: string): string[] {
  const labels = [
    ...source.matchAll(/^\s*dw\s+([A-Za-z0-9_]+Description)\b/gm),
  ].map((m) => m[1])
  const textByLabel = parseDescriptionBlocks(
    source,
    /^([A-Za-z0-9_]+Description):/,
  )
  return labels.map((label) => textByLabel.get(label) ?? '')
}

// Each line looks like: `move_attr SELECTED, CONTACT, PUNCH ; FIRE_PUNCH`.
// Entries are index-aligned with move_constants.asm (no NO_MOVE entry).
function parseMoveAttributes(source: string): MoveAttributes[] {
  const attributes: MoveAttributes[] = []
  for (const line of source.split('\n')) {
    const m = line.match(/^\s*move_attr\s+([^;]*)/)
    if (!m) continue
    const [target, ...flags] = m[1]
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
    if (!target) continue
    attributes.push({
      target: target.toLowerCase(),
      flags: flags.map((flag) => flag.toLowerCase()),
    })
  }
  return attributes
}

// Move constants, stats (moves.asm), names (names.asm), descriptions
// (descriptions.asm), and attributes (move_attributes.asm) are parallel
// ordered lists.
export async function fetchMoveCatalog(): Promise<MoveDef[]> {
  const [constSource, statsSource, namesSource, descSource, attrSource] =
    await Promise.all([
      fetchRaw(MOVE_CONSTANTS_PATH),
      fetchRaw(MOVES_ASM_PATH),
      fetchRaw(MOVE_NAMES_PATH),
      fetchRaw(MOVE_DESCRIPTIONS_PATH),
      fetchRaw(MOVE_ATTRIBUTES_PATH),
    ])
  const keys = parseMoveConstants(constSource)
  const stats = parseMoveStats(statsSource)
  const names = parseMoveNames(namesSource)
  const descriptions = parseMoveDescriptions(descSource)
  const attributes = parseMoveAttributes(attrSource)
  if (
    keys.length !== stats.length ||
    stats.length !== names.length ||
    names.length !== descriptions.length ||
    descriptions.length !== attributes.length
  ) {
    console.warn(
      `Move data length mismatch: constants=${keys.length}, stats=${stats.length}, names=${names.length}, descriptions=${descriptions.length}, attributes=${attributes.length}`,
    )
  }
  const count = Math.min(
    keys.length,
    stats.length,
    names.length,
    descriptions.length,
  )
  const catalog: MoveDef[] = []
  for (let i = 0; i < count; i++) {
    catalog.push({
      key: keys[i],
      name: names[i] ?? keys[i],
      description: descriptions[i] ?? '',
      ...stats[i],
      target: attributes[i]?.target ?? 'selected',
      flags: attributes[i]?.flags ?? [],
    })
  }
  return catalog
}

// ---------------------------------------------------------------------------
// TM / HM learnset parsers
// ---------------------------------------------------------------------------

// Parse the add_tm / add_hm / add_mt list from item_constants.asm into an
// ordered mapping of move constant -> TM/HM label (tutor moves get no label).
export function parseTmHm(source: string): TmHmDef[] {
  const defs: TmHmDef[] = []
  let started = false
  let tm = 0
  let hm = 0
  let sort = 0
  const pad = (n: number) => String(n).padStart(2, '0')
  for (const line of source.split('\n')) {
    if (!started) {
      if (/^\s*DEF\s+TM01\s+EQU/.test(line)) started = true
      continue
    }
    let m: RegExpMatchArray | null
    if ((m = line.match(/^\s*add_tm\s+([A-Z0-9_]+)/))) {
      tm++
      sort++
      defs.push({ move: m[1], label: `TM${pad(tm)}`, sort })
    } else if ((m = line.match(/^\s*add_hm\s+([A-Z0-9_]+)/))) {
      hm++
      sort++
      defs.push({ move: m[1], label: `HM${pad(hm)}`, sort })
    } else if ((m = line.match(/^\s*add_mt\s+([A-Z0-9_]+)/))) {
      sort++
      defs.push({ move: m[1], label: '', sort })
    }
  }
  return defs
}

function parseProbabilityTable(source: string, label: string): number[] {
  const tableMatch = source.match(
    new RegExp(`${label}:([\\s\\S]*?)assert_table_length`, 'm'),
  )
  if (!tableMatch) {
    throw new Error(`Could not parse ${label} from wild probabilities`)
  }

  const rates: number[] = []
  let previous = 0
  for (const line of tableMatch[1].split('\n')) {
    const match = line.match(/mon_prob\s+(\d+)\s*,\s*\d+/)
    if (!match) continue
    const cumulative = Number(match[1])
    rates.push(cumulative - previous)
    previous = cumulative
  }
  return rates
}

function resolveEncounterPokemon(
  rawSpecies: string,
  entriesByKey: Map<string, PokemonEntry>,
): EncounterPokemon {
  const key = normalizeKey(rawSpecies)
  const entry = entriesByKey.get(key)
  return entry
    ? { name: entry.name, region: entry.region }
    : { name: key, region: '' }
}

function mergeEncounterRates(
  species: string[],
  rates: number[],
  entriesByKey: Map<string, PokemonEntry>,
): EncounterRate[] {
  const totals = new Map<string, EncounterRate>()
  for (let index = 0; index < Math.min(species.length, rates.length); index++) {
    const pokemon = resolveEncounterPokemon(species[index], entriesByKey)
    const key = `${pokemon.region}:${pokemon.name}`
    const existing = totals.get(key)
    if (existing) {
      existing.rate += rates[index]
      continue
    }
    totals.set(key, { pokemon, rate: rates[index] })
  }
  return [...totals.values()].sort(
    (a, b) => b.rate - a.rate || a.pokemon.name.localeCompare(b.pokemon.name),
  )
}

function wildRegionFromPath(path: string): string {
  const match = path.match(/\/([a-z0-9]+)_(grass|water)\.asm$/)
  return match?.[1] ?? ''
}

const EXCLUDED_ROUTE_TOKENS = new Set([
  'PLAYERS_HOUSE_2F',
  'PLAYERS_HOUSE_2_F',
  'TEST_ROOM',
])

export function isExcludedRouteToken(route: string): boolean {
  return EXCLUDED_ROUTE_TOKENS.has(route.toUpperCase())
}

function parseGrassWildFile(
  sourceRegion: string,
  source: string,
  grassRates: number[],
  entriesByKey: Map<string, PokemonEntry>,
): RouteEncounter[] {
  const routes: RouteEncounter[] = []
  for (const block of source.matchAll(
    /def_grass_wildmons\s+([A-Z0-9_]+)([\s\S]*?)end_grass_wildmons/g,
  )) {
    const route = block[1]
    if (isExcludedRouteToken(route)) continue
    const body = block[2]
    const slotsByTime: Record<EncounterTime, string[]> = {
      morn: [],
      day: [],
      nite: [],
    }
    let currentTime: EncounterTime | null = null

    for (const line of body.split('\n')) {
      const timeMatch = line.match(/^\s*;\s*(morn|day|nite)\b/)
      if (timeMatch) {
        currentTime = timeMatch[1] as EncounterTime
        continue
      }
      const monMatch = line.match(/^\s*dbw\s+\d+\s*,\s*([A-Z0-9_]+)/)
      if (currentTime && monMatch) {
        slotsByTime[currentTime].push(monMatch[1])
      }
    }

    routes.push({
      region: sourceRegion,
      route,
      grass: (['morn', 'day', 'nite'] as const).map((time) => ({
        time,
        encounters: mergeEncounterRates(
          slotsByTime[time],
          grassRates,
          entriesByKey,
        ),
      })),
      water: [],
      fishing: [],
      fixed: [],
      headbutt: [],
      rockSmash: [],
    })
  }
  return routes
}

function parseWaterWildFile(
  sourceRegion: string,
  source: string,
  waterRates: number[],
  entriesByKey: Map<string, PokemonEntry>,
): RouteEncounter[] {
  const routes: RouteEncounter[] = []
  for (const block of source.matchAll(
    /def_water_wildmons\s+([A-Z0-9_]+)([\s\S]*?)end_water_wildmons/g,
  )) {
    const route = block[1]
    if (isExcludedRouteToken(route)) continue
    const species = [
      ...block[2].matchAll(/^\s*dbw\s+\d+\s*,\s*([A-Z0-9_]+)/gm),
    ].map((match) => match[1])
    routes.push({
      region: sourceRegion,
      route,
      grass: [],
      water: mergeEncounterRates(species, waterRates, entriesByKey),
      fishing: [],
      fixed: [],
      headbutt: [],
      rockSmash: [],
    })
  }
  return routes
}

interface FishRodEntry {
  cumulativeRate: number
  level: number
  species: string
}

interface TimeFishEntry {
  day: { level: number; species: string }
  nite: { level: number; species: string }
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

function parseRateValue(raw: string): number {
  const match = raw.match(/(\d+)/)
  return match ? Number(match[1]) : 0
}

function parseTimeFishGroups(source: string): Map<number, TimeFishEntry> {
  const result = new Map<number, TimeFishEntry>()
  const blockMatch = source.match(/TimeFishGroups:([\s\S]*)/)
  if (!blockMatch) return result

  for (const line of blockMatch[1].split('\n')) {
    const m = line.match(
      /^\s*dbwbw\s+(\d+)\s*,\s*([A-Z0-9_]+)\s*,\s*(\d+)\s*,\s*([A-Z0-9_]+)\s*;\s*(\d+)/,
    )
    if (!m) continue
    const groupIndex = Number(m[5])
    result.set(groupIndex, {
      day: { level: Number(m[1]), species: m[2] },
      nite: { level: Number(m[3]), species: m[4] },
    })
  }

  return result
}

function parseFishRodTable(
  source: string,
  tableLabel: string,
  visited: Set<string> = new Set(),
): FishRodEntry[] {
  if (visited.has(tableLabel)) return []
  visited.add(tableLabel)

  const rows: FishRodEntry[] = []
  const blockMatch = source.match(
    new RegExp(`\\.${tableLabel}:([\\s\\S]*?)(?=\\n\\.[A-Za-z0-9_]+:|$)`),
  )
  if (!blockMatch) return rows

  for (const line of blockMatch[1].split('\n')) {
    const m = line.match(/^\s*dbbw\s+([^,]+)\s*,\s*(\d+)\s*,\s*([A-Z0-9_]+)/)
    if (!m) continue
    rows.push({
      cumulativeRate: parseRateValue(m[1]),
      level: Number(m[2]),
      species: m[3],
    })
  }

  if (rows.length > 0) return rows

  const aliasLabel = blockMatch[1].match(/^\s*\.([A-Za-z0-9_]+):/m)?.[1]
  if (!aliasLabel || aliasLabel === tableLabel) return rows
  return parseFishRodTable(source, aliasLabel, visited)
}

function slotRatesFromCumulative(entries: FishRodEntry[]): number[] {
  const rates: number[] = []
  let previous = 0
  for (const entry of entries) {
    rates.push(Math.max(0, entry.cumulativeRate - previous))
    previous = entry.cumulativeRate
  }
  return rates
}

export function mapNameToRouteToken(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/([A-Za-z])([0-9]+)/g, '$1_$2')
    .replace(/([0-9])([A-Za-z])/g, '$1_$2')
    .toUpperCase()
}

function parseFishGroups(source: string): Map<
  string,
  {
    old: FishRodEntry[]
    good: FishRodEntry[]
    super: FishRodEntry[]
  }
> {
  const groups = new Map<
    string,
    {
      old: FishRodEntry[]
      good: FishRodEntry[]
      super: FishRodEntry[]
    }
  >()

  const tableMatch = source.match(/FishGroups:([\s\S]*?)assert_table_length/m)
  if (!tableMatch) return groups

  for (const m of tableMatch[1].matchAll(
    /fishgroup\s+[^,]+,\s*\.([A-Za-z0-9_]+)_Old\s*,\s*\.([A-Za-z0-9_]+)_Good\s*,\s*\.([A-Za-z0-9_]+)_Super/g,
  )) {
    const oldLabel = m[1]
    const goodLabel = m[2]
    const superLabel = m[3]
    const key = normalizeToken(oldLabel)

    groups.set(key, {
      old: parseFishRodTable(source, `${oldLabel}_Old`),
      good: parseFishRodTable(source, `${goodLabel}_Good`),
      super: parseFishRodTable(source, `${superLabel}_Super`),
    })
  }

  return groups
}

function parseMapFishingGroups(source: string): Map<string, string> {
  const result = new Map<string, string>()
  for (const line of source.split('\n')) {
    const m = line.match(
      /^\s*map\s+([A-Za-z0-9_]+)\s*,[\s\S]*?,\s*FISHGROUP_([A-Z0-9_]+)/,
    )
    if (!m) continue
    const route = mapNameToRouteToken(m[1])
    if (isExcludedRouteToken(route)) continue
    result.set(route, m[2])
  }
  return result
}

function expandFishRodEncounters(
  rod: FishingRod,
  rodEntries: FishRodEntry[],
  timeGroups: Map<number, TimeFishEntry>,
  entriesByKey: Map<string, PokemonEntry>,
): RouteFishingEncounters[] {
  const slotRates = slotRatesFromCumulative(rodEntries)
  const byTime = new Map<EncounterTime | 'any', EncounterRate[]>()

  for (let index = 0; index < rodEntries.length; index++) {
    const entry = rodEntries[index]
    const slotRate = slotRates[index] ?? 0
    if (slotRate <= 0) continue

    if (entry.species === 'TIME_GROUP') {
      const timeGroup = timeGroups.get(entry.level)
      if (!timeGroup) continue

      const dayPokemon = resolveEncounterPokemon(
        timeGroup.day.species,
        entriesByKey,
      )
      const nitePokemon = resolveEncounterPokemon(
        timeGroup.nite.species,
        entriesByKey,
      )
      byTime.set('day', [
        ...(byTime.get('day') ?? []),
        { pokemon: dayPokemon, rate: slotRate },
      ])
      byTime.set('nite', [
        ...(byTime.get('nite') ?? []),
        { pokemon: nitePokemon, rate: slotRate },
      ])
      continue
    }

    const pokemon = resolveEncounterPokemon(entry.species, entriesByKey)
    byTime.set('any', [
      ...(byTime.get('any') ?? []),
      { pokemon, rate: slotRate },
    ])
  }

  const merged: RouteFishingEncounters[] = []
  for (const [time, rows] of byTime) {
    const totals = new Map<string, EncounterRate>()
    for (const row of rows) {
      const key = `${row.pokemon.region}:${row.pokemon.name}`
      const existing = totals.get(key)
      if (existing) {
        existing.rate += row.rate
      } else {
        totals.set(key, { pokemon: row.pokemon, rate: row.rate })
      }
    }

    merged.push({
      rod,
      time: time === 'any' ? undefined : time,
      encounters: [...totals.values()].sort(
        (a, b) =>
          b.rate - a.rate || a.pokemon.name.localeCompare(b.pokemon.name),
      ),
    })
  }

  return merged
}

interface TreeMonEntry {
  rate: number
  level: number
  species: string
}

// Parse TreeMonSet_* blocks from treemons.asm, keyed by TREEMON_SET_* suffix
// (e.g. ROUTE). Each set has a common table then a rare table, each ending in
// `db -1`; stacked labels (TreeMonSet_City: TreeMonSet_Canyon:) share data.
function parseTreeMonSets(
  source: string,
): Map<string, { common: TreeMonEntry[]; rare: TreeMonEntry[] }> {
  const result = new Map<
    string,
    { common: TreeMonEntry[]; rare: TreeMonEntry[] }
  >()
  let pendingLabels: string[] = []
  let tables: TreeMonEntry[][] = []
  let current: TreeMonEntry[] = []

  const flush = () => {
    if (pendingLabels.length > 0 && tables.length > 0) {
      const sets = { common: tables[0] ?? [], rare: tables[1] ?? [] }
      for (const label of pendingLabels) result.set(label, sets)
    }
    pendingLabels = []
    tables = []
  }

  for (const line of source.split('\n')) {
    const label = line.match(/^TreeMonSet_([A-Za-z0-9_]+):/)
    if (label) {
      if (tables.length > 0) flush()
      pendingLabels.push(label[1].toUpperCase())
      current = []
      continue
    }
    if (pendingLabels.length === 0) continue
    if (/^\s*db\s+-1\b/.test(line)) {
      tables.push(current)
      current = []
      continue
    }
    const m = line.match(/^\s*dbbw\s+(\d+)\s*,\s*(\d+)\s*,\s*([A-Z][A-Z0-9_]*)/)
    if (m) {
      current.push({ rate: Number(m[1]), level: Number(m[2]), species: m[3] })
    }
  }
  flush()
  return result
}

// Parse a map table from treemon_maps.asm: TreeMonMaps (Headbutt) or
// RockMonMaps (Rock Smash). TREEMON_SET_CITY is skipped because the engine
// treats set 0 as "no encounter" (GetTreeMons bails out on index 0).
function parseTreeMonMaps(
  source: string,
  label: 'TreeMonMaps' | 'RockMonMaps',
): { route: string; set: string }[] {
  const block = source.match(
    new RegExp(`^${label}:([\\s\\S]*?)^\\s*db\\s+-1\\b`, 'm'),
  )
  if (!block) return []
  const result: { route: string; set: string }[] = []
  for (const m of block[1].matchAll(
    /^\s*treemon_map\s+([A-Z0-9_]+)\s*,\s*TREEMON_SET_([A-Z0-9_]+)/gm,
  )) {
    if (m[2] === 'CITY') continue
    if (isExcludedRouteToken(m[1])) continue
    result.push({ route: m[1], set: m[2] })
  }
  return result
}

// Map route token -> region folder for map scripts at maps/<region>/.../X.asm.
function mapRegionsFromTree(tree: TreeNode[]): Map<string, string> {
  const result = new Map<string, string>()
  for (const node of tree) {
    if (node.type !== 'blob') continue
    if (!node.path.startsWith(MAPS_DIR) || !node.path.endsWith('.asm')) continue
    const segments = node.path.split('/')
    const region = mapRegionFromPath(node.path)
    if (!region) continue
    const filename = segments[segments.length - 1].replace(/\.asm$/, '')
    const route = mapNameToRouteToken(filename)
    if (!result.has(route)) result.set(route, region)
  }
  return result
}

function buildPokemonEncounterIndex(
  routes: RouteEncounter[],
): Map<string, PokemonEncounter[]> {
  const encountersByPokemon = new Map<string, PokemonEncounter[]>()

  const pushEncounter = (
    pokemon: EncounterPokemon,
    encounter: PokemonEncounter,
  ) => {
    const list = encountersByPokemon.get(pokemon.name) ?? []
    list.push(encounter)
    encountersByPokemon.set(pokemon.name, list)
  }

  for (const route of routes) {
    for (const grass of route.grass) {
      for (const encounter of grass.encounters) {
        pushEncounter(encounter.pokemon, {
          region: route.region,
          route: route.route,
          method: 'grass',
          time: grass.time,
          rate: encounter.rate,
        })
      }
    }
    for (const encounter of route.water) {
      pushEncounter(encounter.pokemon, {
        region: route.region,
        route: route.route,
        method: 'water',
        rate: encounter.rate,
      })
    }
    for (const fishing of route.fishing) {
      for (const encounter of fishing.encounters) {
        pushEncounter(encounter.pokemon, {
          region: route.region,
          route: route.route,
          method: 'fishing',
          rod: fishing.rod,
          time: fishing.time,
          rate: encounter.rate,
        })
      }
    }
    for (const headbutt of route.headbutt) {
      for (const encounter of headbutt.encounters) {
        pushEncounter(encounter.pokemon, {
          region: route.region,
          route: route.route,
          method: 'headbutt',
          tree: headbutt.tree,
          rate: encounter.rate,
        })
      }
    }
    for (const encounter of route.rockSmash) {
      pushEncounter(encounter.pokemon, {
        region: route.region,
        route: route.route,
        method: 'rocksmash',
        rate: encounter.rate,
      })
    }
  }

  return encountersByPokemon
}

export async function fetchWildEncounterData(): Promise<WildEncounterData> {
  if (wildEncounterDataPromise) return wildEncounterDataPromise

  wildEncounterDataPromise = (async () => {
    const [
      tree,
      probabilitiesSource,
      fishSource,
      mapsSource,
      treeMonsSource,
      treeMonMapsSource,
      ...wildSources
    ] = await Promise.all([
      fetchTree(),
      fetchRaw(WILD_PROBABILITIES_PATH),
      fetchRaw(WILD_FISH_PATH),
      fetchRaw(MAPS_PATH),
      fetchRaw(TREEMONS_PATH),
      fetchRaw(TREEMON_MAPS_PATH),
      ...WILD_GRASS_PATHS.map((path) => fetchRaw(path)),
      ...WILD_WATER_PATHS.map((path) => fetchRaw(path)),
    ])

    const entriesByKey = new Map(
      entriesFromTree(tree).map((entry) => [normalizeKey(entry.name), entry]),
    )
    const grassRates = parseProbabilityTable(
      probabilitiesSource,
      'GrassMonProbTable',
    )
    const waterRates = parseProbabilityTable(
      probabilitiesSource,
      'WaterMonProbTable',
    )

    const routesByKey = new Map<string, RouteEncounter>()
    const mergeRoute = (route: RouteEncounter) => {
      const routeKey = `${route.region}:${route.route}`
      const existing = routesByKey.get(routeKey)
      if (!existing) {
        routesByKey.set(routeKey, route)
        return
      }
      if (route.grass.length > 0) existing.grass = route.grass
      if (route.water.length > 0) existing.water = route.water
      if (route.fishing.length > 0) existing.fishing = route.fishing
      if (route.headbutt.length > 0) existing.headbutt = route.headbutt
      if (route.rockSmash.length > 0) existing.rockSmash = route.rockSmash
    }

    for (const [index, source] of wildSources
      .slice(0, WILD_GRASS_PATHS.length)
      .entries()) {
      for (const route of parseGrassWildFile(
        wildRegionFromPath(WILD_GRASS_PATHS[index]),
        source,
        grassRates,
        entriesByKey,
      ))
        mergeRoute(route)
    }
    for (const [index, source] of wildSources
      .slice(WILD_GRASS_PATHS.length)
      .entries()) {
      for (const route of parseWaterWildFile(
        wildRegionFromPath(WILD_WATER_PATHS[index]),
        source,
        waterRates,
        entriesByKey,
      ))
        mergeRoute(route)
    }

    const routeRegions = new Map<string, Set<string>>()
    for (const route of routesByKey.values()) {
      const regions = routeRegions.get(route.route) ?? new Set<string>()
      regions.add(route.region)
      routeRegions.set(route.route, regions)
    }

    const fishGroups = parseFishGroups(fishSource)
    const timeGroups = parseTimeFishGroups(fishSource)
    const routeFishingGroups = parseMapFishingGroups(mapsSource)

    for (const [route, fishGroupRaw] of routeFishingGroups) {
      if (fishGroupRaw === 'NONE') continue
      const regions = routeRegions.get(route)
      if (!regions || regions.size === 0) continue

      const fishGroup = fishGroups.get(normalizeToken(fishGroupRaw))
      if (!fishGroup) continue

      const rods: Array<{ rod: FishingRod; rows: FishRodEntry[] }> = [
        { rod: 'old', rows: fishGroup.old },
        { rod: 'good', rows: fishGroup.good },
        { rod: 'super', rows: fishGroup.super },
      ]

      const fishing = rods.flatMap((rodInfo) =>
        expandFishRodEncounters(
          rodInfo.rod,
          rodInfo.rows,
          timeGroups,
          entriesByKey,
        ),
      )

      for (const region of regions) {
        mergeRoute({
          region,
          route,
          grass: [],
          water: [],
          fishing,
          fixed: [],
          headbutt: [],
          rockSmash: [],
        })
      }
    }

    const treeMonSets = parseTreeMonSets(treeMonsSource)
    const mapRegions = mapRegionsFromTree(tree)
    const regionsForMap = (route: string): Set<string> => {
      // The wild encounter files are authoritative for a route's region; the
      // map directory is only a fallback (upstream files ViridianForest.asm
      // under maps/hoenn).
      const wildRegions = routeRegions.get(route)
      if (wildRegions && wildRegions.size > 0) return wildRegions
      const mapRegion = mapRegions.get(route)
      return mapRegion ? new Set([mapRegion]) : new Set<string>()
    }
    for (const { route, set } of parseTreeMonMaps(
      treeMonMapsSource,
      'TreeMonMaps',
    )) {
      const tables = treeMonSets.get(set)
      if (!tables) continue
      const regions = regionsForMap(route)
      if (regions.size === 0) continue

      const trees: Array<{ tree: HeadbuttTree; rows: TreeMonEntry[] }> = [
        { tree: 'common', rows: tables.common },
        { tree: 'rare', rows: tables.rare },
      ]
      const headbutt = trees
        .filter(({ rows }) => rows.length > 0)
        .map(({ tree, rows }) => ({
          tree,
          encounters: mergeEncounterRates(
            rows.map((row) => row.species),
            rows.map((row) => row.rate),
            entriesByKey,
          ),
        }))
      if (headbutt.length === 0) continue

      for (const region of regions) {
        mergeRoute({
          region,
          route,
          grass: [],
          water: [],
          fishing: [],
          fixed: [],
          headbutt,
          rockSmash: [],
        })
      }
    }

    // Rock Smash uses a set's single (first) table; the engine rolls a 40%
    // encounter chance per rock before picking from it.
    for (const { route, set } of parseTreeMonMaps(
      treeMonMapsSource,
      'RockMonMaps',
    )) {
      const rows = treeMonSets.get(set)?.common ?? []
      if (rows.length === 0) continue
      const regions = regionsForMap(route)
      if (regions.size === 0) continue
      const rockSmash = mergeEncounterRates(
        rows.map((row) => row.species),
        rows.map((row) => row.rate),
        entriesByKey,
      )
      for (const region of regions) {
        mergeRoute({
          region,
          route,
          grass: [],
          water: [],
          fishing: [],
          fixed: [],
          headbutt: [],
          rockSmash,
        })
      }
    }

    const routes = [...routesByKey.values()]
    return {
      routes,
      pokemon: buildPokemonEncounterIndex(routes),
    }
  })()

  return wildEncounterDataPromise
}

// The `tmhm` macro line in a base_stats file lists the move constants a Pokémon
// can learn from TMs/HMs (and move tutors).
export function parseTmHmLearnset(source: string): string[] {
  const m = source.match(/^\s*tmhm\s+(.+)$/m)
  if (!m) return []
  return m[1]
    .split(';')[0]
    .split(',')
    .map((s) => s.trim())
    .filter((s) => /^[A-Z0-9_]+$/.test(s))
}

export const EGG_MOVES_PATHS = [
  'data/pokemon/egg_moves_kanto.asm',
  'data/pokemon/egg_moves_johto.asm',
]

// Parse `<Species>EggMoves:` blocks of `dw MOVE` lines into normalized species
// key -> move constants. Empty `NoEggMoves*` blocks are skipped.
export function parseEggMoves(source: string): Map<string, string[]> {
  const result = new Map<string, string[]>()
  let current: string[] | null = null
  for (const raw of source.split('\n')) {
    const label = raw.match(/^(\w+)EggMoves:/)
    if (label) {
      current = []
      result.set(normalizeKey(label[1]), current)
      continue
    }
    if (/^\w+:/.test(raw)) {
      current = null
      continue
    }
    const move = raw.split(';')[0].match(/^\s*dw\s+([A-Z0-9_]+)\s*$/)
    if (current && move) current.push(move[1])
  }
  return result
}

export const TMHM_LEARN_PATH = 'engine/items/tmhm2.asm'

// Parse UniversalTMs (move constants every species learns) and NoTMSpecies
// (normalized species keys exempt from them) from engine/items/tmhm2.asm.
export function parseUniversalTms(source: string): {
  moves: string[]
  excluded: Set<string>
} {
  const moves: string[] = []
  const excluded = new Set<string>()
  let section: 'universal' | 'excluded' | null = null
  for (const raw of source.split('\n')) {
    const line = raw.split(';')[0].trim()
    if (/^UniversalTMs:/.test(raw)) section = 'universal'
    else if (/^NoTMSpecies:/.test(raw)) section = 'excluded'
    else if (/^\w+:/.test(raw)) section = null
    if (!section) continue
    let m: RegExpMatchArray | null
    if (
      section === 'universal' &&
      (m = line.match(/^db\s+([A-Z0-9_]+)_TMNUM\s*-\s*1/))
    ) {
      moves.push(m[1])
    } else if (
      section === 'excluded' &&
      (m = line.match(/^dw\s+([A-Z0-9_]+)$/))
    ) {
      excluded.add(normalizeKey(m[1]))
    }
  }
  return { moves, excluded }
}

// Sprite URLs point straight at GitHub's CDN (already cached by the browser and
// GitHub). When a sprite file is edited its git SHA changes, so we append it as
// a version query to bust stale browser caches without proxying the bytes.
export function spriteUrl(
  name: string,
  kind: 'front' | 'back',
  sha?: string,
): string {
  const url = `${SPRITE_BASE}/${name}/${kind}.png`
  return sha ? `${url}?v=${sha.slice(0, 8)}` : url
}

function gbcChannelToRgb8(value: number): number {
  const clamped = Math.max(0, Math.min(32, value))
  return Math.round((clamped / 32) * 255)
}

function rgbToHex(red: number, green: number, blue: number): string {
  const toHex = (value: number) => value.toString(16).padStart(2, '0')
  return `#${toHex(red)}${toHex(green)}${toHex(blue)}`
}

// Parse two RGB lines from gfx/pokemon/<name>/shiny.pal.
// CrystalShire stores channels on a 0..32 scale, so we convert to 0..255.
export function parseShinyPalette(source: string): ShinyPalette | null {
  const colors: string[] = []
  for (const match of source.matchAll(
    /\bRGB\s+(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g,
  )) {
    const red = gbcChannelToRgb8(Number(match[1]))
    const green = gbcChannelToRgb8(Number(match[2]))
    const blue = gbcChannelToRgb8(Number(match[3]))
    colors.push(rgbToHex(red, green, blue))
    if (colors.length === 2) break
  }
  if (colors.length < 2) return null
  return { color1: colors[0], color2: colors[1] }
}

// ---------------------------------------------------------------------------
// Ability catalog parsers
// ---------------------------------------------------------------------------

// Convert CamelCase ability key to a display name with spaces.
// e.g. "ElementalFist" -> "Elemental Fist", "SwiftSwim" -> "Swift Swim"
function abilityKeyToName(key: string): string {
  return key.replace(/([a-z])([A-Z])/g, '$1 $2')
}

// Parse XxxDesc: text blocks from descriptions.asm.
// Returns Map<abilityKey, description> with "@" stripped.
function parseAbilityDescriptions(source: string): Map<string, string> {
  return parseDescriptionBlocks(source, /^([A-Za-z0-9_]+)Desc:/)
}

// Ordered ABILITY_* constants from ability_constants.asm (index = ability id,
// index 0 = NO_ABILITY). Stops at NUM_ABILITIES so the slot constants that
// follow are not included.
function parseAbilityConstants(source: string): string[] {
  const keys: string[] = []
  let started = false
  for (const line of source.split('\n')) {
    if (!started) {
      if (/^\s*const_def\b/.test(line)) started = true
      continue
    }
    if (/\bNUM_ABILITIES\b/.test(line)) break
    const m = line.match(/^\s*const\s+([A-Z0-9_]+)/)
    if (m) keys.push(m[1])
  }
  return keys
}

// Ordered `dw <Label><suffix>` entries of an id-indexed pointer table, with the
// suffix stripped (e.g. `dw ThickFatDesc` -> `ThickFat`).
function parsePointerTableLabels(source: string, suffix: string): string[] {
  const re = new RegExp(`^\\s*dw\\s+([A-Za-z0-9_]+)${suffix}\\b`, 'gm')
  return [...source.matchAll(re)].map((m) => m[1])
}

// Parse XxxNameString: db "Name@" blocks from data/abilities/names.asm.
function parseAbilityNameStrings(source: string): Map<string, string> {
  const result = new Map<string, string>()
  let currentKey: string | null = null
  for (const line of source.split('\n')) {
    const label = line.match(/^([A-Za-z0-9_]+)NameString:/)
    if (label) {
      currentKey = label[1]
      continue
    }
    if (!currentKey) continue
    const db = line.match(/^\s*db\s+"([^"]*)"/)
    if (db) {
      result.set(currentKey, db[1].replace(/@/g, '').trim())
      currentKey = null
    }
  }
  return result
}

// Parse `abilities SPECIES, ABILITY_1, ABILITY_2, HIDDEN_ABILITY` lines from
// species_abilities.asm. Keys are normalized species names.
function parseSpeciesAbilities(source: string): Map<string, SpeciesAbilities> {
  const result = new Map<string, SpeciesAbilities>()
  const slot = (value: string): string | null =>
    value === 'NO_ABILITY' ? null : value
  for (const m of source.matchAll(
    /^\s*abilities\s+([A-Z0-9_]+)\s*,\s*([A-Z0-9_]+)\s*,\s*([A-Z0-9_]+)\s*,\s*([A-Z0-9_]+)/gm,
  )) {
    result.set(normalizeKey(m[1]), {
      ability1: slot(m[2]),
      ability2: slot(m[3]),
      hidden: slot(m[4]),
    })
  }
  return result
}

// ---------------------------------------------------------------------------
// Fixed (scripted) wild encounter parser
// ---------------------------------------------------------------------------

// loadwildmon lines look like: `loadwildmon BAGON, 1`
const LOADWILDMON_RE = /^\s*loadwildmon\s+([A-Z][A-Z0-9_]*)\s*,\s*\d+/gm

// Other commands that hand out or offer a fixed species as their first argument:
//   givepoke MERCURY, 15, ...           (gift)
//   recruit MERCURY, 0, MYSTIC_WATER, ... (djinn and other recruits)
//   pick_mon CHARMANDER, 5              (pick-one menu option)
//   monshop_mon MAREEP, 0, 500          (Pokemon shop stock)
const GIVEPOKE_RE =
  /^\s*(?:givepoke|recruit|pick_mon|monshop_mon)\s+([A-Z][A-Z0-9_]*)\s*,/gm

// Maps that run the shared starter pick (game/starter_pick.asm) get its options.
const STARTER_PICK_PATH = 'game/starter_pick.asm'
const STARTER_PICK_CALL_RE = /^\s*farscall\s+StarterPickScript\b/m

// Maps that live directly under maps/ (no region subfolder) need an explicit
// region assignment. Keys are the UPPER_SNAKE_CASE route token derived from the
// filename (e.g. NationalPark -> NATIONAL_PARK).
export const FIXED_ENCOUNTER_REGION_OVERRIDES: Record<string, string> = {
  NATIONAL_PARK: 'johto',
  NATIONAL_PARK_BUG_CONTEST: 'johto',
  ROUTE_35_GOLDENROD_GATE: 'johto',
  ROUTE_35_NATIONAL_PARK_GATE: 'johto',
  ROUTE_36_NATIONAL_PARK_GATE: 'johto',
  POWER_PLANT: 'kanto',
  FAST_SHIP_1_F: 'johto',
  FAST_SHIP_B_1_F: 'johto',
  FAST_SHIP_CABINS_NNW_NNE_NE: 'johto',
  FAST_SHIP_CABINS_SE_SSE_CAPTAINS_CABIN: 'johto',
  FAST_SHIP_CABINS_SW_SSW_NW: 'johto',
}

export interface FixedEncounterEntry {
  region: string
  route: string
  pokemon_name: string
  pokemon_region: string
}

// Scan every .asm file under the maps/ directory in the repo tree for
// `loadwildmon` and `givepoke` commands and return one entry per occurrence.
export async function fetchFixedEncounters(
  tree: TreeNode[],
  entriesByKey: Map<string, PokemonEntry>,
): Promise<FixedEncounterEntry[]> {
  const mapSources = await fetchMapSources(tree)
  const starterSource = mapSources.some(({ source }) =>
    STARTER_PICK_CALL_RE.test(source),
  )
    ? await fetchRaw(STARTER_PICK_PATH)
    : ''
  const results: FixedEncounterEntry[] = []
  for (const { path, source } of mapSources) {
    const matches = [
      ...source.matchAll(LOADWILDMON_RE),
      ...source.matchAll(GIVEPOKE_RE),
      ...(STARTER_PICK_CALL_RE.test(source)
        ? starterSource.matchAll(GIVEPOKE_RE)
        : []),
    ]
    if (matches.length === 0) continue

    const segments = path.split('/')
    const filename = (segments[segments.length - 1] ?? '').replace(/\.asm$/, '')
    const route = mapNameToRouteToken(filename)
    if (isExcludedRouteToken(route)) continue
    // game/maps/<region>/[subdirs/]<MapName>.asm — otherwise fall back to the
    // override map.
    const region =
      mapRegionFromPath(path) || (FIXED_ENCOUNTER_REGION_OVERRIDES[route] ?? '')

    for (const m of matches) {
      const pokemon = resolveEncounterPokemon(m[1], entriesByKey)
      results.push({
        region,
        route,
        pokemon_name: pokemon.name,
        pokemon_region: pokemon.region,
      })
    }
  }
  return results
}

// Ability constants, names (names.asm), and descriptions (descriptions.asm)
// are id-indexed tables. Species slots come from species_abilities.asm.
export async function fetchAbilityCatalog(): Promise<{
  abilities: AbilityDef[]
  speciesAbilities: Map<string, SpeciesAbilities>
}> {
  const [constSource, namesSource, descriptionsSource, speciesSource] =
    await Promise.all([
      fetchRaw(ABILITY_CONSTANTS_PATH),
      fetchRaw(ABILITY_NAMES_PATH),
      fetchRaw(ABILITIES_DESCRIPTIONS_PATH),
      fetchRaw(SPECIES_ABILITIES_PATH),
    ])

  const keys = parseAbilityConstants(constSource)
  const nameLabels = parsePointerTableLabels(namesSource, 'NameString')
  const descLabels = parsePointerTableLabels(descriptionsSource, 'Desc')
  const names = parseAbilityNameStrings(namesSource)
  const descriptions = parseAbilityDescriptions(descriptionsSource)
  if (
    keys.length !== nameLabels.length ||
    nameLabels.length !== descLabels.length
  ) {
    console.warn(
      `Ability data length mismatch: constants=${keys.length}, names=${nameLabels.length}, descriptions=${descLabels.length}`,
    )
  }

  const abilities: AbilityDef[] = []
  keys.forEach((key, i) => {
    if (key === 'NO_ABILITY') return
    const nameLabel = nameLabels[i]
    const descLabel = descLabels[i]
    abilities.push({
      key,
      name:
        (nameLabel ? names.get(nameLabel) : undefined) ||
        abilityKeyToName(nameLabel ?? descLabel ?? key),
      description: (descLabel ? descriptions.get(descLabel) : undefined) ?? '',
    })
  })

  return { abilities, speciesAbilities: parseSpeciesAbilities(speciesSource) }
}

// ---------------------------------------------------------------------------
// Item catalog parsers
// ---------------------------------------------------------------------------

// Fallback display name from an item constant (e.g. DRAGON_FANG -> "Dragon Fang")
// used only when names.asm has no entry for the id.
function itemKeyToName(key: string): string {
  return key
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')
}

// Item constants from item_constants.asm, grouped by bag pocket in id order.
// A `const_align` starts a new pocket (ids skip ahead, so ids are not
// contiguous across pockets); names and descriptions are per-pocket lists in
// the same order. NO_ITEM is excluded. Parsing stops at NUM_ITEMS, before the
// TM/HM section (see parseTmHm).
export function parseItemConstants(source: string): string[][] {
  const pockets: string[][] = []
  let started = false
  for (const line of source.split('\n')) {
    if (!started) {
      if (/^\s*const_def\b/.test(line)) {
        started = true
        pockets.push([])
      }
      continue
    }
    if (/^\s*DEF\s+NUM_ITEMS\b/.test(line)) break
    if (/^\s*const_align\b/.test(line)) {
      pockets.push([])
      continue
    }
    const m = line.match(/^\s*const\s+([A-Z0-9_]+)/)
    if (m && m[1] !== 'NO_ITEM') pockets[pockets.length - 1].push(m[1])
  }
  return pockets
}

// Item names per pocket: each `XxxNames::` list in names.asm, in order. The
// `; 00xx` comments in the source are unreliable; position wins.
export function parseItemNames(source: string): string[][] {
  const pockets: string[][] = []
  let current: string[] | null = null
  for (const line of source.split('\n')) {
    if (/^[A-Za-z0-9_]*Names::/.test(line)) {
      current = []
      pockets.push(current)
      continue
    }
    if (!current) continue
    const m = line.match(/^\s*li\s+"([^"]*)"/)
    if (m) current.push(m[1])
  }
  return pockets
}

// Description labels per pocket from the ItemDescriptions* tables, in order.
// Each `dw XxxDesc` points at a label whose text lives elsewhere in the file
// (see parseItemDescriptions).
export function parseItemDescriptionLabels(source: string): string[][] {
  const pockets: string[][] = []
  let current: string[] | null = null
  for (const line of source.split('\n')) {
    if (/^ItemDescriptions[A-Za-z0-9_]+:/.test(line)) {
      current = []
      pockets.push(current)
      continue
    }
    if (/^\.IndirectEnd:/.test(line)) {
      current = null
      continue
    }
    if (!current) continue
    const m = line.match(/^\s*dw\s+([A-Za-z0-9_]+)/)
    if (m) current.push(m[1])
  }
  return pockets
}

// Assemble the visible text of an item description from its db/next fragments.
// Rules (per the source's line-wrapping conventions):
//  - a fragment ending in "-" joins the next directly ("dragon-" + "type" ->
//    "dragon-type"); otherwise a space is inserted between fragments.
//  - the "@" string terminator is stripped.
//  - "#mon" (and its hyphen-wrapped "#-\nMON" form) becomes "Pokémon".
function assembleItemDescription(fragments: string[]): string {
  let text = ''
  for (const raw of fragments) {
    const clean = raw.replace(/@/g, '')
    if (!text) text = clean
    else if (text.endsWith('-')) text += clean
    else text += ` ${clean}`
  }
  return text.replace(/#-?mon/gi, 'Pokémon').trim()
}

// Map of description label (e.g. "DragonFangDesc") -> assembled visible text,
// parsed from the XxxDesc: db/next blocks in descriptions.asm.
export function parseItemDescriptions(source: string): Map<string, string> {
  return parseDescriptionBlocks(source, /^([A-Za-z0-9_]+Desc):/)
}

// Shared by move, ability and item descriptions: collects the quoted strings
// of every text directive (db/desc/next/page/line/para/cont) under each label.
function parseDescriptionBlocks(
  source: string,
  labelPattern: RegExp,
): Map<string, string> {
  const result = new Map<string, string>()
  let currentLabel: string | null = null
  let fragments: string[] = []

  const flush = () => {
    if (currentLabel)
      result.set(currentLabel, assembleItemDescription(fragments))
  }

  for (const line of source.split('\n')) {
    const label = line.match(labelPattern)
    if (label) {
      flush()
      currentLabel = label[1]
      fragments = []
      continue
    }
    if (!currentLabel) continue
    if (!/^\s*(db|desc|next|page|line|para|cont)\b/.test(line)) continue
    for (const quoted of line.matchAll(/"([^"]*)"/g)) {
      fragments.push(quoted[1])
    }
  }
  flush()

  return result
}

// Build the item catalog: one entry per regular-pocket item (excluding
// NO_ITEM), keyed by its constant, plus one entry per TM/HM (keyed by its
// TM##/HM## label), with the display name and description.
export async function fetchItemCatalog(): Promise<ItemDef[]> {
  const [
    constSource,
    namesSource,
    descSource,
    moveConstSource,
    moveNamesSource,
  ] = await Promise.all([
    fetchRaw(ITEM_CONSTANTS_PATH),
    fetchRaw(ITEM_NAMES_PATH),
    fetchRaw(ITEM_DESCRIPTIONS_PATH),
    fetchRaw(MOVE_CONSTANTS_PATH),
    fetchRaw(MOVE_NAMES_PATH),
  ])

  const keys = parseItemConstants(constSource)
  const names = parseItemNames(namesSource)
  const descLabels = parseItemDescriptionLabels(descSource)
  const descTexts = parseItemDescriptions(descSource)

  const items: ItemDef[] = []
  keys.forEach((pocketKeys, p) => {
    pocketKeys.forEach((key, i) => {
      const label = descLabels[p]?.[i] ?? ''
      items.push({
        key,
        name: names[p]?.[i] || itemKeyToName(key),
        description: descTexts.get(label) ?? '',
      })
    })
  })

  const moveKeys = parseMoveConstants(moveConstSource)
  const moveNames = parseMoveNames(moveNamesSource)
  const moveNameByKey = new Map<string, string>()
  moveKeys.forEach((key, i) =>
    moveNameByKey.set(key, moveNames[i] ?? itemKeyToName(key)),
  )

  for (const def of parseTmHm(constSource)) {
    if (!def.label) continue
    const moveName = moveNameByKey.get(def.move) ?? itemKeyToName(def.move)
    items.push({
      key: def.label,
      name: `${def.label} ${moveName}`,
      description: `Teaches ${moveName}.`,
    })
  }

  return items
}

function normalizeItemLocationLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .replace(/(\d)([A-Za-z])/g, '$1 $2')
    .trim()
}

function addLocationEntry(
  map: Map<string, Set<string>>,
  itemKey: string,
  location: string,
): void {
  const list = map.get(itemKey) ?? new Set<string>()
  list.add(location)
  map.set(itemKey, list)
}

function parseMartLabelOrder(source: string): string[] {
  const tableStart = source.indexOf('Marts:')
  if (tableStart === -1) return []
  const tableBlock = source.slice(tableStart)
  const rows: string[] = []
  for (const line of tableBlock.split('\n')) {
    if (/assert_table_length\s+NUM_MARTS/.test(line)) break
    const m = line.match(/^\s*dw\s+([A-Za-z0-9_]+)/)
    if (m) rows.push(m[1])
  }
  return rows
}

function parseMartItemLocations(
  source: string,
  tmHmAlias: Map<string, string>,
): Map<string, Set<string>> {
  const martLabels = new Set(parseMartLabelOrder(source))
  const byItem = new Map<string, Set<string>>()
  let currentMart: string | null = null

  for (const line of source.split('\n')) {
    const label = line.match(/^([A-Za-z0-9_]+):\s*$/)
    if (label) {
      currentMart = martLabels.has(label[1])
        ? normalizeItemLocationLabel(label[1])
        : null
      continue
    }

    if (!currentMart) continue
    const item = line.match(/^\s*dw\s+([A-Z0-9_]+)\b/)
    if (!item) continue
    const key = tmHmAlias.get(item[1]) ?? item[1]
    addLocationEntry(byItem, key, currentMart)
  }

  return byItem
}

function parseMapItemLocations(
  mapFilePath: string,
  source: string,
  tmHmAlias: Map<string, string>,
): Map<string, Set<string>> {
  const byItem = new Map<string, Set<string>>()
  const mapFilename = mapFilePath
    .replace(/^maps\//, '')
    .replace(/\.asm$/i, '')
    .split('/')
    .at(-1)
  if (mapFilename && isExcludedRouteToken(mapNameToRouteToken(mapFilename)))
    return byItem
  const mapName = normalizeItemLocationLabel(
    mapFilePath.replace(/^maps\//, '').replace(/\.asm$/i, ''),
  )

  for (const line of source.split('\n')) {
    const item = line.match(
      /^\s*(?:giveitem|verbosegiveitem|itemball|pick_item|itemshop_item)\s+([A-Z0-9_]+)\b/i,
    )
    if (!item) continue
    const token = item[1].toUpperCase()
    const key = tmHmAlias.get(token) ?? token
    addLocationEntry(byItem, key, mapName)
  }

  return byItem
}

// Scripts reference TM/HM items either by move constant (TM_DYNAMICPUNCH) or by
// number (TM01). Map the move-constant form onto the canonical TM##/HM## label.
function buildTmHmAliasMap(constSource: string): Map<string, string> {
  const alias = new Map<string, string>()
  for (const def of parseTmHm(constSource)) {
    if (!def.label) continue
    const prefix = def.label.startsWith('HM') ? 'HM_' : 'TM_'
    alias.set(`${prefix}${def.move}`, def.label)
  }
  return alias
}

function sortedArrayByKey(
  map: Map<string, Set<string>>,
): Map<string, string[]> {
  const result = new Map<string, string[]>()
  for (const [key, values] of map) {
    result.set(
      key,
      [...values].sort((a, b) =>
        a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
      ),
    )
  }
  return result
}

export async function fetchItemScriptLocations(): Promise<ItemScriptLocationIndex> {
  if (!itemScriptLocationPromise) {
    itemScriptLocationPromise = (async () => {
      const [mapSources, martsSource, constSource] = await Promise.all([
        fetchMapSources(),
        fetchRaw(ITEM_MARTS_PATH),
        fetchRaw(ITEM_CONSTANTS_PATH),
      ])

      const tmHmAlias = buildTmHmAliasMap(constSource)

      const mapsByItemMutable = new Map<string, Set<string>>()
      for (const { path, source } of mapSources) {
        const parsed = parseMapItemLocations(path, source, tmHmAlias)
        for (const [itemKey, locations] of parsed) {
          for (const location of locations) {
            addLocationEntry(mapsByItemMutable, itemKey, location)
          }
        }
      }

      return {
        mapsByItem: sortedArrayByKey(mapsByItemMutable),
        martsByItem: sortedArrayByKey(
          parseMartItemLocations(martsSource, tmHmAlias),
        ),
      }
    })()
  }

  return itemScriptLocationPromise
}

// The `dw <item a>, <item b> ; items` line of a base_stats file lists the two
// wild held-item slots. NO_ITEM means the slot is empty and is returned as null.
export function parseHeldItems(source: string): HeldItems {
  const m = source.match(
    /^\s*dw\s+([A-Z0-9_]+)\s*,\s*([A-Z0-9_]+)\s*;\s*items/m,
  )
  if (!m) return { item1: null, item2: null }
  const norm = (value: string) => (value === 'NO_ITEM' ? null : value)
  return { item1: norm(m[1]), item2: norm(m[2]) }
}

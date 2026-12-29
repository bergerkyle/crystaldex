// Shrines and NPCs that change a Pokémon's Hidden Power type or colors, read
// from the upstream `monpaletteservice` scripts (see
// engine/events/mon_palette_service.asm) and the painter in
// engine/events/paintress.asm.
import {
  FIXED_ENCOUNTER_REGION_OVERRIDES,
  fetchMapSources,
  mapRegionFromPath,
  fetchRaw,
  mapNameToRouteToken,
} from './parser.js'
import { getSupabase } from './postgres.js'

const MON_COLORS_PATH = 'engine/pokemon/mon_colors.asm'
const PAINTRESS_PATH = 'engine/events/paintress.asm'

export type ShrineServiceKind =
  'align' | 'typeColors' | 'shiny' | 'invert' | 'wash'

export interface ShrineService {
  kind: ShrineServiceKind
  // Hidden Power type, lowercase (null when the service leaves it alone)
  hpType: string | null
  // Blessing palette id (see src/blessings.tsx) the service applies, if any
  blessing: string | null
  // Legendary blessing: the shiny colors are a legendary's rather than plain
  legendary: boolean
  itemKey: string | null
  money: number | null
  // The service is free for a Pokémon that already has altered colors
  freeIfAltered: boolean
}

export interface Shrine {
  id: string
  name: string
  region: string
  route: string
  services: ShrineService[]
}

// Script labels that don't read well when split into words.
const NAME_OVERRIDES: Record<string, string> = {
  DewfordHallBlackBeltScript: 'Black Belt',
  IlexEastWaterShrineScript: 'Ilex Forest Shrine',
  LilyOfferDvService: 'Kimono Girl Lily',
  MrsPsychic: 'Mrs. Psychic',
  IcePathHikerScript: 'Hiker',
  AzaleaBugManiacScript: 'Bug Maniac',
}

const KIND_BY_CONST: Record<string, ShrineServiceKind> = {
  MONPAL_ALIGN: 'align',
  MONPAL_TYPE_COLORS: 'typeColors',
  MONPAL_SHINY: 'shiny',
  MONPAL_INVERT: 'invert',
  MONPAL_WASH: 'wash',
}

function scriptName(label: string): string {
  const override = NAME_OVERRIDES[label]
  if (override) return override
  return label
    .replace(/Script$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim()
}

// HiddenPowerBlessings: type name -> legendary blessing id for the shiny
// option (types without a legendary give plain shiny colors).
function parseLegendaryBlessings(source: string): Map<string, string> {
  const out = new Map<string, string>()
  const table = source.match(/^HiddenPowerBlessings:([\s\S]*?)assert_table/m)
  for (const m of table?.[1].matchAll(
    /^\s*db\s+(\w+)\s*;\s*([A-Za-z]+)\s*$/gm,
  ) ?? []) {
    if (m[1] === '0') continue
    out.set(
      m[2].toLowerCase(),
      m[1]
        .replace(/^MONCOLOR_/, '')
        .replace(/_/g, '')
        .toLowerCase(),
    )
  }
  return out
}

// `.Label:` blocks of monpal_item / monpal_money lines up to monpal_end.
function parseOptionBlocks(
  source: string,
  legendary: Map<string, string>,
): { label: string; index: number; services: ShrineService[] }[] {
  const blocks: { label: string; index: number; services: ShrineService[] }[] =
    []
  for (const block of source.matchAll(
    /^(\.\w+):\s*\n((?:\s*monpal_(?:item|money)\b.*\n)+)\s*monpal_end/gm,
  )) {
    const services: ShrineService[] = []
    for (const line of block[2].split('\n')) {
      const m = line.match(
        /^\s*monpal_(item|money)\s+([A-Z0-9_]+)\s*,\s*HP_TYPE_(\w+)\s*,\s*(MONPAL_\w+)/,
      )
      if (!m) continue
      const kind = KIND_BY_CONST[m[4]]
      if (!kind) continue
      const type = m[3].toLowerCase()
      const usesType = kind !== 'invert' && kind !== 'wash'
      const legendaryId =
        kind === 'shiny' ? (legendary.get(type) ?? null) : null
      services.push({
        kind,
        hpType: usesType ? type : null,
        blessing: kind === 'typeColors' ? type : legendaryId,
        legendary: legendaryId !== null,
        itemKey: m[1] === 'item' ? m[2] : null,
        money: m[1] === 'money' ? Number(m[2]) : null,
        freeIfAltered: kind === 'invert',
      })
    }
    blocks.push({ label: block[1], index: block.index ?? 0, services })
  }
  return blocks
}

function mapLocation(path: string): { region: string; route: string } {
  const segments = path.split('/')
  const route = mapNameToRouteToken(
    (segments.at(-1) ?? '').replace(/\.asm$/, ''),
  )
  const region =
    mapRegionFromPath(path) || (FIXED_ENCOUNTER_REGION_OVERRIDES[route] ?? '')
  return { region, route }
}

async function buildShrines(): Promise<Shrine[]> {
  const [sources, colors, paintress] = await Promise.all([
    fetchMapSources(),
    fetchRaw(MON_COLORS_PATH),
    fetchRaw(PAINTRESS_PATH),
  ])
  const legendary = parseLegendaryBlessings(colors)
  const shrines: Shrine[] = []

  for (const { path, source } of sources) {
    if (!source.includes('monpaletteservice')) continue
    const options = parseOptionBlocks(source, legendary)
    const { region, route } = mapLocation(path)
    let label: string | null = null
    let offset = 0
    for (const line of source.split('\n')) {
      const lineStart = offset
      offset += line.length + 1
      const global = line.match(/^([A-Za-z0-9_]+)::?\s*(?:;.*)?$/)
      if (global) label = global[1]
      const call = line.match(/^\s*monpaletteservice\s+(\.\w+)/)
      if (!call || !label) continue
      // Local labels repeat between NPCs: take the block after this call.
      const services = options.find(
        (o) => o.label === call[1] && o.index > lineStart,
      )?.services
      if (!services?.length) continue
      shrines.push({
        id: `${region}:${route}:${label}`,
        name: scriptName(label),
        region,
        route,
        services,
      })
    }
  }

  // The painter's options are in the engine; her map just calls the script.
  const paintOptions = parseOptionBlocks(paintress, legendary)
  const painterServices = [
    ...(paintOptions.find((o) => o.label === '.GlowOption')?.services ?? []),
    ...(paintOptions.find((o) => o.label === '.SwapOption')?.services ?? []),
    ...(paintOptions.find((o) => o.label === '.WashOption')?.services ?? []),
  ]
  for (const { path, source } of sources) {
    const npc = source.match(
      /^(\w+_(\w+)):\s*\n\s*faceplayer\s*\n\s*opentext\s*\n\s*farsjump PaintressScript/m,
    )
    if (!npc || painterServices.length === 0) continue
    const { region, route } = mapLocation(path)
    shrines.push({
      id: `${region}:${route}:${npc[1]}`,
      name: `${npc[2]} the Painter`,
      region,
      route,
      services: painterServices,
    })
  }

  return shrines.sort((a, b) =>
    `${a.region}/${a.route}`.localeCompare(`${b.region}/${b.route}`),
  )
}

// Indoor shrine maps are shown on the town they are in.
const SHRINE_LOCATION_OVERRIDES: Record<string, string> = {
  'johto:DANCE_THEATER': 'ECRUTEAK_CITY',
  'johto:ICE_PATH_B_3_F': 'ICE_PATH_B3F',
  'hoenn:DEWFORD_HALL': 'DEWFORD_TOWN',
  'hoenn:LILYCOVE_PAINT_HOUSE': 'LILYCOVE_CITY',
  'kanto:CELADON_GAME_CORNER': 'CELADON_CITY',
  'kanto:MR_PSYCHICS_HOUSE': 'SAFFRON_CITY',
  'kanto:SOUL_HOUSE': 'LAVENDER_TOWN',
}

// Locations that get a page even though they have no encounters, because a
// shrine links to them (or, for the towns, is shown on them) or a move tutor
// is there.
export const EXTRA_LOCATIONS: { region: string; route: string }[] = [
  { region: 'kanto', route: 'POWER_PLANT' },
  { region: 'kanto', route: 'MOUNT_MOON_SQUARE' },
  { region: 'johto', route: 'ICE_PATH_B3F' },
  { region: 'johto', route: 'ECRUTEAK_CITY' },
  { region: 'hoenn', route: 'DEWFORD_TOWN' },
  { region: 'hoenn', route: 'LILYCOVE_CITY' },
  { region: 'kanto', route: 'CELADON_CITY' },
  { region: 'kanto', route: 'SAFFRON_CITY' },
  { region: 'kanto', route: 'LAVENDER_TOWN' },
  { region: 'johto', route: 'GOLDENROD_CITY' },
  { region: 'hoenn', route: 'MAUVILLE_CITY' },
  { region: 'hoenn', route: 'SOOTOPOLIS_CITY' },
  { region: 'hoenn', route: 'VERDANTURF_TOWN' },
]

const META_KEY = 'shrines_json'
let cache: Shrine[] | null = null

// Painter first, then legendary blessings, then the Kimono Girl, then the rest.
function rank(shrine: Shrine): number {
  if (shrine.services.some((s) => s.kind === 'wash')) return 0
  if (shrine.services.some((s) => s.legendary)) return 1
  return shrine.name.startsWith('Kimono Girl') ? 2 : 3
}

function prepare(shrines: Shrine[]): Shrine[] {
  return shrines.map(relocate).sort((a, b) => rank(a) - rank(b))
}

function relocate(shrine: Shrine): Shrine {
  const route = SHRINE_LOCATION_OVERRIDES[`${shrine.region}:${shrine.route}`]
  return route ? { ...shrine, route } : shrine
}

// Parses upstream and saves the result in sync_meta; called by the data sync.
export async function syncShrines(): Promise<number> {
  const shrines = await buildShrines()
  const { error } = await getSupabase()
    .from('sync_meta')
    .upsert({ key: META_KEY, value: JSON.stringify(shrines) })
  if (error) throw new Error(`Save shrines failed: ${error.message}`)
  cache = prepare(shrines)
  return shrines.length
}

// Served from memory, then the database. Only parses upstream if the sync
// hasn't stored anything yet.
export async function getShrines(): Promise<Shrine[]> {
  if (cache) return cache
  const { data } = await getSupabase()
    .from('sync_meta')
    .select('value')
    .eq('key', META_KEY)
    .maybeSingle()
  if (data?.value) {
    cache = prepare(JSON.parse(data.value) as Shrine[])
    return cache
  }
  await syncShrines()
  return cache!
}

import { fetchMapSources, fetchRaw, fetchWildEncounterData } from './parser.js'
import { getSupabase } from './postgres.js'
import { getShrines, type Shrine } from './shrineData.js'

export const MAP_BUCKET = 'location-maps'
const ATTRIBUTES_PATH = 'game/data/maps/attributes.asm'
const LISTING_TTL_MS = 5 * 60 * 1000

export interface MapConnection {
  direction: 'north' | 'south' | 'west' | 'east'
  route: string
}

export interface LocationInfo {
  mapUrl: string | null
  connections: MapConnection[]
  warps: string[]
  shrines: Shrine[]
}

// Storage path of a location's map image.
export function mapPath(region: string, route: string): string {
  return `${region.toLowerCase()}/${route.toUpperCase()}.png`
}

// `connection` lines follow the `map_attributes` line of the map they belong to.
export function parseMapConnections(
  source: string,
): Map<string, MapConnection[]> {
  const out = new Map<string, MapConnection[]>()
  let current: MapConnection[] | null = null
  for (const line of source.split('\n')) {
    const attr = line.match(/^\s*map_attributes\s+\w+\s*,\s*([A-Z0-9_]+)\s*,/)
    if (attr) {
      current = []
      out.set(attr[1], current)
      continue
    }
    const conn = line.match(
      /^\s*connection\s+(north|south|west|east)\s*,\s*\w+\s*,\s*([A-Z0-9_]+)\s*,/,
    )
    if (conn && current) {
      current.push({
        direction: conn[1] as MapConnection['direction'],
        route: conn[2],
      })
    }
  }
  return out
}

// Warp destinations that are never worth listing: indoor rooms entered
// through a door (houses, shops, gates, ...). Towns, routes and dungeons are
// kept by directory instead, since town directories mix both kinds of map.
const INDOOR_NAME =
  /(?:POKECENTER|POKE_CENTER|MART|HOUSE|GATE|SPEECH|DEPT_STORE|HOME|OFFICE|ELEVATOR|^LAST_MAP$)/

// Extracts `Label_MapEvents:` warp targets from a map script.
export function parseMapWarps(source: string): {
  label: string
  targets: string[]
} | null {
  const label = source.match(/^(\w+)_MapEvents:/m)?.[1]
  if (!label) return null
  const targets = [
    ...source.matchAll(
      /^\s*warp_event\s+\d+\s*,\s*\d+\s*,\s*([A-Z0-9_]+)\s*,/gm,
    ),
  ].map((m) => m[1])
  return { label, targets }
}

interface MapGraph {
  connections: Map<string, MapConnection[]>
  warps: Map<string, Set<string>>
}

async function buildGraph(): Promise<MapGraph> {
  const [attributes, sources, wild] = await Promise.all([
    fetchRaw(ATTRIBUTES_PATH),
    fetchMapSources(),
    fetchWildEncounterData(),
  ])
  const connections = parseMapConnections(attributes)
  const constByLabel = new Map<string, string>()
  for (const m of attributes.matchAll(
    /^\s*map_attributes\s+(\w+)\s*,\s*([A-Z0-9_]+)\s*,/gm,
  ))
    constByLabel.set(m[1], m[2])

  const encounterKeys = new Set(wild.routes.map((r) => r.route))
  const pathByConst = new Map<string, string>()
  const parsed = sources.flatMap(({ path, source }) => {
    const warps = parseMapWarps(source)
    const key = warps && constByLabel.get(warps.label)
    if (!warps || !key) return []
    pathByConst.set(key, path)
    return [{ key, targets: warps.targets }]
  })

  const listed = (key: string) => {
    if (INDOOR_NAME.test(key)) return false
    if (encounterKeys.has(key) || /_(?:CITY|TOWN|ISLAND)$/.test(key))
      return true
    return /\/(?:dungeons|routes)\//.test(pathByConst.get(key) ?? '')
  }

  const warps = new Map<string, Set<string>>()
  const link = (from: string, to: string) => {
    const set = warps.get(from) ?? new Set<string>()
    set.add(to)
    warps.set(from, set)
  }
  for (const { key, targets } of parsed) {
    if (!listed(key)) continue
    for (const target of targets) {
      if (target === key || !listed(target)) continue
      link(key, target)
      link(target, key)
    }
  }
  return { connections, warps }
}

let graphPromise: Promise<MapGraph> | null = null
function getGraph(): Promise<MapGraph> {
  graphPromise ??= buildGraph().catch((err) => {
    graphPromise = null
    throw err
  })
  return graphPromise
}

let listing: { at: number; paths: Set<string> } | null = null
export async function listMapPaths(fresh = false): Promise<Set<string>> {
  if (!fresh && listing && Date.now() - listing.at < LISTING_TTL_MS)
    return listing.paths
  const storage = getSupabase().storage.from(MAP_BUCKET)
  const paths = new Set<string>()
  const { data: folders } = await storage.list('')
  for (const folder of folders ?? []) {
    const { data: files } = await storage.list(folder.name, { limit: 1000 })
    for (const file of files ?? []) paths.add(`${folder.name}/${file.name}`)
  }
  listing = { at: Date.now(), paths }
  return paths
}

export async function getLocationInfo(
  region: string,
  route: string,
): Promise<LocationInfo> {
  const [graph, paths, shrines] = await Promise.all([
    getGraph(),
    // A missing bucket just means no maps have been synced yet.
    listMapPaths().catch(() => new Set<string>()),
    getShrines().catch(() => [] as Shrine[]),
  ])
  const path = mapPath(region, route)
  const key = route.toUpperCase()
  const direct = new Set((graph.connections.get(key) ?? []).map((c) => c.route))
  return {
    mapUrl: paths.has(path)
      ? getSupabase().storage.from(MAP_BUCKET).getPublicUrl(path).data.publicUrl
      : null,
    connections: graph.connections.get(key) ?? [],
    warps: [...(graph.warps.get(key) ?? [])]
      .filter((w) => !direct.has(w))
      .sort(),
    shrines: shrines.filter(
      (s) => s.region === region.toLowerCase() && s.route === key,
    ),
  }
}

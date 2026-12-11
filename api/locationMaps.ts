import { fetchRaw } from './parser.js'
import { getSupabase } from './postgres.js'

export const MAP_BUCKET = 'location-maps'
const ATTRIBUTES_PATH = 'data/maps/attributes.asm'
const LISTING_TTL_MS = 5 * 60 * 1000

export interface MapConnection {
  direction: 'north' | 'south' | 'west' | 'east'
  route: string
}

export interface LocationInfo {
  mapUrl: string | null
  connections: MapConnection[]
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

let connectionsPromise: Promise<Map<string, MapConnection[]>> | null = null
function getConnections(): Promise<Map<string, MapConnection[]>> {
  connectionsPromise ??= fetchRaw(ATTRIBUTES_PATH)
    .then(parseMapConnections)
    .catch((err) => {
      connectionsPromise = null
      throw err
    })
  return connectionsPromise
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
  const [connections, paths] = await Promise.all([
    getConnections(),
    // A missing bucket just means no maps have been synced yet.
    listMapPaths().catch(() => new Set<string>()),
  ])
  const path = mapPath(region, route)
  return {
    mapUrl: paths.has(path)
      ? getSupabase().storage.from(MAP_BUCKET).getPublicUrl(path).data.publicUrl
      : null,
    connections: connections.get(route.toUpperCase()) ?? [],
  }
}

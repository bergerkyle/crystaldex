// Download Bulbapedia route/town maps and re-host them in the `location-maps`
// storage bucket as <region>/<ROUTE_KEY>.png.
//   - ROUTE_29 in johto -> File:Johto_Route_29_Map.png (ROUTE_119_SOUTH/NORTH
//     share the base route's map).
//   - VIOLET_CITY in johto -> File:Johto_Violet_City_Map.png (same for towns
//     and caves; floors such as UNION_CAVE_B1F share the cave's map).
//   - Already-uploaded maps are skipped unless `force` is set, and the run
//     stops at `budgetMs`, so repeated calls finish within a serverless limit.
import { createHash } from 'node:crypto'
import { fetchWildEncounterData } from './parser.js'
import { getSupabase } from './postgres.js'
import { EXTRA_LOCATIONS } from './shrineData.js'
import { MAP_BUCKET, listMapPaths, mapPath } from './locationMaps.js'

const WIKI_FILE_PATH =
  'https://bulbapedia.bulbagarden.net/wiki/Special:FilePath'
const REPO_RAW = 'https://raw.githubusercontent.com/bergerkyle/crystaldex/main'
const IMAGE_HOST = 'https://archives.bulbagarden.net/media/upload'
// Bulbapedia rejects anonymous/default agents and hotlinked image requests
// (403), so identify ourselves and send a same-site Referer.
const USER_AGENT =
  'Mozilla/5.0 (compatible; crystaldex-pokedex/1.0; +https://github.com/bergerkyle/crystaldex)'
const HEADERS = {
  'User-Agent': USER_AGENT,
  Referer: 'https://bulbapedia.bulbagarden.net/',
  Accept: 'application/json,image/png,image/*;q=0.8,*/*;q=0.5',
}
const CONCURRENCY = 4
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// Locations whose Bulbapedia map covers several upstream maps, is named
// differently (Tin Tower is Bell Tower in later games), or has no map of its
// own, so the nearby outdoor map is used instead.
const MAP_NAME_OVERRIDES: [RegExp, string][] = [
  [/^WHIRL_ISLAND_/, 'Whirl_Islands'],
  [/^TIN_TOWER_/, 'Bell_Tower'],
  [/^RUINS_OF_ALPH_/, 'Ruins_of_Alph'],
  [/^LAVARIDGE_DESERT$/, 'Route_111'],
  [/^CAVE_OF_ORIGIN/, 'Sootopolis_City'],
  [/^METEOR_TUNNEL_/, 'Meteor_Falls'],
  [/^CINNABAR_VOLCANO/, 'Cinnabar_Island'],
  [/^ZAPDOS_ROOST(?:_CAVE)?$/, 'Route_10'],
  [/^VERMILION_PORT$/, 'Vermilion_City'],
  [/^OLIVINE_PORT$/, 'Olivine_City'],
  [/^BURNED_TOWER_/, 'Brass_Tower'],
  [/^ICE_PATH_/, 'Route_44'],
  [/^SILVER_PASS$/, 'Lake_of_Rage'],
  [/^MT_CHIMNEY_/, 'Mt_Chimney'],
  [/^JIRACHI_NEST$/, 'Meteor_Falls'],
  [/^ILEX_(?:WEST|EAST)$/, 'Ilex_Forest'],
  [/^MOUNT_MORTAR_/, 'Mt_Mortar'],
  [/^SILVER_CAVE_/, 'Mt_Silver'],
  [/^MOUNT_MOON_SQUARE$/, 'Mt_Moon'],
  [/^BIRCHS_LAB$/, 'Littleroot_Town'],
  [/^(?:DESERT_SHRINE|REGIROCK_LAIR)$/, 'Desert_Ruins'],
  [/^MOSSDEEP_(?:SPACE_CENTER|STEVENS_HOUSE)$/, 'Mossdeep_City'],
  [/^MAUVILLE_GAME_CORNER$/, 'Mauville_City'],
  [/^METEOR_PEAK$/, 'Meteor_Falls'],
  [/^REGICE_LAIR$/, 'Route_105'],
  [/^REGISTEEL_LAIR$/, 'Route_120'],
  [/^RUSTBORO_DEVON_LAB_UPSTAIRS$/, 'Rustboro_City'],
  [/^BILLS_FAMILYS_HOUSE$/, 'Goldenrod_City'],
  [/^ELMS_LAB$/, 'New_Bark_Town'],
  [/^DRAGON_SHRINE$/, 'Dragons_Den'],
  [/^EVERGRANDE_DUNGEON_/, 'Ever_Grande_City'],
  [/^GOLDENROD_GAME_CORNER$/, 'Goldenrod_City'],
  [/^ROUTE_35_GOLDENROD_GATE$/, 'Goldenrod_City'],
  [/^MOLTRES_LAIR$/, 'Mt_Mortar'],
  [/^TEAM_ROCKET_BASE_/, 'Mahogany_Town'],
  [/^CELADON_(?:GAME_CORNER|MANSION)/, 'Celadon_City'],
  [/^PEWTER_MUSEUM_/, 'Pewter_City'],
  [/^OAKS_LAB$/, 'Pallet_Town'],
  [/^SILPH_CO_/, 'Saffron_City'],
  [/^MT_MOON_POKECENTER$/, 'Mt_Moon'],
  [/^DARK_CAVE_/, 'Dark_Cave'],
  [/^DESERT_RUIN_/, 'Desert_Ruins'],
  [/^SAFARI_ZONE_(?:SOUTH|EAST|NORTH|WEST)$/, 'Safari_Zone'],
]

function fileTitle(region: string, route: string): string | null {
  const name = region.charAt(0).toUpperCase() + region.slice(1)
  const m = route.match(/^ROUTE_(\d+)(?:_(?:NORTH|SOUTH))?$/)
  if (m) return `File:${name}_Route_${m[1]}_Map.png`
  // Everything else (towns, caves, ...): VIOLET_CITY -> Johto_Violet_City,
  // UNION_CAVE_B1F -> Johto_Union_Cave (floors share one map).
  const override = MAP_NAME_OVERRIDES.find(([re]) => re.test(route))
  if (override) return `File:${name}_${override[1]}_Map.png`
  const words = route
    .replace(/_B?_?\d+_?F$/, '')
    .split('_')
    .map((w) =>
      w === 'MT'
        ? 'Mt'
        : w === 'OF' || w === 'THE'
          ? w.toLowerCase()
          : w.charAt(0) + w.slice(1).toLowerCase(),
    )
  return `File:${name}_${words.join('_')}_Map.png`
}

// The MediaWiki API answers 403 to server traffic, but the image host serves
// files at a path derived from the MD5 of the filename, so build it directly.
function imageUrl(title: string): string {
  const file = title.replace(/^File:/, '')
  const hash = createHash('md5').update(file).digest('hex')
  return `${IMAGE_HOST}/${hash[0]}/${hash.slice(0, 2)}/${encodeURIComponent(file)}`
}

async function listEncounterLocations(): Promise<
  { region: string; route: string }[]
> {
  const supabase = getSupabase()
  const found = new Map<string, { region: string; route: string }>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('location_encounters')
      .select('region, route')
      .eq('method', 'fixed')
      .order('region')
      .order('route')
      .range(from, from + 999)
    if (error || !data?.length) break
    for (const r of data) found.set(`${r.region}:${r.route}`, r)
    if (data.length < 1000) break
  }
  return [...found.values()]
}

async function ensureBucket(): Promise<void> {
  const supabase = getSupabase()
  const { data } = await supabase.storage.getBucket(MAP_BUCKET)
  if (data) return
  const { error } = await supabase.storage.createBucket(MAP_BUCKET, {
    public: true,
    fileSizeLimit: '5MB',
  })
  if (error && !/exists/i.test(error.message)) {
    throw new Error(`Failed to create bucket: ${error.message}`)
  }
}

export interface MapSyncResult {
  uploaded: number
  alreadyPresent: number
  notAttempted: number
  missing: string[]
  complete: boolean
}

export async function syncLocationMaps(
  options: { force?: boolean; budgetMs?: number } = {},
): Promise<MapSyncResult> {
  const { force = false, budgetMs = Infinity } = options
  const startedAt = Date.now()
  const supabase = getSupabase()
  await ensureBucket()

  const { routes: wildRoutes } = await fetchWildEncounterData()
  // Fixed encounters (e.g. Zapdos Roost) have pages but no wild data.
  const routes: { region: string; route: string }[] = [...wildRoutes]
  const seen = new Set(routes.map((r) => `${r.region}:${r.route}`))
  for (const r of await listEncounterLocations()) {
    if (seen.has(`${r.region}:${r.route}`)) continue
    seen.add(`${r.region}:${r.route}`)
    routes.push(r)
  }
  for (const r of EXTRA_LOCATIONS) {
    if (seen.has(`${r.region}:${r.route}`)) continue
    seen.add(`${r.region}:${r.route}`)
    routes.push(r)
  }
  const wanted = routes.flatMap((r) => {
    const title = fileTitle(r.region, r.route)
    return title ? [{ region: r.region, route: r.route, title }] : []
  })
  const existing = force ? new Set<string>() : await listMapPaths(true)
  const todo = wanted.filter((w) => !existing.has(mapPath(w.region, w.route)))

  // Bulbapedia sometimes answers the first burst of requests with 403/429,
  // so retry with a growing delay.
  const fetchImage = async (
    url: string,
    title: string,
  ): Promise<Buffer | string> => {
    // Maps committed to the repo take priority (for files Bulbapedia blocks).
    const file = encodeURIComponent(title.replace(/^File:/, ''))
    const local = await fetchUrl(`${REPO_RAW}/${file}`, 1)
    if (typeof local !== 'string') return local
    const direct = await fetchUrl(url)
    if (typeof direct !== 'string') return direct
    // The hashed path misses files stored under an older name; Bulbapedia's
    // own redirect resolves those.
    const viaWiki = await fetchUrl(
      `${WIKI_FILE_PATH}/${encodeURIComponent(title.replace(/^File:/, ''))}`,
    )
    return typeof viaWiki === 'string' ? direct : viaWiki
  }
  const fetchUrl = async (
    url: string,
    attempts = 4,
  ): Promise<Buffer | string> => {
    let status = 0
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) await sleep(500 * 2 ** attempt)
      try {
        const res = await fetch(url, { headers: HEADERS })
        if (res.ok) return Buffer.from(await res.arrayBuffer())
        status = res.status
        if (status === 404) break
      } catch (err) {
        return `download failed: ${String(err)}`
      }
    }
    return `download failed: HTTP ${status}`
  }
  const downloads = new Map<string, Promise<Buffer | string>>()
  const download = (url: string, title: string) => {
    let pending = downloads.get(url)
    if (!pending) {
      pending = fetchImage(url, title)
      downloads.set(url, pending)
    }
    return pending
  }

  let uploaded = 0
  let next = 0
  let outOfTime = false
  const missing: string[] = []

  async function worker(): Promise<void> {
    while (next < todo.length) {
      if (Date.now() - startedAt > budgetMs) {
        outOfTime = true
        return
      }
      const { region, route, title } = todo[next++]
      const url = imageUrl(title)
      const bytes = await download(url, title)
      if (typeof bytes === 'string') {
        missing.push(`${region}:${route} (${title}: ${bytes})`)
        continue
      }
      const { error } = await supabase.storage
        .from(MAP_BUCKET)
        .upload(mapPath(region, route), bytes, {
          contentType: 'image/png',
          upsert: true,
        })
      if (error) missing.push(`${region}:${route} (upload: ${error.message})`)
      else uploaded += 1
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))

  return {
    uploaded,
    alreadyPresent: wanted.length - todo.length,
    notAttempted: routes.length - wanted.length,
    missing,
    complete: !outOfTime,
  }
}

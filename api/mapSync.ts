// Download Bulbapedia route/town maps and re-host them in the `location-maps`
// storage bucket as <region>/<ROUTE_KEY>.png.
//   - ROUTE_29 in johto -> File:Johto_Route_29_Map.png (ROUTE_119_SOUTH/NORTH
//     share the base route's map).
//   - VIOLET_CITY in johto -> File:Johto_Violet_City_Map.png (same for towns).
//   - Already-uploaded maps are skipped unless `force` is set, and the run
//     stops at `budgetMs`, so repeated calls finish within a serverless limit.
import { fetchWildEncounterData } from './parser.js'
import { getSupabase } from './postgres.js'
import { MAP_BUCKET, listMapPaths, mapPath } from './locationMaps.js'

const WIKI_API = 'https://bulbapedia.bulbagarden.net/w/api.php'
const USER_AGENT = 'crystaldex-pokedex (map sync script)'
const BATCH_SIZE = 50
const CONCURRENCY = 8

function fileTitle(region: string, route: string): string | null {
  const name = region.charAt(0).toUpperCase() + region.slice(1)
  const m = route.match(/^ROUTE_(\d+)(?:_(?:NORTH|SOUTH))?$/)
  if (m) return `File:${name}_Route_${m[1]}_Map.png`
  // Towns and cities: VIOLET_CITY -> File:Johto_Violet_City_Map.png
  if (/^[A-Z_]+_(?:TOWN|CITY)$/.test(route)) {
    const words = route
      .split('_')
      .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
    return `File:${name}_${words.join('_')}_Map.png`
  }
  return null
}

async function resolveUrls(titles: string[]): Promise<Map<string, string>> {
  const urls = new Map<string, string>()
  for (let i = 0; i < titles.length; i += BATCH_SIZE) {
    const batch = titles.slice(i, i + BATCH_SIZE)
    const params = new URLSearchParams({
      action: 'query',
      titles: batch.join('|'),
      prop: 'imageinfo',
      iiprop: 'url',
      redirects: '1',
      format: 'json',
    })
    const res = await fetch(`${WIKI_API}?${params}`, {
      headers: { 'User-Agent': USER_AGENT },
    })
    if (!res.ok) throw new Error(`Bulbapedia API failed (${res.status})`)
    const data = (await res.json()) as {
      query?: {
        normalized?: { from: string; to: string }[]
        redirects?: { from: string; to: string }[]
        pages?: Record<string, { title: string; imageinfo?: { url: string }[] }>
      }
    }
    const q = data.query
    const byTitle = new Map<string, string>()
    for (const page of Object.values(q?.pages ?? {})) {
      const url = page.imageinfo?.[0]?.url
      if (url) byTitle.set(page.title, url)
    }
    // Map each requested title through normalization and redirects.
    const hop = (t: string) =>
      q?.redirects?.find((r) => r.from === t)?.to ??
      q?.normalized?.find((n) => n.from === t)?.to ??
      t
    for (const title of batch) {
      const url = byTitle.get(hop(hop(title)))
      if (url) urls.set(title, url)
    }
  }
  return urls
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

  const { routes } = await fetchWildEncounterData()
  const wanted = routes.flatMap((r) => {
    const title = fileTitle(r.region, r.route)
    return title ? [{ region: r.region, route: r.route, title }] : []
  })
  const existing = force ? new Set<string>() : await listMapPaths(true)
  const todo = wanted.filter((w) => !existing.has(mapPath(w.region, w.route)))
  const urls = await resolveUrls([...new Set(todo.map((w) => w.title))])

  const downloads = new Map<string, Promise<Buffer | null>>()
  const download = (url: string) => {
    let pending = downloads.get(url)
    if (!pending) {
      pending = fetch(url, { headers: { 'User-Agent': USER_AGENT } })
        .then(async (res) =>
          res.ok ? Buffer.from(await res.arrayBuffer()) : null,
        )
        .catch(() => null)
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
      const url = urls.get(title)
      if (!url) {
        missing.push(`${region}:${route} (${title})`)
        continue
      }
      const bytes = await download(url)
      if (!bytes) {
        missing.push(`${region}:${route} (download failed)`)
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

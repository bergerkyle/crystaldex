// Populate items.icon_url from the upstream item pictures.
//   - gfx/items/*.png are 4-shade grayscale; data/items/pictures.asm gives each
//     item's picture and the two colours that replace its light and dark gray.
//   - Each recoloured icon is re-hosted in the `item-icons` storage bucket.
//   - TMs/HMs use the shared TM_HM disc in their move type's colours; those
//     discs are written to public/tm/<type>.png instead.
// Run: pnpm sync:icons   (requires the same Supabase env vars as the API sync)
import { mkdir, writeFile } from 'node:fs/promises'
import { PNG } from 'pngjs'
import {
  ITEM_CONSTANTS_PATH,
  REF,
  REPO,
  fetchItemCatalog,
  fetchMoveCatalog,
  fetchRaw,
  parseItemConstants,
  parseTmHm,
} from '../api/parser.js'
import { getSupabase } from '../api/postgres.js'

const BUCKET = 'item-icons'
const PICTURES_PATH = 'data/items/pictures.asm'
const PICTURE_FILES_PATH = 'data/items/picture_files.asm'
const NO_ITEM = 'NO_ITEM'
const TM_HM = 'TM_HM'

type Rgb = [number, number, number]
type Picture = { picture: string; light: Rgb; dark: Rgb }

for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile?.(file)
  } catch {
    // Missing env files are fine; on CI the vars are injected directly.
  }
}

// Pictures per pocket table, in the same order as the pockets in item_constants.
function parsePictureTables(source: string): Picture[][] {
  const tables: Picture[][] = []
  let current: Picture[] | null = null
  for (const line of source.split('\n')) {
    if (/^ItemPictures\w+:/.test(line) && !/^ItemPictures:/.test(line)) {
      current = []
      tables.push(current)
      continue
    }
    if (/^ItemPictureTypeColors:/.test(line)) break
    const m = line.match(
      /^\s*item_picture\s+([A-Z0-9_]+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/,
    )
    if (m && current) {
      const n = m.slice(2).map(Number)
      current.push({
        picture: m[1],
        light: [n[0], n[1], n[2]],
        dark: [n[3], n[4], n[5]],
      })
    }
  }
  return tables
}

// Two RGB lines per type; the type name is the comment on the second line.
function parseTypeColors(source: string): Map<string, { light: Rgb; dark: Rgb }> {
  const out = new Map<string, { light: Rgb; dark: Rgb }>()
  const start = source.indexOf('ItemPictureTypeColors:')
  if (start < 0) return out
  let pending: Rgb | null = null
  for (const line of source.slice(start).split('\n')) {
    const m = line.match(/^\s*RGB\s+(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:;\s*(\w+))?/)
    if (!m) continue
    const rgb: Rgb = [Number(m[1]), Number(m[2]), Number(m[3])]
    if (!pending) {
      pending = rgb
      continue
    }
    if (m[4]) out.set(m[4].toLowerCase(), { light: pending, dark: rgb })
    pending = null
  }
  return out
}

function parsePictureFiles(source: string): Map<string, string> {
  const files = new Map<string, string>()
  for (const line of source.split('\n')) {
    const m = line.match(
      /^\s*item_picture_file\s+([A-Z0-9_]+)\s*,\s*INCBIN\s+"gfx\/items\/([^".]+)\./,
    )
    if (m) files.set(m[1], m[2])
  }
  return files
}

const to8 = (c: number) => Math.round((c * 255) / 31)

// Swap the source's light/dark gray for the item's colours; white is transparent.
function recolor(png: PNG, light: Rgb, dark: Rgb): Buffer {
  const out = new PNG({ width: png.width, height: png.height })
  for (let i = 0; i < png.data.length; i += 4) {
    const v = png.data[i]
    let color: Rgb | null
    if (png.data[i + 3] === 0 || v > 212) color = null
    else if (v > 127) color = light
    else if (v > 42) color = dark
    else color = [0, 0, 0]
    if (!color) continue
    const solid = color === light || color === dark
    out.data[i] = solid ? to8(color[0]) : 0
    out.data[i + 1] = solid ? to8(color[1]) : 0
    out.data[i + 2] = solid ? to8(color[2]) : 0
    out.data[i + 3] = 255
  }
  return PNG.sync.write(out)
}

const pngCache = new Map<string, PNG>()
async function fetchPicturePng(file: string): Promise<PNG> {
  const cached = pngCache.get(file)
  if (cached) return cached
  const url = `https://raw.githubusercontent.com/${REPO}/${REF}/gfx/items/${file}.png`
  const res = await fetch(url, { headers: { 'User-Agent': 'crystaldex-pokedex' } })
  if (!res.ok) throw new Error(`Failed to fetch ${url} (${res.status})`)
  const png = PNG.sync.read(Buffer.from(await res.arrayBuffer()))
  pngCache.set(file, png)
  return png
}

async function ensureBucket(): Promise<void> {
  const supabase = getSupabase()
  const { data } = await supabase.storage.getBucket(BUCKET)
  if (data) return
  const { error } = await supabase.storage.createBucket(BUCKET, {
    public: true,
    fileSizeLimit: '1MB',
  })
  if (error && !/exists/i.test(error.message)) {
    throw new Error(`Failed to create bucket: ${error.message}`)
  }
}

async function main(): Promise<void> {
  const supabase = getSupabase()
  await ensureBucket()

  const [items, moves, constSource, picSource, fileSource] = await Promise.all([
    fetchItemCatalog(),
    fetchMoveCatalog(),
    fetchRaw(ITEM_CONSTANTS_PATH),
    fetchRaw(PICTURES_PATH),
    fetchRaw(PICTURE_FILES_PATH),
  ])

  const pictureFiles = parsePictureFiles(fileSource)
  const tables = parsePictureTables(picSource)
  const typeColors = parseTypeColors(picSource)
  const pockets = parseItemConstants(constSource)

  // Item key -> picture, matched by position within each pocket (the
  // comments in pictures.asm are unreliable).
  const pictureByKey = new Map<string, Picture>()
  tables.forEach((table, p) => {
    const keys = pockets[p] ?? []
    keys.forEach((key, i) => {
      const pic = table[i]
      if (pic) pictureByKey.set(key, pic)
    })
  })

  const moveTypeByKey = new Map(moves.map((m) => [m.key, m.type]))
  const tmTypeByLabel = new Map<string, string>()
  for (const def of parseTmHm(constSource)) {
    if (!def.label) continue
    const type = moveTypeByKey.get(def.move)
    if (type) tmTypeByLabel.set(def.label, type.toLowerCase())
  }

  const tmFile = pictureFiles.get(TM_HM)
  if (tmFile) {
    const tmPng = await fetchPicturePng(tmFile)
    await mkdir('public/tm', { recursive: true })
    for (const [type, { light, dark }] of typeColors) {
      await writeFile(`public/tm/${type}.png`, recolor(tmPng, light, dark))
    }
    console.log(`[icons] wrote ${typeColors.size} TM/HM type discs`)
  }

  let uploaded = 0
  const missing: string[] = []

  for (const item of items) {
    let file: string | undefined
    let colors: { light: Rgb; dark: Rgb } | undefined
    const tmType = tmTypeByLabel.get(item.key)
    if (tmType) {
      file = tmFile
      colors = typeColors.get(tmType)
    } else {
      const pic = pictureByKey.get(item.key)
      if (!pic || pic.picture === NO_ITEM) continue
      file = pictureFiles.get(pic.picture)
      colors = pic
    }
    if (!file || !colors) {
      missing.push(item.key)
      continue
    }

    const bytes = recolor(await fetchPicturePng(file), colors.light, colors.dark)
    const path = `${item.key}.png`
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(path, bytes, { contentType: 'image/png', upsert: true })
    if (uploadError) {
      missing.push(`${item.key} (upload: ${uploadError.message})`)
      continue
    }

    const publicUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data
      .publicUrl
    const { error: updateError } = await supabase
      .from('items')
      .update({ icon_url: publicUrl })
      .eq('key', item.key)
    if (updateError) {
      missing.push(`${item.key} (update: ${updateError.message})`)
      continue
    }
    uploaded += 1
  }

  console.log(`[icons] uploaded ${uploaded}/${items.length} item icons`)
  if (missing.length) {
    console.log(`[icons] ${missing.length} failed:`)
    for (const key of missing) console.log(`  - ${key}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})

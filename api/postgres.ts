// All Supabase database operations: sync and per-endpoint query functions.

import { execSync } from 'node:child_process'
import { EXTRA_LOCATIONS, syncShrines } from './shrineData.js'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import {
  type AbilityDef,
  type FixedEncounterEntry,
  type PokemonEncounter,
  type RouteEncounter,
  type EvosAttacks,
  type Evolution,
  type Move,
  type MoveDef,
  type PokemonEntry,
  type TreeNode,
  ITEM_CONSTANTS_PATH,
  TMHM_LEARN_PATH,
  parseUniversalTms,
  entriesFromTree,
  fetchAbilityCatalog,
  fetchEvosAttacks,
  fetchFixedEncounters,
  fetchItemCatalog,
  fetchItemScriptLocations,
  fetchMoveCatalog,
  fetchWildEncounterData,
  resetItemScriptLocationCache,
  resetWildEncounterCache,
  fetchRaw,
  fetchTree,
  normalizeKey,
  parseHeldItems,
  parseStats,
  parseTmHm,
  parseTmHmLearnset,
  parseEggMoves,
  EGG_MOVES_PATHS,
  resolveLearnsetReferences,
  parseShinyPalette,
  parseTypes,
  spriteUrl,
} from './parser.js'
import {
  fetchTrainerData,
  type TrainerCategory,
  type TrainerVariant,
  type TrainerDvs,
  type TrainerLocation,
  type TrainerMon,
  type TrainerTeam,
} from './trainerParser.js'
import { tutorsForMove, type MoveTutor } from './moveTutors.js'
import { SOURCE_SPECIES } from './sourceStats.js'

// ---------------------------------------------------------------------------
// Supabase client
// ---------------------------------------------------------------------------

let supabaseClient: SupabaseClient | null = null

function formatDateVersion(source: string): string | null {
  const parsed = new Date(source)
  if (Number.isNaN(parsed.getTime())) return null
  const year = String(parsed.getUTCFullYear() - 2026)
  const month = String(parsed.getUTCMonth() + 1).padStart(1, '0')
  const day = String(parsed.getUTCDate()).padStart(1, '0')
  return `${year}.${month}.${day}`
}

function resolveCommitDateVersion(): string {
  const envTimestamp =
    process.env.VERCEL_GIT_COMMIT_TIMESTAMP ??
    process.env.GIT_COMMIT_TIMESTAMP ??
    null
  if (envTimestamp) {
    const fromEnv = formatDateVersion(envTimestamp)
    if (fromEnv) return fromEnv
  }

  try {
    const commitIso = execSync('git log -1 --format=%cI', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim()
    const fromGit = formatDateVersion(commitIso)
    if (fromGit) return fromGit
  } catch {
    // Fall through to a deterministic fallback when git metadata is unavailable.
  }

  return '0.0.0'
}

const APP_VERSION = resolveCommitDateVersion()

export function getSupabase(): SupabaseClient {
  if (supabaseClient) return supabaseClient
  const url = process.env.NEXT_PUBLIC_CRYSTAL_SUPABASE_URL
  const key = process.env.CRYSTAL_SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error(
      'Missing NEXT_PUBLIC_CRYSTAL_SUPABASE_URL or CRYSTAL_SUPABASE_SERVICE_ROLE_KEY environment variable',
    )
  }
  supabaseClient = createClient(url, key, { auth: { persistSession: false } })
  return supabaseClient
}

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

export async function mapLimit<T>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (index < items.length) {
        await fn(items[index++])
      }
    },
  )
  await Promise.all(workers)
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size))
  }
  return out
}

// ---------------------------------------------------------------------------
// Row shapes
// ---------------------------------------------------------------------------

interface PokemonRow {
  name: string
  region: string
  type_1: string
  type_2: string
  hp: number
  attack: number
  defense: number
  special_attack: number
  special_defense: number
  speed: number
  front_sprite: string
  back_sprite: string
  shiny_color_1: string | null
  shiny_color_2: string | null
  stats_sha: string | null
  evos_sha: string | null
  front_sha: string | null
  back_sha: string | null
  ability_id: number | null
  ability_2_id: number | null
  hidden_ability_id: number | null
  held_item_1: string | null
  held_item_2: string | null
}

interface LocationEncounterRow {
  region: string
  route: string
  method: 'grass' | 'water' | 'fishing' | 'fixed' | 'headbutt' | 'rocksmash'
  rod: 'old' | 'good' | 'super' | null
  time: 'morn' | 'day' | 'nite' | null
  // Headbutt tree kind; only set for method 'headbutt'.
  tree?: 'common' | 'rare' | null
  pokemon_name: string
  pokemon_region: string
  rate: number
}

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

// Fetch the dataset from GitHub and fully refresh Supabase every run.
// This intentionally does not do incremental SHA-based diffing.
export async function syncDatabase(): Promise<{
  total: number
  changed: number
  removed: number
}> {
  const syncStartedAt = Date.now()
  console.log('[sync] start')

  const supabase = getSupabase()
  const tree = await fetchTree()
  const entries = entriesFromTree(tree)
  console.log(
    `[sync] fetched tree: ${tree.length} nodes, ${entries.length} pokemon entries`,
  )

  // Index blobs we need for parsing and sprite cache busting.
  const spriteShaByPath = new Map<string, string>()
  const evosShaByRegion = new Map<string, string>()
  const shinyPalByPath = new Set<string>()
  for (const node of tree) {
    if (node.type !== 'blob') continue
    if (node.path.startsWith('gfx/pokemon/') && node.path.endsWith('.png')) {
      spriteShaByPath.set(node.path, node.sha)
    } else if (
      node.path.startsWith('gfx/pokemon/') &&
      node.path.endsWith('/shiny.pal')
    ) {
      shinyPalByPath.add(node.path)
    } else {
      const evo = node.path.match(
        /^data\/pokemon\/evos_attacks_([a-z0-9]+)\.asm$/,
      )
      if (evo) evosShaByRegion.set(evo[1], node.sha)
    }
  }
  console.log(
    `[sync] indexed assets: sprites=${spriteShaByPath.size}, shiny_pals=${shinyPalByPath.size}, evo_files=${evosShaByRegion.size}`,
  )

  const [
    catalog,
    { abilities: abilityCatalog, speciesAbilities },
    itemCatalog,
  ] = await Promise.all([
    fetchMoveCatalog(),
    fetchAbilityCatalog(),
    fetchItemCatalog(),
  ])
  const validMoveKeys = new Set(catalog.map((c) => c.key))
  const validItemKeys = new Set(itemCatalog.map((i) => i.key))
  const eggMovesBySpecies = new Map<string, string[]>()
  for (const path of EGG_MOVES_PATHS) {
    for (const [key, moves] of parseEggMoves(await fetchRaw(path)))
      eggMovesBySpecies.set(key, moves)
  }
  console.log(
    `[sync] parsed move catalog: ${catalog.length} moves, ability catalog: ${abilityCatalog.length} abilities, item catalog: ${itemCatalog.length} items`,
  )
  const { data: existingItemIconRows, error: existingItemIconRowsError } =
    await supabase
      .from('items')
      .select('key, icon_url')
      .not('icon_url', 'is', null)
  if (existingItemIconRowsError) {
    throw new Error(
      `Load existing item icons failed: ${existingItemIconRowsError.message}`,
    )
  }
  const existingIconUrlByItemKey = new Map<string, string>()
  for (const row of existingItemIconRows ?? []) {
    if (row.icon_url) existingIconUrlByItemKey.set(row.key, row.icon_url)
  }
  console.log(
    `[sync] loaded existing item icons: ${existingIconUrlByItemKey.size}`,
  )

  // Build the TM/HM label map (move constant -> TM##/HM## + display order).
  const tmhmDefs = parseTmHm(await fetchRaw(ITEM_CONSTANTS_PATH))
  const tmhmMap = new Map(
    tmhmDefs.map((d) => [d.move, { label: d.label, sort: d.sort }]),
  )
  console.log(`[sync] parsed tm/hm mapping: ${tmhmDefs.length} entries`)
  const { moves: universalTms, excluded: noTmSpecies } = parseUniversalTms(
    await fetchRaw(TMHM_LEARN_PATH),
  )
  console.log(`[sync] parsed universal tms: ${universalTms.length} entries`)

  // Parse every evos_attacks file present in the repo on every sync.
  // Some Pokemon are defined in a different region file than their folder.
  const evoFileRegions = [...evosShaByRegion.keys()].sort()
  const evosBlocks = new Map<string, Map<string, EvosAttacks>>()
  await mapLimit(evoFileRegions, 8, async (region) => {
    evosBlocks.set(region, await fetchEvosAttacks(region, entries))
  })

  resolveLearnsetReferences(
    new Map(evoFileRegions.map((region) => [region, evosBlocks.get(region)!])),
  )

  const evosFallbackByPokemonKey = new Map<string, EvosAttacks>()
  for (const region of evoFileRegions) {
    const blocks = evosBlocks.get(region)
    if (!blocks) continue
    for (const [pokemonKey, evosAttacks] of blocks) {
      if (!evosFallbackByPokemonKey.has(pokemonKey)) {
        evosFallbackByPokemonKey.set(pokemonKey, evosAttacks)
      }
    }
  }
  console.log(
    `[sync] parsed evo/attack files=${evosBlocks.size}, indexed pokemon blocks=${evosFallbackByPokemonKey.size}`,
  )

  resetWildEncounterCache()
  resetItemScriptLocationCache()
  const [encounterData, fixedEncounterEntries] = await Promise.all([
    fetchWildEncounterData(),
    fetchFixedEncounters(
      tree,
      new Map(entries.map((e) => [normalizeKey(e.name), e])),
    ),
  ])
  const encounterRows: LocationEncounterRow[] = []
  for (const route of encounterData.routes) {
    for (const grass of route.grass) {
      for (const encounter of grass.encounters) {
        encounterRows.push({
          region: route.region,
          route: route.route,
          method: 'grass',
          rod: null,
          time: grass.time,
          pokemon_name: encounter.pokemon.name,
          pokemon_region: encounter.pokemon.region,
          rate: encounter.rate,
        })
      }
    }
    for (const encounter of route.water) {
      encounterRows.push({
        region: route.region,
        route: route.route,
        method: 'water',
        rod: null,
        time: null,
        pokemon_name: encounter.pokemon.name,
        pokemon_region: encounter.pokemon.region,
        rate: encounter.rate,
      })
    }
    for (const fishing of route.fishing) {
      for (const encounter of fishing.encounters) {
        encounterRows.push({
          region: route.region,
          route: route.route,
          method: 'fishing',
          rod: fishing.rod,
          time: fishing.time ?? null,
          pokemon_name: encounter.pokemon.name,
          pokemon_region: encounter.pokemon.region,
          rate: encounter.rate,
        })
      }
    }
    for (const headbutt of route.headbutt) {
      for (const encounter of headbutt.encounters) {
        encounterRows.push({
          region: route.region,
          route: route.route,
          method: 'headbutt',
          rod: null,
          time: null,
          tree: headbutt.tree,
          pokemon_name: encounter.pokemon.name,
          pokemon_region: encounter.pokemon.region,
          rate: encounter.rate,
        })
      }
    }
    for (const encounter of route.rockSmash) {
      encounterRows.push({
        region: route.region,
        route: route.route,
        method: 'rocksmash',
        rod: null,
        time: null,
        pokemon_name: encounter.pokemon.name,
        pokemon_region: encounter.pokemon.region,
        rate: encounter.rate,
      })
    }
  }
  for (const entry of fixedEncounterEntries) {
    encounterRows.push({
      region: entry.region,
      route: entry.route,
      method: 'fixed',
      rod: null,
      time: null,
      pokemon_name: entry.pokemon_name,
      pokemon_region: entry.pokemon_region,
      rate: 100,
    })
  }
  console.log(
    `[sync] parsed wild encounters: routes=${encounterData.routes.length}, rows=${encounterRows.length} (including ${fixedEncounterEntries.length} fixed)`,
  )

  // Build full write sets from source files.
  const upserts: PokemonRow[] = []
  const evoWrites: { name: string; evolutions: Evolution[]; moves: Move[] }[] =
    []
  const tmhmWrites: {
    name: string
    rows: { move_key: string; label: string; sort: number }[]
  }[] = []

  await mapLimit(entries, 16, async (entry) => {
    const frontSha =
      spriteShaByPath.get(`gfx/pokemon/${entry.name}/front.png`) ?? null
    const backSha =
      spriteShaByPath.get(`gfx/pokemon/${entry.name}/back.png`) ?? null
    const pokemonKey = normalizeKey(entry.name)
    const preferredRegion = entry.region === 'beta' ? 'alt' : entry.region
    const block =
      (preferredRegion
        ? evosBlocks.get(preferredRegion)?.get(pokemonKey)
        : undefined) ?? evosFallbackByPokemonKey.get(pokemonKey)
    evoWrites.push({
      name: entry.name,
      evolutions: block?.evolutions ?? [],
      moves: block?.moves ?? [],
    })

    // Read base_stats file for stats and tm/hm learnset.
    const source = await fetchRaw(entry.path)
    const stats = parseStats(source)
    if (!stats) throw new Error(`Could not parse base stats for ${entry.path}`)
    const types = parseTypes(source)
    if (!types) throw new Error(`Could not parse types for ${entry.path}`)

    // Wild held items; drop any key not present in the catalog to keep the FK
    // to `items` valid.
    const heldItems = parseHeldItems(source)
    const heldItem1 =
      heldItems.item1 && validItemKeys.has(heldItems.item1)
        ? heldItems.item1
        : null
    const heldItem2 =
      heldItems.item2 && validItemKeys.has(heldItems.item2)
        ? heldItems.item2
        : null

    const shinyPath = `gfx/pokemon/${entry.name}/shiny.pal`
    let shinyColor1: string | null = null
    let shinyColor2: string | null = null
    if (shinyPalByPath.has(shinyPath)) {
      const shinySource = await fetchRaw(shinyPath)
      const shinyPalette = parseShinyPalette(shinySource)
      if (shinyPalette) {
        shinyColor1 = shinyPalette.color1
        shinyColor2 = shinyPalette.color2
      }
    }

    upserts.push({
      name: entry.name,
      region: entry.region,
      type_1: types.primary,
      type_2: types.secondary,
      hp: stats.hp,
      attack: stats.attack,
      defense: stats.defense,
      special_attack: stats.specialAttack,
      special_defense: stats.specialDefense,
      speed: stats.speed,
      front_sprite: spriteUrl(entry.name, 'front', frontSha ?? undefined),
      back_sprite: spriteUrl(entry.name, 'back', backSha ?? undefined),
      shiny_color_1: shinyColor1,
      shiny_color_2: shinyColor2,
      stats_sha: null,
      evos_sha: null,
      front_sha: null,
      back_sha: null,
      // Ability slots are resolved after abilities are inserted.
      ability_id: null,
      ability_2_id: null,
      hidden_ability_id: null,
      held_item_1: heldItem1,
      held_item_2: heldItem2,
    })

    // TMs/HMs/tutors are no longer listed when learned by level-up or
    // universal, so merge those in.
    const tmMoves = new Set(parseTmHmLearnset(source))
    for (const mv of block?.moves ?? []) {
      if (tmhmMap.has(mv.move)) tmMoves.add(mv.move)
    }
    if (!noTmSpecies.has(pokemonKey)) {
      for (const mv of universalTms) tmMoves.add(mv)
    }
    const rows = [...tmMoves]
      .filter((mv) => validMoveKeys.has(mv))
      .map((mv) => {
        const info = tmhmMap.get(mv)
        return {
          move_key: mv,
          label: info?.label ?? '',
          sort: info?.sort ?? 9999,
        }
      })
    tmhmWrites.push({ name: entry.name, rows })
  })
  console.log(
    `[sync] built write sets: pokemon=${upserts.length}, evo_sets=${evoWrites.length}, tmhm_sets=${tmhmWrites.length}`,
  )

  // Egg moves are listed on base species only; evolved forms inherit them.
  const eggMovesByName = new Map<string, Set<string>>()
  const addEggMoves = (name: string, moves: string[]) => {
    const set = eggMovesByName.get(name) ?? new Set<string>()
    for (const mv of moves) if (validMoveKeys.has(mv)) set.add(mv)
    eggMovesByName.set(name, set)
  }
  const evosByName = new Map(evoWrites.map((e) => [e.name, e.evolutions]))
  for (const entry of entries) {
    const moves = eggMovesBySpecies.get(normalizeKey(entry.name))
    if (!moves?.length) continue
    const queue = [entry.name]
    const seen = new Set(queue)
    while (queue.length > 0) {
      const name = queue.shift()!
      addEggMoves(name, moves)
      for (const ev of evosByName.get(name) ?? []) {
        if (seen.has(ev.to.name)) continue
        seen.add(ev.to.name)
        queue.push(ev.to.name)
      }
    }
  }
  const eggMoveRows = [...eggMovesByName].flatMap(([name, moves]) =>
    [...moves].map((move_key) => ({ pokemon_name: name, move_key })),
  )

  // Full refresh: clear tables, then repopulate from source.
  console.log('[sync] clearing database tables')
  const clearEggMoves = await supabase
    .from('pokemon_egg_moves')
    .delete()
    .gt('id', 0)
  if (clearEggMoves.error)
    throw new Error(`Clear egg moves failed: ${clearEggMoves.error.message}`)
  const clearTmhm = await supabase.from('pokemon_tmhm').delete().gt('id', 0)
  if (clearTmhm.error)
    throw new Error(`Clear tm/hm failed: ${clearTmhm.error.message}`)
  const clearPokeMoves = await supabase
    .from('pokemon_moves')
    .delete()
    .gt('id', 0)
  if (clearPokeMoves.error)
    throw new Error(`Clear learnset failed: ${clearPokeMoves.error.message}`)
  const clearEvos = await supabase.from('evolutions').delete().gt('id', 0)
  if (clearEvos.error)
    throw new Error(`Clear evolutions failed: ${clearEvos.error.message}`)
  const clearPokemon = await supabase.from('pokemon').delete().neq('name', '')
  if (clearPokemon.error)
    throw new Error(`Clear pokemon failed: ${clearPokemon.error.message}`)
  const clearMoves = await supabase.from('moves').delete().neq('key', '')
  if (clearMoves.error)
    throw new Error(`Clear moves failed: ${clearMoves.error.message}`)
  const clearAbilities = await supabase.from('abilities').delete().gt('id', 0)
  if (clearAbilities.error)
    throw new Error(`Clear abilities failed: ${clearAbilities.error.message}`)
  // Cleared after pokemon (which reference items) to satisfy the FK.
  const clearItems = await supabase.from('items').delete().neq('key', '')
  if (clearItems.error)
    throw new Error(`Clear items failed: ${clearItems.error.message}`)
  const clearEncounters = await supabase
    .from('location_encounters')
    .delete()
    .gt('id', 0)
  if (clearEncounters.error)
    throw new Error(
      `Clear location encounters failed: ${clearEncounters.error.message}`,
    )
  const clearTrainers = await supabase.from('trainers').delete().neq('key', '')
  if (clearTrainers.error)
    throw new Error(`Clear trainers failed: ${clearTrainers.error.message}`)
  console.log('[sync] clear complete')

  console.log('[sync] inserting move catalog')
  for (const batch of chunk(catalog, 500)) {
    const { error } = await supabase.from('moves').insert(batch)
    if (error) throw new Error(`Insert moves catalog failed: ${error.message}`)
  }

  // Insert abilities and build key->id map for linking to pokemon.
  console.log('[sync] inserting abilities')
  const { data: insertedAbilities, error: abilitiesInsertError } =
    await supabase
      .from('abilities')
      .insert(
        abilityCatalog.map((a: AbilityDef) => ({
          name: a.name,
          description: a.description,
        })),
      )
      .select('id, name')
  if (abilitiesInsertError)
    throw new Error(`Insert abilities failed: ${abilitiesInsertError.message}`)
  const abilityIdByName = new Map<string, number>()
  for (const row of insertedAbilities ?? [])
    abilityIdByName.set(row.name, row.id)
  const abilityIdByKey = new Map<string, number>()
  for (const ability of abilityCatalog) {
    const id = abilityIdByName.get(ability.name)
    if (id !== undefined) abilityIdByKey.set(ability.key, id)
  }
  console.log(`[sync] inserted abilities: ${insertedAbilities?.length ?? 0}`)

  // Resolve the ability slot ids for each pokemon upsert row.
  const abilityId = (key: string | null | undefined): number | null =>
    key ? (abilityIdByKey.get(key) ?? null) : null
  const pokemonInserts = upserts.map((row) => {
    const slots = speciesAbilities.get(normalizeKey(row.name))
    return {
      ...row,
      ability_id: abilityId(slots?.ability1),
      ability_2_id: abilityId(slots?.ability2),
      hidden_ability_id: abilityId(slots?.hidden),
    }
  })

  // Items must exist before pokemon rows reference them via held-item FKs.
  console.log('[sync] inserting item catalog')
  const itemRows = itemCatalog.map((item) => ({
    ...item,
    icon_url: existingIconUrlByItemKey.get(item.key) ?? null,
  }))
  for (const batch of chunk(itemRows, 500)) {
    const { error } = await supabase.from('items').insert(batch)
    if (error) throw new Error(`Insert items catalog failed: ${error.message}`)
  }

  console.log('[sync] inserting pokemon rows')
  for (const batch of chunk(pokemonInserts, 500)) {
    const { error } = await supabase.from('pokemon').insert(batch)
    if (error) throw new Error(`Insert pokemon failed: ${error.message}`)
  }

  const evoRows = evoWrites.flatMap((e) =>
    e.evolutions.map((ev) => ({
      pokemon_name: e.name,
      method: ev.method,
      level: ev.level ?? null,
      item: ev.item ?? null,
      condition: ev.condition ?? null,
      to_name: ev.to.name,
      to_region: ev.to.region,
    })),
  )
  for (const batch of chunk(evoRows, 500)) {
    const { error } = await supabase.from('evolutions').insert(batch)
    if (error) throw new Error(`Insert evolutions failed: ${error.message}`)
  }
  console.log(`[sync] inserted evolutions: ${evoRows.length} rows`)

  // Learnset rows link a Pokémon to a move in the shared catalog.
  let skippedMoves = 0
  const learnsetRows = evoWrites.flatMap((e) =>
    e.moves
      .filter((mv) => {
        const known = validMoveKeys.has(mv.move)
        if (!known) skippedMoves++
        return known
      })
      .map((mv) => ({
        pokemon_name: e.name,
        move_key: mv.move,
        level: mv.level,
      })),
  )
  for (const batch of chunk(learnsetRows, 500)) {
    const { error } = await supabase.from('pokemon_moves').insert(batch)
    if (error) throw new Error(`Insert learnset failed: ${error.message}`)
  }
  console.log(`[sync] inserted level-up learnset rows: ${learnsetRows.length}`)
  if (skippedMoves > 0) {
    console.warn(`Skipped ${skippedMoves} learnset entries with unknown moves.`)
  }

  const tmhmRows = tmhmWrites.flatMap((t) =>
    t.rows.map((r) => ({
      pokemon_name: t.name,
      move_key: r.move_key,
      label: r.label,
      sort: r.sort,
    })),
  )
  for (const batch of chunk(eggMoveRows, 500)) {
    const { error } = await supabase.from('pokemon_egg_moves').insert(batch)
    if (error) throw new Error(`Insert egg moves failed: ${error.message}`)
  }
  console.log(`[sync] inserted egg move rows: ${eggMoveRows.length}`)

  for (const batch of chunk(tmhmRows, 500)) {
    const { error } = await supabase.from('pokemon_tmhm').insert(batch)
    if (error) throw new Error(`Insert tm/hm failed: ${error.message}`)
  }
  console.log(`[sync] inserted tm/hm rows: ${tmhmRows.length}`)

  for (const batch of chunk(encounterRows, 500)) {
    const { error } = await supabase.from('location_encounters').insert(batch)
    if (error)
      throw new Error(`Insert location encounters failed: ${error.message}`)
  }
  console.log(
    `[sync] inserted location encounter rows: ${encounterRows.length}`,
  )

  const trainerData = await fetchTrainerData(tree, entries)
  const trainerClasses = new Map(trainerData.classes.map((c) => [c.key, c]))
  const trainerRows = trainerData.trainers.map((trainer, index) => {
    const cls = trainerClasses.get(trainer.classKey)!
    return {
      key: trainer.key,
      sort: index,
      class_key: trainer.classKey,
      class_name: cls.name,
      name: trainer.name,
      double: trainer.double,
      category: trainer.category,
      region: trainer.region,
      locations: trainer.locations,
      pic_url: cls.picUrl,
      sprite_url: trainer.spriteUrl,
      group_key: trainer.group,
      variant: trainer.variant,
      class_items: cls.items,
      base_reward: cls.baseReward,
      class_dvs: cls.dvs,
      ev_tier: cls.evTier,
      ev_shape: cls.evShape,
      normal_team: trainer.normal,
      hard_team: trainer.hard,
    }
  })
  for (const batch of chunk(trainerRows, 100)) {
    const { error } = await supabase.from('trainers').insert(batch)
    if (error) throw new Error(`Insert trainers failed: ${error.message}`)
  }
  console.log(`[sync] inserted trainers: ${trainerRows.length}`)

  try {
    console.log(`[sync] stored shrines: ${await syncShrines()}`)
  } catch (err) {
    console.error('[sync] shrines failed:', err)
  }

  const durationMs = Date.now() - syncStartedAt
  console.log(`[sync] complete in ${durationMs}ms`)

  return { total: entries.length, changed: upserts.length, removed: 0 }
}

// ---------------------------------------------------------------------------
// Read queries
// ---------------------------------------------------------------------------

export interface PokemonListItem {
  name: string
  region: string
  frontSprite: string
  shinyPalette: { color1: string; color2: string } | null
  types: string[]
  stats: {
    hp: number
    attack: number
    defense: number
    specialAttack: number
    specialDefense: number
    speed: number
  }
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

export async function listPokemon(): Promise<PokemonListItem[]> {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('pokemon')
    .select(
      'name, region, front_sprite, type_1, type_2, shiny_color_1, shiny_color_2, hp, attack, defense, special_attack, special_defense, speed',
    )
    .order('name')
  if (error) throw new Error(error.message)
  return (data ?? []).map((row) => ({
    name: row.name,
    region: row.region,
    frontSprite: row.front_sprite,
    stats: {
      hp: row.hp,
      attack: row.attack,
      defense: row.defense,
      specialAttack: row.special_attack,
      specialDefense: row.special_defense,
      speed: row.speed,
    },
    shinyPalette:
      row.shiny_color_1 && row.shiny_color_2
        ? { color1: row.shiny_color_1, color2: row.shiny_color_2 }
        : null,
    types: row.type_1 === row.type_2 ? [row.type_1] : [row.type_1, row.type_2],
  }))
}

export async function listItems(): Promise<ItemListItem[]> {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('items')
    .select('key, name, description, icon_url')
    .order('name')
  if (error) throw new Error(error.message)

  return (data ?? []).map((row) => ({
    key: row.key,
    name: row.name,
    description: row.description ?? '',
    iconUrl: row.icon_url ?? null,
  }))
}

export async function getItem(key: string): Promise<ItemDetail | null> {
  const supabase = getSupabase()
  const normalizedKey = key.toUpperCase()

  const [{ data: item, error: itemError }, { mapsByItem, martsByItem }] =
    await Promise.all([
      supabase
        .from('items')
        .select('key, name, description, icon_url')
        .eq('key', normalizedKey)
        .maybeSingle(),
      fetchItemScriptLocations(),
    ])

  if (itemError) throw new Error(itemError.message)
  if (!item) return null

  const { data: holders, error: holdersError } = await supabase
    .from('pokemon')
    .select('name, region, held_item_1, held_item_2')
    .or(`held_item_1.eq.${normalizedKey},held_item_2.eq.${normalizedKey}`)
    .order('name')
  if (holdersError) throw new Error(holdersError.message)

  const wildHolders = (holders ?? []).map((pokemon) => {
    let rate = 0
    if (pokemon.held_item_1 === normalizedKey) rate += 37.5
    if (pokemon.held_item_2 === normalizedKey) rate += 12.5
    return {
      name: pokemon.name,
      region: pokemon.region,
      rate,
    }
  })

  return {
    key: item.key,
    name: item.name,
    description: item.description ?? '',
    iconUrl: item.icon_url ?? null,
    maps: mapsByItem.get(normalizedKey) ?? [],
    marts: martsByItem.get(normalizedKey) ?? [],
    wildHolders,
  }
}

export interface PokemonDetail {
  name: string
  region: string
  types: string[]
  stats: {
    hp: number
    attack: number
    defense: number
    specialAttack: number
    specialDefense: number
    speed: number
  }
  sourceComparison: {
    statDiffs: Partial<Record<string, number>>
    sourceTypes: string[] | null
  } | null
  evolutions: {
    method: string
    level?: number
    item?: string
    itemName?: string
    itemDescription?: string
    condition?: string
    to: { name: string; region: string }
  }[]
  evolutionSources: {
    method: string
    level?: number
    item?: string
    itemName?: string
    itemDescription?: string
    condition?: string
    from: { name: string; region: string }
  }[]
  moves: {
    level: number
    key: string
    name: string
    description: string
    power: number
    type: string
    category: string
    accuracy: number
    pp: number
  }[]
  eggMoves: {
    key: string
    name: string
    description: string
    power: number
    type: string
    category: string
    accuracy: number
    pp: number
  }[]
  tmMoves: {
    label: string
    key: string
    name: string
    description: string
    power: number
    type: string
    category: string
    accuracy: number
    pp: number
  }[]
  sprites: { front: string; back: string }
  shinyPalette: { color1: string; color2: string } | null
  abilities: { name: string; description: string; hidden: boolean }[]
  heldItems: {
    key: string
    name: string
    description: string
    rate: number
  }[]
  encounters: PokemonEncounter[]
}

export interface EncounterRoute extends RouteEncounter {}

function sameTypes(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i])
}

// Compare DB values against the reference species data from the .h files.
// DB regional forms are prefixed: a = Alolan, g = Galarian, h = Hisuian.
function regionalSource(key: string) {
  const suffix = { a: 'alola', g: 'galar', h: 'hisui' }[key[0]]
  return suffix ? SOURCE_SPECIES[`${key.slice(1)}${suffix}`] : undefined
}

export function compareWithSource(
  name: string,
  types: string[],
  stats: Record<string, number>,
): PokemonDetail['sourceComparison'] {
  const key = normalizeKey(name)
  // Not the Unown letter form; it has no source counterpart.
  if (key === 'unownx') return null
  // DB megas are "<name>x"/"<name>y"; source uses "<name>mega[x|y]".
  const base = key.replace(/[xy]$/, '')
  const src =
    SOURCE_SPECIES[key] ??
    SOURCE_SPECIES[`${base}mega${key.slice(base.length)}`] ??
    SOURCE_SPECIES[`${base}mega`] ??
    regionalSource(key)
  if (!src) return null
  const statDiffs: Record<string, number> = {}
  for (const [k, v] of Object.entries(stats)) {
    const diff = v - (src.stats as Record<string, number>)[k]
    if (diff !== 0) statDiffs[k] = diff
  }
  return {
    statDiffs,
    sourceTypes: sameTypes(types, src.types) ? null : src.types,
  }
}

export async function getPokemon(name: string): Promise<PokemonDetail | null> {
  const supabase = getSupabase()

  const { data: p, error } = await supabase
    .from('pokemon')
    .select('*')
    .eq('name', name)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!p) return null

  const [evoRes, evoSourceRes, moveRes, tmhmRes, eggRes, encounterRes] =
    await Promise.all([
      supabase
        .from('evolutions')
        .select('*')
        .eq('pokemon_name', name)
        .order('id'),
      supabase.from('evolutions').select('*').eq('to_name', name).order('id'),
      supabase
        .from('pokemon_moves')
        .select('level, move_key')
        .eq('pokemon_name', name)
        .order('level'),
      supabase
        .from('pokemon_tmhm')
        .select('label, sort, move_key')
        .eq('pokemon_name', name)
        .order('sort'),
      supabase
        .from('pokemon_egg_moves')
        .select('move_key')
        .eq('pokemon_name', name)
        .order('id'),
      supabase
        .from('location_encounters')
        .select('region, route, method, rod, time, tree, rate')
        .eq('pokemon_name', name)
        .order('region')
        .order('route'),
    ])
  if (evoRes.error) throw new Error(evoRes.error.message)
  if (evoSourceRes.error) throw new Error(evoSourceRes.error.message)
  if (moveRes.error) throw new Error(moveRes.error.message)
  if (tmhmRes.error) throw new Error(tmhmRes.error.message)
  if (eggRes.error) throw new Error(eggRes.error.message)
  if (encounterRes.error) throw new Error(encounterRes.error.message)

  const sourceNames = [
    ...new Set((evoSourceRes.data ?? []).map((row) => row.pokemon_name)),
  ]
  const sourceRegionsByName = new Map<string, string>()
  if (sourceNames.length > 0) {
    const { data: sourcePokemon, error: sourcePokemonError } = await supabase
      .from('pokemon')
      .select('name, region')
      .in('name', sourceNames)
    if (sourcePokemonError) throw new Error(sourcePokemonError.message)
    for (const row of sourcePokemon ?? [])
      sourceRegionsByName.set(row.name, row.region)
  }

  // Resolve every item referenced by held-item slots or evolution triggers to
  // its display name + description in one lookup.
  const itemKeys = new Set<string>()
  if (p.held_item_1) itemKeys.add(p.held_item_1)
  if (p.held_item_2) itemKeys.add(p.held_item_2)
  for (const row of evoRes.data ?? []) if (row.item) itemKeys.add(row.item)
  for (const row of evoSourceRes.data ?? [])
    if (row.item) itemKeys.add(row.item)

  const itemsByKey = new Map<string, { name: string; description: string }>()
  if (itemKeys.size > 0) {
    const { data: items, error: itemsError } = await supabase
      .from('items')
      .select('key, name, description')
      .in('key', [...itemKeys])
    if (itemsError) throw new Error(itemsError.message)
    for (const item of items ?? [])
      itemsByKey.set(item.key, {
        name: item.name,
        description: item.description,
      })
  }

  const heldItemSlots: { key: string | null; rate: number }[] = [
    { key: p.held_item_1 ?? null, rate: 37.5 },
    { key: p.held_item_2 ?? null, rate: 12.5 },
  ]
  const heldItems = heldItemSlots
    .filter((slot): slot is { key: string; rate: number } => Boolean(slot.key))
    .map((slot) => {
      const info = itemsByKey.get(slot.key)
      return {
        key: slot.key,
        name: info?.name ?? slot.key,
        description: info?.description ?? '',
        rate: slot.rate,
      }
    })

  const moveKeys = new Set<string>()
  for (const row of moveRes.data ?? []) moveKeys.add(row.move_key)
  for (const row of tmhmRes.data ?? []) moveKeys.add(row.move_key)
  for (const row of eggRes.data ?? []) moveKeys.add(row.move_key)

  const moveDefsByKey = new Map<string, MoveDef>()
  if (moveKeys.size > 0) {
    const { data: defs, error: defsError } = await supabase
      .from('moves')
      .select('key, name, description, power, type, category, accuracy, pp')
      .in('key', [...moveKeys])
    if (defsError) throw new Error(defsError.message)
    for (const def of defs ?? []) moveDefsByKey.set(def.key, def as MoveDef)
  }

  // Ability slots in display order: ability 1, ability 2, then hidden.
  const abilitySlots: { id: number | null; hidden: boolean }[] = [
    { id: p.ability_id ?? null, hidden: false },
    { id: p.ability_2_id ?? null, hidden: false },
    { id: p.hidden_ability_id ?? null, hidden: true },
  ]
  const abilityIds = [
    ...new Set(
      abilitySlots
        .map((slot) => slot.id)
        .filter((id): id is number => id !== null),
    ),
  ]
  const abilitiesById = new Map<number, { name: string; description: string }>()
  if (abilityIds.length > 0) {
    const { data: abilityRows, error: abilityError } = await supabase
      .from('abilities')
      .select('id, name, description')
      .in('id', abilityIds)
    if (abilityError) throw new Error(abilityError.message)
    for (const row of abilityRows ?? [])
      abilitiesById.set(row.id, {
        name: row.name,
        description: row.description,
      })
  }
  // Drop empty slots and repeat entries (e.g. ability 2 equal to ability 1).
  const seenAbilities = new Set<string>()
  const abilities: { name: string; description: string; hidden: boolean }[] = []
  for (const slot of abilitySlots) {
    const info = slot.id !== null ? abilitiesById.get(slot.id) : undefined
    if (!info) continue
    const dedupeKey = `${info.name}|${slot.hidden}`
    if (seenAbilities.has(dedupeKey)) continue
    seenAbilities.add(dedupeKey)
    abilities.push({ ...info, hidden: slot.hidden })
  }

  const dbTypes: string[] =
    p.type_1 === p.type_2 ? [p.type_1] : [p.type_1, p.type_2]
  const dbStats = {
    hp: p.hp,
    attack: p.attack,
    defense: p.defense,
    specialAttack: p.special_attack,
    specialDefense: p.special_defense,
    speed: p.speed,
  }

  return {
    name: p.name,
    region: p.region,
    types: dbTypes,
    stats: dbStats,
    sourceComparison: compareWithSource(p.name, dbTypes, dbStats),
    evolutions: (evoRes.data ?? []).map((e) => ({
      method: e.method,
      level: e.level ?? undefined,
      item: e.item ?? undefined,
      itemName: e.item
        ? (itemsByKey.get(e.item)?.name ?? undefined)
        : undefined,
      itemDescription: e.item
        ? (itemsByKey.get(e.item)?.description ?? undefined)
        : undefined,
      condition: e.condition ?? undefined,
      to: { name: e.to_name, region: e.to_region },
    })),
    evolutionSources: (evoSourceRes.data ?? []).map((e) => ({
      method: e.method,
      level: e.level ?? undefined,
      item: e.item ?? undefined,
      itemName: e.item
        ? (itemsByKey.get(e.item)?.name ?? undefined)
        : undefined,
      itemDescription: e.item
        ? (itemsByKey.get(e.item)?.description ?? undefined)
        : undefined,
      condition: e.condition ?? undefined,
      from: {
        name: e.pokemon_name,
        region: sourceRegionsByName.get(e.pokemon_name) ?? '',
      },
    })),
    moves: (moveRes.data ?? []).map((row) => {
      const move = moveDefsByKey.get(row.move_key)
      return {
        level: row.level,
        key: row.move_key,
        name: move?.name ?? row.move_key,
        description: move?.description ?? '',
        power: move?.power ?? 0,
        type: move?.type ?? '',
        category: move?.category ?? '',
        accuracy: move?.accuracy ?? 0,
        pp: move?.pp ?? 0,
      }
    }),
    eggMoves: (eggRes.data ?? []).map((row) => {
      const move = moveDefsByKey.get(row.move_key)
      return {
        key: row.move_key,
        name: move?.name ?? row.move_key,
        description: move?.description ?? '',
        power: move?.power ?? 0,
        type: move?.type ?? '',
        category: move?.category ?? '',
        accuracy: move?.accuracy ?? 0,
        pp: move?.pp ?? 0,
      }
    }),
    tmMoves: (tmhmRes.data ?? []).map((row) => {
      const move = moveDefsByKey.get(row.move_key)
      return {
        label: row.label,
        key: row.move_key,
        name: move?.name ?? row.move_key,
        description: move?.description ?? '',
        power: move?.power ?? 0,
        type: move?.type ?? '',
        category: move?.category ?? '',
        accuracy: move?.accuracy ?? 0,
        pp: move?.pp ?? 0,
      }
    }),
    sprites: { front: p.front_sprite, back: p.back_sprite },
    shinyPalette:
      p.shiny_color_1 && p.shiny_color_2
        ? { color1: p.shiny_color_1, color2: p.shiny_color_2 }
        : null,
    abilities,
    heldItems,
    encounters: (encounterRes.data ?? []).map((row) => ({
      region: row.region,
      route: row.route,
      method: row.method,
      rod: row.rod ?? undefined,
      tree: row.tree ?? undefined,
      rate: row.rate,
      time: row.time ?? undefined,
    })),
  }
}

export async function listEncounterRoutes(): Promise<EncounterRoute[]> {
  const supabase = getSupabase()
  const pageSize = 1000
  const rows: {
    region: string
    route: string
    method: 'grass' | 'water' | 'fishing' | 'fixed' | 'headbutt' | 'rocksmash'
    rod: 'old' | 'good' | 'super' | null
    time: 'morn' | 'day' | 'nite' | null
    tree: 'common' | 'rare' | null
    rate: number
    pokemon_name: string
    pokemon_region: string
  }[] = []

  for (let page = 0; ; page += 1) {
    const from = page * pageSize
    const to = from + pageSize - 1
    const { data, error } = await supabase
      .from('location_encounters')
      .select(
        'region, route, method, rod, time, tree, rate, pokemon_name, pokemon_region',
      )
      .order('region')
      .order('route')
      .order('method')
      .order('time')
      .order('id')
      .range(from, to)
    if (error) throw new Error(error.message)
    if (!data || data.length === 0) break
    rows.push(...data)
    if (data.length < pageSize) break
  }

  const routesByKey = new Map<string, EncounterRoute>()
  for (const row of rows) {
    const key = `${row.region}:${row.route}`
    const existing: EncounterRoute = routesByKey.get(key) ?? {
      region: row.region,
      route: row.route,
      grass: [],
      water: [],
      fishing: [],
      fixed: [],
      headbutt: [],
      rockSmash: [],
    }

    if (row.method === 'grass' && row.time) {
      let grass = existing.grass.find((entry) => entry.time === row.time)
      if (!grass) {
        grass = { time: row.time, encounters: [] }
        existing.grass.push(grass)
      }
      grass.encounters.push({
        pokemon: { name: row.pokemon_name, region: row.pokemon_region },
        rate: row.rate,
      })
    }

    if (row.method === 'water') {
      existing.water.push({
        pokemon: { name: row.pokemon_name, region: row.pokemon_region },
        rate: row.rate,
      })
    }

    if (row.method === 'fishing' && row.rod) {
      let fishing = existing.fishing.find(
        (entry) =>
          entry.rod === row.rod && entry.time === (row.time ?? undefined),
      )
      if (!fishing) {
        fishing = {
          rod: row.rod,
          time: row.time ?? undefined,
          encounters: [],
        }
        existing.fishing.push(fishing)
      }
      fishing.encounters.push({
        pokemon: { name: row.pokemon_name, region: row.pokemon_region },
        rate: row.rate,
      })
    }

    if (row.method === 'headbutt' && row.tree) {
      let headbutt = existing.headbutt.find((entry) => entry.tree === row.tree)
      if (!headbutt) {
        headbutt = { tree: row.tree, encounters: [] }
        existing.headbutt.push(headbutt)
      }
      headbutt.encounters.push({
        pokemon: { name: row.pokemon_name, region: row.pokemon_region },
        rate: row.rate,
      })
    }

    if (row.method === 'rocksmash') {
      existing.rockSmash.push({
        pokemon: { name: row.pokemon_name, region: row.pokemon_region },
        rate: row.rate,
      })
    }

    if (row.method === 'fixed') {
      existing.fixed.push({
        pokemon: { name: row.pokemon_name, region: row.pokemon_region },
        rate: row.rate,
      })
    }

    routesByKey.set(key, existing)
  }

  for (const { region, route } of EXTRA_LOCATIONS) {
    const key = `${region}:${route}`
    if (routesByKey.has(key)) continue
    routesByKey.set(key, {
      region,
      route,
      grass: [],
      water: [],
      fishing: [],
      fixed: [],
      headbutt: [],
      rockSmash: [],
    })
  }

  return [...routesByKey.values()]
}

export async function listMoves(): Promise<MoveDef[]> {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('moves')
    .select(
      'key, name, description, power, type, category, accuracy, pp, target, flags',
    )
    .order('name')
  if (error) throw new Error(error.message)
  return (data ?? []) as MoveDef[]
}

export interface MoveLearner {
  name: string
  region: string
  detail: string
}

export interface MoveDetail extends MoveDef {
  tutors: MoveTutor[]
  learners: {
    levelUp: MoveLearner[]
    tm: MoveLearner[]
    tutor: MoveLearner[]
    egg: MoveLearner[]
  }
}

export async function getMove(key: string): Promise<MoveDetail | null> {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('moves')
    .select(
      'key, name, description, power, type, category, accuracy, pp, target, flags',
    )
    .eq('key', key)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null

  const [levelRes, tmRes, eggRes] = await Promise.all([
    supabase
      .from('pokemon_moves')
      .select('pokemon_name, level')
      .eq('move_key', key)
      .order('level'),
    supabase
      .from('pokemon_tmhm')
      .select('pokemon_name, label, sort')
      .eq('move_key', key)
      .order('sort'),
    supabase
      .from('pokemon_egg_moves')
      .select('pokemon_name')
      .eq('move_key', key)
      .order('pokemon_name'),
  ])
  if (levelRes.error) throw new Error(levelRes.error.message)
  if (tmRes.error) throw new Error(tmRes.error.message)
  if (eggRes.error) throw new Error(eggRes.error.message)

  const names = [
    ...new Set([
      ...(levelRes.data ?? []).map((r) => r.pokemon_name),
      ...(tmRes.data ?? []).map((r) => r.pokemon_name),
      ...(eggRes.data ?? []).map((r) => r.pokemon_name),
    ]),
  ]
  const regionByName = new Map<string, string>()
  for (const batch of chunk(names, 200)) {
    const { data: rows, error: rowsError } = await supabase
      .from('pokemon')
      .select('name, region')
      .in('name', batch)
    if (rowsError) throw new Error(rowsError.message)
    for (const r of rows ?? []) regionByName.set(r.name, r.region)
  }

  const toLearner = (name: string, detail: string): MoveLearner => ({
    name,
    region: regionByName.get(name) ?? '',
    detail,
  })
  return {
    ...(data as MoveDef),
    tutors: tutorsForMove(key),
    learners: {
      levelUp: (levelRes.data ?? []).map((r) =>
        toLearner(r.pokemon_name, `Lv. ${r.level}`),
      ),
      tm: (tmRes.data ?? [])
        .filter((r) => r.label)
        .map((r) => toLearner(r.pokemon_name, r.label)),
      tutor: (tmRes.data ?? [])
        .filter((r) => !r.label)
        .map((r) => toLearner(r.pokemon_name, 'Tutor')),
      egg: (eggRes.data ?? []).map((r) => toLearner(r.pokemon_name, 'Egg')),
    },
  }
}

export async function getAbout(): Promise<{
  version: string
  lastSynced: string | null
}> {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('pokemon')
    .select('updated_at')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return { version: APP_VERSION, lastSynced: data?.updated_at ?? null }
}

// ---------------------------------------------------------------------------
// Trainers
// ---------------------------------------------------------------------------

export interface TrainerListItem {
  key: string
  name: string
  classKey: string
  className: string
  category: TrainerCategory
  region: string
  locations: TrainerLocation[]
  picUrl: string | null
  spriteUrl: string | null
  double: boolean
  partySize: number
  variantCount: number
}

interface TrainerRow {
  key: string
  class_key: string
  class_name: string
  name: string
  double: boolean
  category: TrainerListItem['category']
  region: string
  locations: TrainerLocation[]
  pic_url: string | null
  sprite_url: string | null
  group_key: string
  variant: TrainerVariant | null
  class_items: string[]
  base_reward: number
  class_dvs: TrainerDvs
  ev_tier: number
  ev_shape: number
  normal_team: TrainerTeam
  hard_team: TrainerTeam | null
}

export interface TrainerMonDetail extends TrainerMon {
  speciesRegion: string
  frontSprite: string | null
  types: string[]
  baseStats: {
    hp: number
    attack: number
    defense: number
    specialAttack: number
    specialDefense: number
    speed: number
  } | null
  // Level-up learnset, only for Pokémon without explicit moves.
  learnset: { level: number; move: string }[]
  itemInfo: { key: string; name: string; iconUrl: string | null } | null
}

export interface TrainerVariantDetail {
  key: string
  variant: TrainerVariant | null
  normal: { mons: TrainerMonDetail[]; randomCount: number | null }
  hard: { mons: TrainerMonDetail[]; randomCount: number | null } | null
}

export interface TrainerDetail extends Omit<
  TrainerListItem,
  'partySize' | 'variantCount'
> {
  baseReward: number
  classDvs: TrainerDvs
  evTier: number
  evShape: number
  classItems: { key: string; name: string; iconUrl: string | null }[]
  moves: Record<
    string,
    {
      name: string
      type: string
      category: string
      power: number
      accuracy: number
      pp: number
      target: string
    }
  >
  // One entry per party the trainer can use, ordered by progression.
  variants: TrainerVariantDetail[]
}

export async function listTrainers(): Promise<TrainerListItem[]> {
  const supabase = getSupabase()
  const pageSize = 500
  const rows: TrainerRow[] = []
  for (let page = 0; ; page += 1) {
    const { data, error } = await supabase
      .from('trainers')
      .select(
        'key, class_key, class_name, name, double, category, region, locations, pic_url, sprite_url, group_key, normal_team',
      )
      .order('sort')
      .range(page * pageSize, page * pageSize + pageSize - 1)
    if (error) throw new Error(error.message)
    rows.push(...((data ?? []) as unknown as TrainerRow[]))
    if (!data || data.length < pageSize) break
  }
  const variantCounts = new Map<string, number>()
  for (const row of rows) {
    variantCounts.set(
      row.group_key,
      (variantCounts.get(row.group_key) ?? 0) + 1,
    )
  }
  // Variants of one fight are listed once, under their primary trainer.
  return rows
    .filter((row) => row.key === row.group_key)
    .map((row) => ({
      key: row.key,
      name: row.name,
      classKey: row.class_key,
      className: row.class_name,
      category: row.category,
      region: row.region,
      locations: row.locations,
      picUrl: row.pic_url,
      spriteUrl: row.sprite_url,
      double: row.double,
      partySize: row.normal_team.randomCount ?? row.normal_team.mons.length,
      variantCount: variantCounts.get(row.group_key) ?? 1,
    }))
}

export async function getTrainer(key: string): Promise<TrainerDetail | null> {
  const supabase = getSupabase()
  const { data, error } = await supabase
    .from('trainers')
    .select('*')
    .eq('key', key)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const requested = data as unknown as TrainerRow

  const { data: groupData, error: groupError } = await supabase
    .from('trainers')
    .select('*')
    .eq('group_key', requested.group_key)
  if (groupError) throw new Error(groupError.message)
  const rows = ((groupData ?? []) as unknown as TrainerRow[]).sort(
    (a, b) => (a.variant?.order ?? 0) - (b.variant?.order ?? 0),
  )
  const row = rows.find((r) => r.key === r.group_key) ?? requested

  const teams = rows
    .flatMap((r) => [r.normal_team, r.hard_team])
    .filter((team): team is TrainerTeam => team !== null)
  const allMons = teams.flatMap((team) => team.mons)
  const speciesNames = [...new Set(allMons.map((mon) => mon.species))]
  const itemKeys = [
    ...new Set([
      ...row.class_items,
      ...allMons.map((mon) => mon.item).filter((i): i is string => !!i),
    ]),
  ]
  const moveKeys = [...new Set(allMons.flatMap((mon) => mon.moves ?? []))]
  const defaultMoveSpecies = [
    ...new Set(allMons.filter((mon) => !mon.moves).map((mon) => mon.species)),
  ]

  const [pokemonRes, itemsRes, learnsetRes] = await Promise.all([
    speciesNames.length
      ? supabase
          .from('pokemon')
          .select(
            'name, region, front_sprite, type_1, type_2, hp, attack, defense, special_attack, special_defense, speed',
          )
          .in('name', speciesNames)
      : Promise.resolve({ data: [], error: null }),
    itemKeys.length
      ? supabase.from('items').select('key, name, icon_url').in('key', itemKeys)
      : Promise.resolve({ data: [], error: null }),
    defaultMoveSpecies.length
      ? supabase
          .from('pokemon_moves')
          .select('pokemon_name, move_key, level')
          .in('pokemon_name', defaultMoveSpecies)
          .order('level')
          .order('id')
      : Promise.resolve({ data: [], error: null }),
  ])
  if (pokemonRes.error) throw new Error(pokemonRes.error.message)
  if (itemsRes.error) throw new Error(itemsRes.error.message)
  if (learnsetRes.error) throw new Error(learnsetRes.error.message)

  const learnsetMoveKeys = (learnsetRes.data ?? []).map((m) => m.move_key)
  const allMoveKeys = [...new Set([...moveKeys, ...learnsetMoveKeys])]
  const movesRes = allMoveKeys.length
    ? await supabase
        .from('moves')
        .select('key, name, type, category, power, accuracy, pp, target')
        .in('key', allMoveKeys)
    : { data: [], error: null }
  if (movesRes.error) throw new Error(movesRes.error.message)

  const pokemonByName = new Map((pokemonRes.data ?? []).map((p) => [p.name, p]))
  const itemByKey = new Map(
    (itemsRes.data ?? []).map((i) => [
      i.key,
      { key: i.key, name: i.name, iconUrl: i.icon_url ?? null },
    ]),
  )
  const learnsetBySpecies = new Map<string, { level: number; move: string }[]>()
  for (const entry of learnsetRes.data ?? []) {
    const list = learnsetBySpecies.get(entry.pokemon_name) ?? []
    list.push({ level: entry.level, move: entry.move_key })
    learnsetBySpecies.set(entry.pokemon_name, list)
  }

  const enrichTeam = (team: TrainerTeam) => ({
    randomCount: team.randomCount,
    mons: team.mons.map((mon): TrainerMonDetail => {
      const pokemon = pokemonByName.get(mon.species)
      return {
        ...mon,
        speciesRegion: pokemon?.region ?? '',
        frontSprite: pokemon?.front_sprite ?? null,
        types: pokemon
          ? pokemon.type_1 === pokemon.type_2
            ? [pokemon.type_1]
            : [pokemon.type_1, pokemon.type_2]
          : [],
        baseStats: pokemon
          ? {
              hp: pokemon.hp,
              attack: pokemon.attack,
              defense: pokemon.defense,
              specialAttack: pokemon.special_attack,
              specialDefense: pokemon.special_defense,
              speed: pokemon.speed,
            }
          : null,
        learnset: mon.moves ? [] : (learnsetBySpecies.get(mon.species) ?? []),
        itemInfo: mon.item ? (itemByKey.get(mon.item) ?? null) : null,
      }
    }),
  })

  return {
    key: row.key,
    name: row.name,
    classKey: row.class_key,
    className: row.class_name,
    category: row.category,
    region: row.region,
    locations: row.locations,
    picUrl: row.pic_url,
    spriteUrl: row.sprite_url,
    double: row.double,
    baseReward: row.base_reward,
    classDvs: row.class_dvs,
    evTier: row.ev_tier,
    evShape: row.ev_shape,
    classItems: row.class_items.flatMap((k) => itemByKey.get(k) ?? []),
    moves: Object.fromEntries(
      (movesRes.data ?? []).map((m) => [
        m.key,
        {
          name: m.name,
          type: m.type,
          category: m.category,
          power: m.power,
          accuracy: m.accuracy,
          pp: m.pp,
          target: m.target,
        },
      ]),
    ),
    variants: rows.map((r) => ({
      key: r.key,
      variant: r.variant,
      normal: enrichTeam(r.normal_team),
      hard: r.hard_team ? enrichTeam(r.hard_team) : null,
    })),
  }
}

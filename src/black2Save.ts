// Party reader/writer for Pokémon Black 2 (Gen 5) saves, including the
// Boundless Black 2 romhack's 1 MB layout. That layout is a standard 512 KB
// B2W2 save followed by a hack-specific extension (B2DEXEXT / B2DEXNAV
// sectors) and a mirror of the main save starting at MIRROR_OFFSET. Only the
// party is touched; everything else is passed through byte for byte.

import dex from './data/black2Dex.json'

const PARTY_BLOCK = 0x18e00
const PARTY_BLOCK_LENGTH = 0x534
const PARTY_CHECKSUM = 0x19336
const PARTY_CHECKSUM_MIRROR = 0x36234
// The block checksums are listed in a table that carries its own CRC.
const CHECKSUM_TABLE = 0x36200
const CHECKSUM_TABLE_LENGTH = 0xb4
const CHECKSUM_TABLE_CRC = 0x362c2
const PARTY_COUNT = 0x18e04
const PARTY_MONS = 0x18e08
const PKM_SIZE = 220
export const PARTY_LENGTH = 6
export const NUM_MOVES = 4
export const MAX_EV = 252
const MIRROR_OFFSET = 0xc5000
const MAIN_SIZE = 0x80000

const SHUFFLE = [
  [0, 1, 2, 3], [0, 1, 3, 2], [0, 2, 1, 3], [0, 3, 1, 2], [0, 2, 3, 1],
  [0, 3, 2, 1], [1, 0, 2, 3], [1, 0, 3, 2], [2, 0, 1, 3], [3, 0, 1, 2],
  [2, 0, 3, 1], [3, 0, 2, 1], [1, 2, 0, 3], [1, 3, 0, 2], [2, 1, 0, 3],
  [3, 1, 0, 2], [2, 3, 0, 1], [3, 2, 0, 1], [1, 2, 3, 0], [1, 3, 2, 0],
  [2, 1, 3, 0], [3, 1, 2, 0], [2, 3, 1, 0], [3, 2, 1, 0],
]

export const NATURES = [
  'Hardy', 'Lonely', 'Brave', 'Adamant', 'Naughty', 'Bold', 'Docile',
  'Relaxed', 'Impish', 'Lax', 'Timid', 'Hasty', 'Serious', 'Jolly', 'Naive',
  'Modest', 'Mild', 'Quiet', 'Bashful', 'Rash', 'Calm', 'Gentle', 'Sassy',
  'Careful', 'Quirky',
]

type SpeciesEntry = [string, number[], number, number[], number]
type MoveEntry = [string, number, number, number, number, number]

const SPECIES = dex.species as unknown as Record<string, SpeciesEntry>
const MOVES = dex.moves as unknown as Record<string, MoveEntry>
const ABILITIES = dex.abilities as Record<string, string>
const ITEMS = dex.items as Record<string, string>
const EXP = dex.exp as Record<string, number[]>

export const speciesName = (id: number) => SPECIES[id]?.[0]
export const moveInfo = (id: number) => {
  const m = MOVES[id]
  return m && {
    name: m[0],
    type: dex.types[m[1]],
    category: dex.cats[m[2]],
    power: m[3],
    accuracy: m[4],
    pp: m[5],
  }
}
export const itemName = (id: number) => ITEMS[id]
export const itemOptions = () =>
  Object.entries(ITEMS).map(([id, name]) => ({ id: Number(id), name }))
export const abilityName = (id: number) => ABILITIES[id]
export const speciesOptions = () =>
  Object.entries(SPECIES).map(([id, s]) => ({ id: Number(id), name: s[0] }))
export const moveOptions = () =>
  Object.entries(MOVES).map(([id, m]) => ({ id: Number(id), name: m[0] }))

// The ability slot is a single byte, so ids above 255 cannot be stored.
export function abilityChoices(species: number) {
  const s = SPECIES[species]
  if (!s) return []
  const normal = s[3].map((id) => ({ id, hidden: false }))
  return [...normal, ...(s[4] ? [{ id: s[4], hidden: true }] : [])].filter(
    (a) => a.id <= 0xff,
  )
}

export interface PartyMon {
  species: number
  level: number
  item: number // 0 for none
  nature: number
  ability: number
  hiddenAbility: boolean
  evs: number[] // HP, Atk, Def, Spe, SpA, SpD (save order)
  moves: number[]
  pp: number[]
  // Untouched decrypted data; edits are applied on top of it when writing.
  raw: Uint8Array
}

export interface Black2Save {
  data: Uint8Array
  party: PartyMon[]
}

function crc16(data: Uint8Array, start: number, length: number): number {
  let crc = 0xffff
  for (let i = start; i < start + length; i++) {
    crc ^= data[i] << 8
    for (let b = 0; b < 8; b++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc
}

const view = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength)

function* prng(seed: number) {
  let s = seed >>> 0
  for (;;) {
    s = (Math.imul(s, 0x41c64e6d) + 0x6073) >>> 0
    yield s >>> 16
  }
}

function xorCrypt(d: Uint8Array, start: number, end: number, seed: number) {
  const v = view(d)
  const rng = prng(seed)
  for (let i = start; i < end; i += 2) {
    v.setUint16(i, v.getUint16(i, true) ^ rng.next().value!, true)
  }
}

function checksum(d: Uint8Array): number {
  const v = view(d)
  let sum = 0
  for (let i = 8; i < 0x88; i += 2) sum = (sum + v.getUint16(i, true)) & 0xffff
  return sum
}

function shuffleIndex(pv: number) {
  return ((pv >>> 13) & 31) % 24
}

// Stored -> decrypted, canonical block order.
export function decryptPk5(stored: Uint8Array): Uint8Array {
  const v = view(stored)
  const pv = v.getUint32(0, true)
  const out = new Uint8Array(stored)
  xorCrypt(out, 8, 0x88, v.getUint16(6, true))
  const order = SHUFFLE[shuffleIndex(pv)]
  const blocks = out.slice(8, 0x88)
  for (let i = 0; i < 4; i++) {
    out.set(blocks.subarray(order[i] * 32, order[i] * 32 + 32), 8 + i * 32)
  }
  xorCrypt(out, 0x88, PKM_SIZE, pv)
  return out
}

export function encryptPk5(plain: Uint8Array): Uint8Array {
  const out = new Uint8Array(plain)
  const v = view(out)
  const pv = v.getUint32(0, true)
  v.setUint16(6, checksum(out), true)
  const order = SHUFFLE[shuffleIndex(pv)]
  for (let i = 0; i < 4; i++) {
    out.set(plain.subarray(8 + i * 32, 40 + i * 32), 8 + order[i] * 32)
  }
  xorCrypt(out, 8, 0x88, v.getUint16(6, true))
  xorCrypt(out, 0x88, PKM_SIZE, pv)
  return out
}

export function growthExp(species: number, level: number): number {
  const rate = SPECIES[species]?.[2] ?? 2
  return EXP[rate][level - 1]
}

// Returns HP, Atk, Def, Spe, SpA, SpD.
export function calcStats(mon: PartyMon, ivs: number[]): number[] {
  const base = SPECIES[mon.species]?.[1] ?? [1, 1, 1, 1, 1, 1]
  const b = [base[0], base[1], base[2], base[5], base[3], base[4]]
  const up = Math.floor(mon.nature / 5)
  const down = mon.nature % 5
  return b.map((bs, i) => {
    const core = Math.floor(
      ((2 * bs + ivs[i] + Math.floor(mon.evs[i] / 4)) * mon.level) / 100,
    )
    if (i === 0) return core + mon.level + 10
    const stat = core + 5
    if (up === down) return stat
    if (i - 1 === up) return Math.floor((stat * 110) / 100)
    if (i - 1 === down) return Math.floor((stat * 90) / 100)
    return stat
  })
}

const readIvs = (raw: Uint8Array) => {
  const word = view(raw).getUint32(0x38, true)
  return Array.from({ length: 6 }, (_, i) => (word >>> (5 * i)) & 31)
}

function readMon(stored: Uint8Array): PartyMon {
  const raw = decryptPk5(stored)
  const v = view(raw)
  return {
    species: v.getUint16(8, true),
    level: raw[0x8c],
    item: v.getUint16(0xa, true),
    nature: raw[0x41],
    ability: raw[0x15],
    hiddenAbility: (raw[0x42] & 1) !== 0,
    evs: Array.from(raw.subarray(0x18, 0x1e)),
    moves: Array.from({ length: NUM_MOVES }, (_, i) =>
      v.getUint16(0x28 + 2 * i, true),
    ),
    pp: Array.from(raw.subarray(0x30, 0x34)),
    raw,
  }
}

function writeMon(mon: PartyMon): Uint8Array {
  const raw = new Uint8Array(mon.raw)
  const v = view(raw)
  const original = readMon(encryptPk5(mon.raw))
  const speciesChanged = original.species !== mon.species
  const statsChanged =
    speciesChanged ||
    original.level !== mon.level ||
    original.nature !== mon.nature ||
    original.evs.some((ev, i) => ev !== mon.evs[i])
  v.setUint16(8, mon.species, true)
  if (speciesChanged) {
    raw[0x40] = 0
    // Un-nicknamed Pokémon store their species name as the nickname.
    if (!(v.getUint32(0x38, true) & 0x80000000)) {
      const name = (SPECIES[mon.species]?.[0] ?? '').slice(0, 10)
      for (let i = 0; i < 11; i++) {
        v.setUint16(0x48 + 2 * i, i < name.length ? name.charCodeAt(i) : 0xffff, true)
      }
    }
  }
  v.setUint16(0xa, mon.item, true)
  raw[0x15] = mon.ability
  raw[0x42] = (raw[0x42] & ~1) | (mon.hiddenAbility ? 1 : 0)
  raw[0x41] = mon.nature
  mon.evs.forEach((ev, i) => (raw[0x18 + i] = ev))
  mon.moves.forEach((m, i) => v.setUint16(0x28 + 2 * i, m, true))
  mon.pp.forEach((p, i) => (raw[0x30 + i] = p))
  if (statsChanged) {
    if (original.level !== mon.level || speciesChanged) {
      v.setUint32(0x10, growthExp(mon.species, mon.level), true)
    }
    raw[0x8c] = mon.level
    const stats = calcStats(mon, readIvs(raw))
    v.setUint16(0x8e, stats[0], true)
    stats.forEach((s, i) => v.setUint16(0x90 + 2 * i, s, true))
  }
  return encryptPk5(raw)
}

function partyChecksumOk(d: Uint8Array, base: number): boolean {
  const stored = view(d).getUint16(base + PARTY_CHECKSUM, true)
  return crc16(d, base + PARTY_BLOCK, PARTY_BLOCK_LENGTH) === stored
}

function tableChecksumOk(d: Uint8Array, base: number): boolean {
  const stored = view(d).getUint16(base + CHECKSUM_TABLE_CRC, true)
  return crc16(d, base + CHECKSUM_TABLE, CHECKSUM_TABLE_LENGTH) === stored
}

export function parseBlack2Save(buffer: ArrayBuffer): Black2Save {
  const data = new Uint8Array(buffer.slice(0))
  if (data.length < MAIN_SIZE) {
    throw new Error('This file is too small to be a Black 2 save (.sav).')
  }
  if (!partyChecksumOk(data, 0) || !tableChecksumOk(data, 0)) {
    throw new Error(
      'Party checksum mismatch: this is not a valid Black 2 / White 2 save.',
    )
  }
  const count = Math.min(data[PARTY_COUNT], PARTY_LENGTH)
  const party = Array.from({ length: count }, (_, i) => {
    const at = PARTY_MONS + i * PKM_SIZE
    return readMon(data.slice(at, at + PKM_SIZE))
  })
  return { data, party }
}

export function writeBlack2Save(
  save: Black2Save,
  party: PartyMon[],
): Uint8Array {
  const d = new Uint8Array(save.data)
  const bases = [0]
  // The hack keeps a second full copy of the save; keep it in sync if intact.
  if (
    d.length >= MIRROR_OFFSET + PARTY_CHECKSUM_MIRROR + 2 &&
    partyChecksumOk(d, MIRROR_OFFSET)
  ) {
    bases.push(MIRROR_OFFSET)
  }
  for (const base of bases) {
    party.forEach((mon, i) => {
      d.set(writeMon(mon), base + PARTY_MONS + i * PKM_SIZE)
    })
    const crc = crc16(d, base + PARTY_BLOCK, PARTY_BLOCK_LENGTH)
    view(d).setUint16(base + PARTY_CHECKSUM, crc, true)
    view(d).setUint16(base + PARTY_CHECKSUM_MIRROR, crc, true)
    view(d).setUint16(
      base + CHECKSUM_TABLE_CRC,
      crc16(d, base + CHECKSUM_TABLE, CHECKSUM_TABLE_LENGTH),
      true,
    )
  }
  return d
}

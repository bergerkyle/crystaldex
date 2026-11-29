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
export const MAX_EV_TOTAL = 510
export const MAX_IV = 31
const MIRROR_OFFSET = 0xc5000
const MAIN_SIZE = 0x80000

// Boundless Black 2 binds its B2DEXEXT sectors to the main save: header bytes
// 0x34-0x54 hold a SHA-256 of the main save's blocks, and 0x54-0x74 hold a
// SHA-256 of the sector itself. Both must be resealed after any edit.
const SAVE_COUNTER = 0x362b4
const SAVE_TABLE_WITH_FOOTER = 0xc4
const EXT_SECTORS = [0x80000, 0xa0000]
const EXT_MAGIC = 'B2DEXEXT'
const EXT_HEADER_SIZE = 0x80
const EXT_BINDING_HASH = 0x34
const EXT_SELF_HASH = 0x54
const EXT_BINDING_SALT = 'B2DEX-native-v2\0'
// [offset, size] of each main-save block, in checksum-table order.
const SAVE_BLOCKS: [number, number][] = [
  [0x0, 0x3e0],
  ...Array.from({ length: 24 }, (_, i): [number, number] => [0x400 + 0x1000 * i, 0xff0]),
  [0x18400, 0x9ec], [0x18e00, 0x534], [0x19400, 0xb0], [0x19500, 0xa8],
  [0x19600, 0x1338], [0x1aa00, 0x7c4], [0x1b200, 0xd54], [0x1c000, 0x94],
  [0x1c100, 0x658], [0x1c800, 0xa94], [0x1d300, 0x1ac], [0x1d500, 0x3ec],
  [0x1d900, 0x5c], [0x1da00, 0x1e0], [0x1dc00, 0xa8], [0x1dd00, 0x460],
  [0x1e200, 0x1400], [0x1f700, 0x2a4], [0x1fa00, 0xe0], [0x1fb00, 0x34c],
  [0x1ff00, 0x4e0], [0x20400, 0xf8], [0x20500, 0x2fc], [0x20800, 0x94],
  [0x20900, 0x35c], [0x20d00, 0x1d4], [0x20f00, 0x1e0], [0x21100, 0xf0],
  [0x21200, 0x1b4], [0x21400, 0x4dc], [0x21900, 0x34], [0x21a00, 0x3c],
  [0x21b00, 0x1ac], [0x21d00, 0xb90], [0x22900, 0xac], [0x22a00, 0x850],
  [0x23300, 0x284], [0x23600, 0x10], [0x23700, 0xa8], [0x23800, 0x16c],
  [0x23a00, 0x80], [0x23b00, 0xfc], [0x23c00, 0x16a8], [0x25300, 0x498],
  [0x25800, 0x60], [0x25900, 0xfc], [0x25a00, 0x3e4], [0x25e00, 0xf0],
  ...Array.from({ length: 16 }, (_, i): [number, number] => [0x25f00 + 0x1000 * i, 0xff0]),
  [0x35f00, 0x290],
]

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

export function abilityChoices(species: number) {
  const s = SPECIES[species]
  if (!s) return []
  const normal = s[3].map((id) => ({ id, hidden: false }))
  return [...normal, ...(s[4] ? [{ id: s[4], hidden: true }] : [])]
}

export const allAbilityOptions = () =>
  Object.entries(ABILITIES)
    .map(([id, name]) => ({ id: Number(id), name }))
    .filter((a) => a.id > 0)

// Boundless stores the high byte of ability ids above 255 in the unused
// bytes 0x43-0x47 as 01 "B2A" followed by that byte; the game zeroes them
// again for ordinary abilities.
const ABILITY_EXT = 0x43
const ABILITY_EXT_MAGIC = [0x01, 0x42, 0x32, 0x41]
const hasAbilityExt = (raw: Uint8Array) =>
  ABILITY_EXT_MAGIC.every((b, i) => raw[ABILITY_EXT + i] === b)

export interface PartyMon {
  species: number
  level: number
  item: number // 0 for none
  nature: number
  ability: number
  hiddenAbility: boolean
  shiny: boolean
  evs: number[] // HP, Atk, Def, Spe, SpA, SpD (save order)
  ivs: number[] // same order as evs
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
export function calcStats(mon: PartyMon): number[] {
  const { ivs } = mon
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

const shinyValue = (raw: Uint8Array, pv: number) => {
  const v = view(raw)
  return v.getUint16(0xc, true) ^ v.getUint16(0xe, true) ^ (pv >>> 16) ^ (pv & 0xffff)
}

// Shiny status comes from the PV, so toggling it rewrites the PV's high half.
// The low half (gender) and bit 16 (ability slot) are kept.
function setShiny(raw: Uint8Array, shiny: boolean) {
  const v = view(raw)
  const pv = v.getUint32(0, true)
  if ((shinyValue(raw, pv) < 8) === shiny) return
  const target = v.getUint16(0xc, true) ^ v.getUint16(0xe, true) ^ (pv & 0xffff)
  const high = shiny ? (target & ~1) | ((pv >>> 16) & 1) : (pv >>> 16) ^ 0x8000
  v.setUint32(0, ((high << 16) | (pv & 0xffff)) >>> 0, true)
}

function readMon(stored: Uint8Array): PartyMon {
  const raw = decryptPk5(stored)
  const v = view(raw)
  return {
    species: v.getUint16(8, true),
    level: raw[0x8c],
    item: v.getUint16(0xa, true),
    nature: raw[0x41],
    ability: raw[0x15] | (hasAbilityExt(raw) ? raw[ABILITY_EXT + 4] << 8 : 0),
    hiddenAbility: (raw[0x42] & 1) !== 0,
    shiny: shinyValue(raw, v.getUint32(0, true)) < 8,
    evs: Array.from(raw.subarray(0x18, 0x1e)),
    ivs: readIvs(raw),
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
    original.evs.some((ev, i) => ev !== mon.evs[i]) ||
    original.ivs.some((iv, i) => iv !== mon.ivs[i])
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
  raw[0x15] = mon.ability & 0xff
  if (mon.ability > 0xff) {
    raw.set([...ABILITY_EXT_MAGIC, mon.ability >> 8], ABILITY_EXT)
  } else if (hasAbilityExt(raw)) {
    raw.fill(0, ABILITY_EXT, ABILITY_EXT + 5)
  }
  raw[0x42] = (raw[0x42] & ~1) | (mon.hiddenAbility ? 1 : 0)
  setShiny(raw, mon.shiny)
  raw[0x41] = mon.nature
  mon.evs.forEach((ev, i) => (raw[0x18 + i] = ev))
  // Keep the egg and nickname flags in the top two bits.
  const ivWord = mon.ivs.reduce((w, iv, i) => w | ((iv & 31) << (5 * i)), 0)
  v.setUint32(0x38, ((v.getUint32(0x38, true) & 0xc0000000) | ivWord) >>> 0, true)
  mon.moves.forEach((m, i) => v.setUint16(0x28 + 2 * i, m, true))
  mon.pp.forEach((p, i) => (raw[0x30 + i] = p))
  if (statsChanged) {
    if (original.level !== mon.level || speciesChanged) {
      v.setUint32(0x10, growthExp(mon.species, mon.level), true)
    }
    raw[0x8c] = mon.level
    const stats = calcStats(mon)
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

const SHA256_K = Uint32Array.from([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

function sha256(parts: Uint8Array[]): Uint8Array {
  const length = parts.reduce((n, p) => n + p.length, 0)
  const padded = new Uint8Array((length + 9 + 63) & ~63)
  let at = 0
  for (const p of parts) {
    padded.set(p, at)
    at += p.length
  }
  padded[length] = 0x80
  const pv = view(padded)
  pv.setUint32(padded.length - 8, Math.floor(length / 0x20000000))
  pv.setUint32(padded.length - 4, (length * 8) >>> 0)
  const h = Uint32Array.from([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ])
  const w = new Uint32Array(64)
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n))
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = pv.getUint32(off + i * 4)
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = w[i - 16] + s0 + w[i - 7] + s1
    }
    let [a, b, c, e, f, g, hh, dd] = [h[0], h[1], h[2], h[4], h[5], h[6], h[7], h[3]]
    for (let i = 0; i < 64; i++) {
      const t1 =
        (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) +
          SHA256_K[i] + w[i]) >>> 0
      const t2 =
        ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0
      hh = g
      g = f
      f = e
      e = (dd + t1) >>> 0
      dd = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }
    h[0] += a
    h[1] += b
    h[2] += c
    h[3] += dd
    h[4] += e
    h[5] += f
    h[6] += g
    h[7] += hh
  }
  const out = new Uint8Array(32)
  h.forEach((x, i) => view(out).setUint32(i * 4, x))
  return out
}

const ascii = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))

// Hash the hack stores in B2DEXEXT to prove the extension belongs to this
// main save: salt, then [u32 index][u32 size][data] per block, then the
// checksum table with its footer.
function mainSaveBinding(d: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [ascii(EXT_BINDING_SALT)]
  SAVE_BLOCKS.forEach(([offset, size], i) => {
    const prefix = new Uint8Array(8)
    view(prefix).setUint32(0, i, true)
    view(prefix).setUint32(4, size, true)
    parts.push(prefix, d.subarray(offset, offset + size))
  })
  parts.push(d.subarray(CHECKSUM_TABLE, CHECKSUM_TABLE + SAVE_TABLE_WITH_FOOTER))
  return sha256(parts)
}

function resealExtension(d: Uint8Array) {
  const counter = view(d).getUint32(SAVE_COUNTER, true)
  const magic = ascii(EXT_MAGIC)
  for (const sector of EXT_SECTORS) {
    if (d.length < sector + EXT_HEADER_SIZE) continue
    if (!magic.every((b, i) => d[sector + i] === b)) continue
    // Only the generation written alongside the current main save is checked.
    if (view(d).getUint32(sector + 0x14, true) !== counter) continue
    const payloadLength = view(d).getUint32(sector + 0x0c, true)
    d.set(mainSaveBinding(d), sector + EXT_BINDING_HASH)
    const header = d.slice(sector, sector + EXT_HEADER_SIZE)
    header.fill(0, EXT_SELF_HASH, EXT_SELF_HASH + 32)
    const payload = d.subarray(
      sector + EXT_HEADER_SIZE,
      sector + EXT_HEADER_SIZE + payloadLength,
    )
    d.set(sha256([header, payload]), sector + EXT_SELF_HASH)
  }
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
  resealExtension(d)
  return d
}

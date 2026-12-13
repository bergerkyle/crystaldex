import { TYPE_ORDER } from './moveMeta'

type Row = Partial<Record<(typeof TYPE_ORDER)[number], number>>

// Attacking type -> multiplier against each defending type (omitted = 1x).
const CHART: Record<(typeof TYPE_ORDER)[number], Row> = {
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fighting: {
    normal: 2,
    flying: 0.5,
    poison: 0.5,
    rock: 2,
    bug: 0.5,
    ghost: 0,
    steel: 2,
    psychic: 0.5,
    ice: 2,
    dark: 2,
    fairy: 0.5,
  },
  flying: {
    fighting: 2,
    rock: 0.5,
    bug: 2,
    steel: 0.5,
    grass: 2,
    electric: 0.5,
  },
  poison: {
    poison: 0.5,
    ground: 0.5,
    rock: 0.5,
    ghost: 0.5,
    steel: 0,
    grass: 2,
    fairy: 2,
  },
  ground: {
    flying: 0,
    poison: 2,
    rock: 2,
    bug: 0.5,
    steel: 2,
    fire: 2,
    grass: 0.5,
    electric: 2,
  },
  rock: {
    fighting: 0.5,
    flying: 2,
    ground: 0.5,
    bug: 2,
    steel: 0.5,
    fire: 2,
    ice: 2,
  },
  bug: {
    fighting: 0.5,
    flying: 0.5,
    poison: 0.5,
    ghost: 0.5,
    steel: 0.5,
    fire: 0.5,
    grass: 2,
    psychic: 2,
    dark: 2,
    fairy: 0.5,
  },
  ghost: { normal: 0, ghost: 2, psychic: 2, dark: 0.5 },
  steel: {
    rock: 2,
    steel: 0.5,
    fire: 0.5,
    water: 0.5,
    electric: 0.5,
    ice: 2,
    fairy: 2,
  },
  fire: {
    rock: 0.5,
    bug: 2,
    steel: 2,
    fire: 0.5,
    water: 0.5,
    grass: 2,
    ice: 2,
    dragon: 0.5,
  },
  water: { ground: 2, rock: 2, fire: 2, water: 0.5, grass: 0.5, dragon: 0.5 },
  grass: {
    flying: 0.5,
    poison: 0.5,
    ground: 2,
    rock: 2,
    bug: 0.5,
    steel: 0.5,
    fire: 0.5,
    water: 2,
    grass: 0.5,
    dragon: 0.5,
  },
  electric: {
    flying: 2,
    ground: 0,
    water: 2,
    grass: 0.5,
    electric: 0.5,
    dragon: 0.5,
  },
  psychic: { fighting: 2, poison: 2, steel: 0.5, psychic: 0.5, dark: 0 },
  ice: {
    flying: 2,
    ground: 2,
    steel: 0.5,
    fire: 0.5,
    water: 0.5,
    grass: 2,
    ice: 0.5,
    dragon: 2,
  },
  dragon: { steel: 0.5, dragon: 2, fairy: 0 },
  dark: { fighting: 0.5, ghost: 2, psychic: 2, dark: 0.5, fairy: 0.5 },
  fairy: {
    fighting: 2,
    poison: 0.5,
    steel: 0.5,
    fire: 0.5,
    dragon: 2,
    dark: 2,
  },
}

type TypeName = (typeof TYPE_ORDER)[number]

export function isKnownType(type: string): type is TypeName {
  return (TYPE_ORDER as readonly string[]).includes(type)
}

export interface TypeMatchups {
  offenseStrong: TypeName[]
  offenseWeak: TypeName[]
  offenseNone: TypeName[]
  defenseStrong: TypeName[] // types that resist/are immune to this one
  defenseWeak: TypeName[] // types that hit this type super effectively
  defenseNone: TypeName[]
}

export function typeMatchups(type: TypeName): TypeMatchups {
  const atk = (a: TypeName, d: TypeName) => CHART[a][d] ?? 1
  const m: TypeMatchups = {
    offenseStrong: [],
    offenseWeak: [],
    offenseNone: [],
    defenseStrong: [],
    defenseWeak: [],
    defenseNone: [],
  }
  for (const other of TYPE_ORDER) {
    const off = atk(type, other)
    if (off === 2) m.offenseStrong.push(other)
    else if (off === 0) m.offenseNone.push(other)
    else if (off < 1) m.offenseWeak.push(other)

    const def = atk(other, type)
    if (def === 2) m.defenseWeak.push(other)
    else if (def === 0) m.defenseNone.push(other)
    else if (def < 1) m.defenseStrong.push(other)
  }
  return m
}

// Damage multiplier each attacking type deals to a Pokémon of the given
// defending types, grouped by multiplier (1x omitted).
export function defensiveMultipliers(
  defending: string[],
): { multiplier: number; types: TypeName[] }[] {
  const defs = [...new Set(defending.map((t) => t.toLowerCase()))].filter(
    isKnownType,
  )
  const groups = new Map<number, TypeName[]>()
  for (const atk of TYPE_ORDER) {
    const mult = defs.reduce((m, d) => m * (CHART[atk][d] ?? 1), 1)
    if (mult === 1) continue
    groups.set(mult, [...(groups.get(mult) ?? []), atk])
  }
  return [...groups.entries()]
    .sort(([a], [b]) => b - a)
    .map(([multiplier, types]) => ({ multiplier, types }))
}

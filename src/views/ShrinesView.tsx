import { useMemo } from 'react'
import { ShrineList } from '../components/ShrineList'
import {
  formatConstant,
  formatLocation,
  type RouteEncounter,
  type Shrine,
} from '../pokemon'

interface ShrinesViewProps {
  shrines: Shrine[]
  loading: boolean
  error: string | null
  routes: RouteEncounter[]
  onOpenLocation: (region: string, route: string) => void
  onOpenItem: (key: string) => void
}

const HIDDEN_POWER_TYPES = [
  'fighting',
  'flying',
  'poison',
  'ground',
  'rock',
  'bug',
  'ghost',
  'steel',
  'fire',
  'water',
  'grass',
  'electric',
  'psychic',
  'ice',
  'dragon',
  'dark',
  'fairy',
]

export function ShrinesView({
  shrines,
  loading,
  error,
  routes,
  onOpenLocation,
  onOpenItem,
}: ShrinesViewProps) {
  const pageKeys = useMemo(
    () => new Set(routes.map((r) => `${r.region.toLowerCase()}:${r.route}`)),
    [routes],
  )

  // Where each Hidden Power type's colors can be had.
  const byType = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const shrine of shrines) {
      for (const service of shrine.services) {
        if (service.kind !== 'typeColors' || !service.hpType) continue
        const places = map.get(service.hpType) ?? []
        const label = `${shrine.name} (${formatLocation(shrine.route)})`
        if (!places.includes(label)) places.push(label)
        map.set(service.hpType, places)
      }
    }
    return map
  }, [shrines])

  return (
    <main className="encounters-page">
      <h1 className="moves-page-title">Shrines</h1>
      <p className="muted">
        Shrines and NPCs that change a Pokémon&apos;s Hidden Power type or
        colors. Legendary blessings need a Marvel Scale.
      </p>
      {loading && <p>Loading shrines…</p>}
      {error && <p className="error">{error}</p>}
      {!loading && !error && (
        <>
          <h2 className="route-detail-table-title">Hidden Power types</h2>
          <ul className="shrines-type-grid">
            {HIDDEN_POWER_TYPES.map((type) => (
              <li key={type}>
                <strong>{formatConstant(type)}</strong>:{' '}
                {byType.get(type)?.join(', ') ?? (
                  <span className="muted">not found</span>
                )}
              </li>
            ))}
          </ul>
          <h2 className="route-detail-table-title">All shrines</h2>
          <ShrineList
            shrines={shrines}
            hasLocationPage={(region, route) =>
              pageKeys.has(`${region.toLowerCase()}:${route}`)
            }
            onOpenLocation={onOpenLocation}
            onOpenItem={onOpenItem}
          />
        </>
      )}
    </main>
  )
}

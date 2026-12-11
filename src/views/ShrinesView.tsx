import { useMemo } from 'react'
import { ShrineList } from '../components/ShrineList'
import { type RouteEncounter, type Shrine } from '../pokemon'

interface ShrinesViewProps {
  shrines: Shrine[]
  loading: boolean
  error: string | null
  routes: RouteEncounter[]
  onOpenLocation: (region: string, route: string) => void
  onOpenItem: (key: string) => void
}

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

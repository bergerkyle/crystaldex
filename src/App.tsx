import { useEffect, useMemo, useState } from 'react'
import { AppHeader } from './components/AppHeader'
import { AboutView } from './views/AboutView'
import { SaveEditorView } from './views/SaveEditorView'
import { Black2SaveEditorView } from './views/Black2SaveEditorView'
import { ItemDetailView } from './views/ItemDetailView'
import { ShrinesView } from './views/ShrinesView'
import { ItemsView } from './views/ItemsView'
import { LocationDetailView } from './views/LocationDetailView'
import { LocationsLayout } from './views/LocationsLayout'
import { LocationsView } from './views/LocationsView'
import { TypeDetailView } from './views/TypeDetailView'
import { MoveDetailView } from './views/MoveDetailView'
import { MovesView } from './views/MovesView'
import { PokedexView } from './views/PokedexView'
import { TrainerDetailView } from './views/TrainerDetailView'
import { TrainersView } from './views/TrainersView'
import {
  trainerPath,
  type TrainerDetail,
  type TrainerListItem,
} from './trainers'
import {
  type ItemDetail,
  type LocationInfo,
  type ItemListItem,
  type MoveCatalogItem,
  type PokemonDetail,
  type PokemonListItem,
  type RouteEncounter,
  type Shrine,
} from './pokemon'

type Route =
  | { view: 'pokedex'; pokemon?: string }
  | { view: 'moves' }
  | { view: 'move'; key: string }
  | { view: 'type'; type: string }
  | { view: 'items' }
  | { view: 'item'; key: string }
  | { view: 'shrines' }
  | { view: 'locations' }
  | { view: 'location'; region: string; route: string }
  | { view: 'trainers' }
  | { view: 'trainer'; key: string }
  | { view: 'about' }
  | { view: 'save' }
  | { view: 'save-black2' }

const SAVE_EDITOR_CODE = '1337'

function parseRoute(pathname: string, search: string): Route {
  const params = new URLSearchParams(search)
  const pokemonFromQuery = params.get('pokemon')?.trim()
  const moveFromQuery = params.get('move')?.trim()
  const itemFromQuery = params.get('item')?.trim()

  // Unauthorized /save visits fall through to the main page (see redirect below).
  if (pathname === '/save' && params.get('code') === SAVE_EDITOR_CODE) {
    return { view: 'save' }
  }
  if (pathname === '/save/black2' && params.get('code') === SAVE_EDITOR_CODE) {
    return { view: 'save-black2' }
  }

  if (pathname.startsWith('/moves/')) {
    const key = decodeURIComponent(pathname.slice('/moves/'.length))
      .trim()
      .toUpperCase()
    if (key) return { view: 'move', key }
  }
  if (pathname === '/moves') {
    if (moveFromQuery) return { view: 'move', key: moveFromQuery.toUpperCase() }
    return { view: 'moves' }
  }
  if (pathname.startsWith('/types/')) {
    const type = decodeURIComponent(pathname.slice('/types/'.length))
      .trim()
      .toLowerCase()
    if (type) return { view: 'type', type }
  }
  if (pathname.startsWith('/items/')) {
    const key = decodeURIComponent(pathname.slice('/items/'.length))
      .trim()
      .toUpperCase()
    if (key) return { view: 'item', key }
  }
  if (pathname === '/items') {
    if (itemFromQuery) return { view: 'item', key: itemFromQuery.toUpperCase() }
    return { view: 'items' }
  }
  if (pathname === '/shrines') return { view: 'shrines' }
  if (pathname.startsWith('/trainers/')) {
    const parts = pathname
      .slice('/trainers/'.length)
      .split('/')
      .map((part) => decodeURIComponent(part).trim())
      .filter(Boolean)
    if (parts.length === 2) {
      return { view: 'trainer', key: parts.join('/').toUpperCase() }
    }
  }
  if (pathname === '/trainers') return { view: 'trainers' }
  if (pathname.startsWith('/locations/')) {
    const parts = pathname
      .slice('/locations/'.length)
      .split('/')
      .map((part) => decodeURIComponent(part).trim())
      .filter(Boolean)
    if (parts.length >= 2) {
      return {
        view: 'location',
        region: parts[0].toLowerCase(),
        route: parts.slice(1).join('/').toUpperCase(),
      }
    }
  }
  if (pathname === '/locations' || pathname === '/encounters') {
    return { view: 'locations' }
  }

  if (pathname.startsWith('/pokedex/')) {
    const pokemon = decodeURIComponent(pathname.slice('/pokedex/'.length))
      .trim()
      .toLowerCase()
    if (pokemon) return { view: 'pokedex', pokemon }
  }
  if (pathname === '/pokedex' && pokemonFromQuery) {
    return { view: 'pokedex', pokemon: pokemonFromQuery.toLowerCase() }
  }

  if (moveFromQuery) return { view: 'move', key: moveFromQuery.toUpperCase() }
  if (itemFromQuery) return { view: 'item', key: itemFromQuery.toUpperCase() }
  if (pokemonFromQuery)
    return { view: 'pokedex', pokemon: pokemonFromQuery.toLowerCase() }

  return { view: 'pokedex' }
}

function routePath(route: Route): string {
  if (route.view === 'save') return `/save?code=${SAVE_EDITOR_CODE}`
  if (route.view === 'save-black2') {
    return `/save/black2?code=${SAVE_EDITOR_CODE}`
  }
  if (route.view === 'about') return '/about'
  if (route.view === 'trainers') return '/trainers'
  if (route.view === 'trainer') return trainerPath(route.key)
  if (route.view === 'locations') return '/locations'
  if (route.view === 'location') {
    return `/locations/${encodeURIComponent(route.region.toLowerCase())}/${encodeURIComponent(route.route.toUpperCase())}`
  }
  if (route.view === 'moves') return '/moves'
  if (route.view === 'move')
    return `/moves/${encodeURIComponent(route.key.toUpperCase())}`
  if (route.view === 'type')
    return `/types/${encodeURIComponent(route.type.toLowerCase())}`
  if (route.view === 'shrines') return '/shrines'
  if (route.view === 'items') return '/items'
  if (route.view === 'item')
    return `/items/${encodeURIComponent(route.key.toUpperCase())}`
  if (route.pokemon)
    return `/pokedex/${encodeURIComponent(route.pokemon.toUpperCase())}`
  return '/pokedex'
}

export default function App() {
  const [route, setRoute] = useState<Route>(() =>
    parseRoute(window.location.pathname, window.location.search),
  )

  const [list, setList] = useState<PokemonListItem[]>([])
  const [listError, setListError] = useState<string | null>(null)
  const [loadingList, setLoadingList] = useState(true)
  const [filter, setFilter] = useState('')
  const [mobilePokedexSidebarOpen, setMobilePokedexSidebarOpen] =
    useState(false)

  const [detail, setDetail] = useState<PokemonDetail | null>(null)
  const [detailError, setDetailError] = useState<string | null>(null)
  const [loadingDetail, setLoadingDetail] = useState(false)

  const [trainerList, setTrainerList] = useState<TrainerListItem[]>([])
  const [trainerListError, setTrainerListError] = useState<string | null>(null)
  const [loadingTrainerList, setLoadingTrainerList] = useState(false)
  const [trainerFilter, setTrainerFilter] = useState('')
  const [trainerDetail, setTrainerDetail] = useState<TrainerDetail | null>(null)
  const [trainerDetailError, setTrainerDetailError] = useState<string | null>(
    null,
  )
  const [loadingTrainerDetail, setLoadingTrainerDetail] = useState(false)

  const [moveList, setMoveList] = useState<MoveCatalogItem[]>([])
  const [moveListError, setMoveListError] = useState<string | null>(null)
  const [loadingMoveList, setLoadingMoveList] = useState(true)
  const [moveFilter, setMoveFilter] = useState('')
  const [mobileTrainersSidebarOpen, setMobileTrainersSidebarOpen] =
    useState(false)
  const [mobileMovesSidebarOpen, setMobileMovesSidebarOpen] = useState(false)

  const [moveDetail, setMoveDetail] = useState<MoveCatalogItem | null>(null)
  const [moveDetailError, setMoveDetailError] = useState<string | null>(null)
  const [loadingMoveDetail, setLoadingMoveDetail] = useState(false)

  const [itemList, setItemList] = useState<ItemListItem[]>([])
  const [itemListError, setItemListError] = useState<string | null>(null)
  const [loadingItemList, setLoadingItemList] = useState(true)
  const [itemFilter, setItemFilter] = useState('')
  const [mobileItemsSidebarOpen, setMobileItemsSidebarOpen] = useState(false)

  const [itemDetail, setItemDetail] = useState<ItemDetail | null>(null)
  const [itemDetailError, setItemDetailError] = useState<string | null>(null)
  const [loadingItemDetail, setLoadingItemDetail] = useState(false)

  const [lastSynced, setLastSynced] = useState<string | null>(null)
  const [aboutVersion, setAboutVersion] = useState<string>('0.0.0')
  const [loadingAbout, setLoadingAbout] = useState(false)
  const [encounterRoutes, setEncounterRoutes] = useState<RouteEncounter[]>([])
  const [encounterRoutesError, setEncounterRoutesError] = useState<
    string | null
  >(null)
  const [loadingEncounterRoutes, setLoadingEncounterRoutes] = useState(false)
  const [locationFilter, setLocationFilter] = useState('')
  const [shrines, setShrines] = useState<Shrine[]>([])
  const [shrinesError, setShrinesError] = useState<string | null>(null)
  const [loadingShrines, setLoadingShrines] = useState(false)
  const [locationInfo, setLocationInfo] = useState<LocationInfo | null>(null)
  const [mobileLocationsSidebarOpen, setMobileLocationsSidebarOpen] =
    useState(false)

  useEffect(() => {
    const onSavePath = ['/save', '/save/black2'].includes(
      window.location.pathname,
    )
    if (route.view !== 'save' && route.view !== 'save-black2' && onSavePath) {
      window.history.replaceState({}, '', '/')
    }
  }, [route])

  useEffect(() => {
    const onPopState = () =>
      setRoute(parseRoute(window.location.pathname, window.location.search))
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const navigate = (nextRoute: Route) => {
    const path = routePath(nextRoute)
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path)
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
    setRoute(nextRoute)
  }

  useEffect(() => {
    fetch('/api/pokemon')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load list (${res.status})`)
        return res.json() as Promise<PokemonListItem[]>
      })
      .then(setList)
      .catch((err: unknown) =>
        setListError(err instanceof Error ? err.message : 'Unknown error'),
      )
      .finally(() => setLoadingList(false))
  }, [])

  useEffect(() => {
    fetch('/api/moves')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load moves (${res.status})`)
        return res.json() as Promise<MoveCatalogItem[]>
      })
      .then(setMoveList)
      .catch((err: unknown) =>
        setMoveListError(err instanceof Error ? err.message : 'Unknown error'),
      )
      .finally(() => setLoadingMoveList(false))
  }, [])

  useEffect(() => {
    fetch('/api/items')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load items (${res.status})`)
        return res.json() as Promise<ItemListItem[]>
      })
      .then(setItemList)
      .catch((err: unknown) =>
        setItemListError(err instanceof Error ? err.message : 'Unknown error'),
      )
      .finally(() => setLoadingItemList(false))
  }, [])

  const selected = route.view === 'pokedex' ? (route.pokemon ?? null) : null

  useEffect(() => {
    if (route.view !== 'pokedex') {
      setMobilePokedexSidebarOpen(false)
    }
  }, [route.view])

  useEffect(() => {
    if (
      route.view !== 'moves' &&
      route.view !== 'move' &&
      route.view !== 'type'
    ) {
      setMobileMovesSidebarOpen(false)
    }
  }, [route.view])

  useEffect(() => {
    if (route.view !== 'items' && route.view !== 'item') {
      setMobileItemsSidebarOpen(false)
    }
  }, [route.view])

  useEffect(() => {
    if (route.view !== 'locations' && route.view !== 'location') {
      setMobileLocationsSidebarOpen(false)
    }
  }, [route.view])

  useEffect(() => {
    if (route.view !== 'pokedex' || !selected) return
    setLoadingDetail(true)
    setDetailError(null)
    setDetail(null)
    fetch(`/api/pokemon/${encodeURIComponent(selected)}`)
      .then((res) => {
        if (!res.ok)
          throw new Error(`Failed to load ${selected} (${res.status})`)
        return res.json() as Promise<PokemonDetail>
      })
      .then(setDetail)
      .catch((err: unknown) =>
        setDetailError(err instanceof Error ? err.message : 'Unknown error'),
      )
      .finally(() => setLoadingDetail(false))
  }, [selected, route.view])

  useEffect(() => {
    if (route.view !== 'move') return
    setLoadingMoveDetail(true)
    setMoveDetailError(null)
    setMoveDetail(null)

    fetch(`/api/moves/${encodeURIComponent(route.key)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load move (${res.status})`)
        return res.json() as Promise<MoveCatalogItem>
      })
      .then(setMoveDetail)
      .catch((err: unknown) =>
        setMoveDetailError(
          err instanceof Error ? err.message : 'Unknown error',
        ),
      )
      .finally(() => setLoadingMoveDetail(false))
  }, [route])

  useEffect(() => {
    if (route.view !== 'item') return
    setLoadingItemDetail(true)
    setItemDetailError(null)
    setItemDetail(null)

    fetch(`/api/items/${encodeURIComponent(route.key)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load item (${res.status})`)
        return res.json() as Promise<ItemDetail>
      })
      .then(setItemDetail)
      .catch((err: unknown) =>
        setItemDetailError(
          err instanceof Error ? err.message : 'Unknown error',
        ),
      )
      .finally(() => setLoadingItemDetail(false))
  }, [route])

  useEffect(() => {
    if (route.view !== 'about') return
    setLoadingAbout(true)
    fetch('/api/about')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load about (${res.status})`)
        return res.json() as Promise<{
          version: string
          lastSynced: string | null
        }>
      })
      .then((data) => {
        setAboutVersion(data.version)
        setLastSynced(data.lastSynced)
      })
      .catch(() => {
        setAboutVersion('0.0.0')
        setLastSynced(null)
      })
      .finally(() => setLoadingAbout(false))
  }, [route.view])

  useEffect(() => {
    if (
      (route.view !== 'locations' &&
        route.view !== 'location' &&
        route.view !== 'shrines') ||
      encounterRoutes.length > 0 ||
      loadingEncounterRoutes
    )
      return
    setLoadingEncounterRoutes(true)
    setEncounterRoutesError(null)
    fetch('/api/encounters/routes')
      .then((res) => {
        if (!res.ok)
          throw new Error(`Failed to load encounters (${res.status})`)
        return res.json() as Promise<RouteEncounter[]>
      })
      .then(setEncounterRoutes)
      .catch((err: unknown) =>
        setEncounterRoutesError(
          err instanceof Error ? err.message : 'Unknown error',
        ),
      )
      .finally(() => setLoadingEncounterRoutes(false))
  }, [route.view, encounterRoutes.length, loadingEncounterRoutes])

  useEffect(() => {
    if (route.view !== 'shrines' || shrines.length > 0 || loadingShrines) return
    setLoadingShrines(true)
    setShrinesError(null)
    fetch('/api/shrines')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load shrines (${res.status})`)
        return res.json() as Promise<Shrine[]>
      })
      .then(setShrines)
      .catch((err: unknown) =>
        setShrinesError(err instanceof Error ? err.message : 'Unknown error'),
      )
      .finally(() => setLoadingShrines(false))
  }, [route.view, shrines.length, loadingShrines])

  const locationKey =
    route.view === 'location' ? `${route.region}/${route.route}` : null
  useEffect(() => {
    setLocationInfo(null)
    if (!locationKey) return
    let cancelled = false
    fetch(`/api/locations/${locationKey}`)
      .then((res) => (res.ok ? (res.json() as Promise<LocationInfo>) : null))
      .then((info) => {
        if (!cancelled) setLocationInfo(info)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [locationKey])

  const needsTrainerList =
    route.view === 'trainers' ||
    route.view === 'trainer' ||
    route.view === 'location'

  useEffect(() => {
    if (
      !needsTrainerList ||
      trainerList.length > 0 ||
      loadingTrainerList ||
      trainerListError
    )
      return
    setLoadingTrainerList(true)
    fetch('/api/trainers')
      .then((res) => {
        if (!res.ok) throw new Error(`Failed to load trainers (${res.status})`)
        return res.json() as Promise<TrainerListItem[]>
      })
      .then(setTrainerList)
      .catch((err: unknown) =>
        setTrainerListError(
          err instanceof Error ? err.message : 'Unknown error',
        ),
      )
      .finally(() => setLoadingTrainerList(false))
  }, [
    needsTrainerList,
    trainerList.length,
    loadingTrainerList,
    trainerListError,
  ])

  useEffect(() => {
    if (route.view !== 'trainer') return
    let cancelled = false
    setLoadingTrainerDetail(true)
    setTrainerDetail(null)
    setTrainerDetailError(null)
    fetch(
      `/api/trainers/${route.key.split('/').map(encodeURIComponent).join('/')}`,
    )
      .then((res) => {
        if (res.status === 404) throw new Error('Trainer not found')
        if (!res.ok) throw new Error(`Failed to load trainer (${res.status})`)
        return res.json() as Promise<TrainerDetail>
      })
      .then((data) => !cancelled && setTrainerDetail(data))
      .catch(
        (err: unknown) =>
          !cancelled &&
          setTrainerDetailError(
            err instanceof Error ? err.message : 'Unknown error',
          ),
      )
      .finally(() => !cancelled && setLoadingTrainerDetail(false))
    return () => {
      cancelled = true
    }
  }, [route])

  const allNames = useMemo(
    () => new Set(list.map((p) => p.name.toLowerCase())),
    [list],
  )

  const filteredLocationRoutes = useMemo(() => {
    const query = locationFilter.trim().toLowerCase()
    if (!query) return encounterRoutes
    return encounterRoutes.filter((route) => {
      const location = route.route.toLowerCase()
      const formattedLocation = route.route.toLowerCase().replace(/_/g, ' ')
      const region = route.region.toLowerCase()
      return (
        location.includes(query) ||
        formattedLocation.includes(query) ||
        region.includes(query)
      )
    })
  }, [encounterRoutes, locationFilter])

  return (
    <div className="app-shell">
      <AppHeader
        active={
          route.view === 'pokedex'
            ? 'pokedex'
            : route.view === 'save' || route.view === 'save-black2'
              ? null
              : route.view === 'about'
                ? 'about'
                : route.view === 'trainers' || route.view === 'trainer'
                  ? 'trainers'
                  : route.view === 'items' || route.view === 'item'
                    ? 'items'
                    : route.view === 'shrines'
                      ? 'shrines'
                      : route.view === 'locations' || route.view === 'location'
                        ? 'locations'
                        : 'moves'
        }
        onNavigateHome={() => navigate({ view: 'pokedex' })}
        onNavigatePokedex={() => navigate({ view: 'pokedex' })}
        onNavigateMoves={() => navigate({ view: 'moves' })}
        onNavigateItems={() => navigate({ view: 'items' })}
        onNavigateShrines={() => navigate({ view: 'shrines' })}
        onNavigateLocations={() => navigate({ view: 'locations' })}
        onNavigateTrainers={() => navigate({ view: 'trainers' })}
        onNavigateAbout={() => navigate({ view: 'about' })}
        mobileSidebarOpen={
          route.view === 'pokedex'
            ? mobilePokedexSidebarOpen
            : route.view === 'moves' ||
                route.view === 'move' ||
                route.view === 'type'
              ? mobileMovesSidebarOpen
              : route.view === 'items' || route.view === 'item'
                ? mobileItemsSidebarOpen
                : route.view === 'locations' || route.view === 'location'
                  ? mobileLocationsSidebarOpen
                  : route.view === 'trainers'
                    ? mobileTrainersSidebarOpen
                    : undefined
        }
        onToggleSidebar={
          route.view === 'pokedex'
            ? () => {
                setMobilePokedexSidebarOpen((isOpen) => !isOpen)
              }
            : route.view === 'moves' ||
                route.view === 'move' ||
                route.view === 'type'
              ? () => {
                  setMobileMovesSidebarOpen((isOpen) => !isOpen)
                }
              : route.view === 'items' || route.view === 'item'
                ? () => {
                    setMobileItemsSidebarOpen((isOpen) => !isOpen)
                  }
                : route.view === 'locations' || route.view === 'location'
                  ? () => {
                      setMobileLocationsSidebarOpen((isOpen) => !isOpen)
                    }
                  : route.view === 'trainers'
                    ? () => {
                        setMobileTrainersSidebarOpen((isOpen) => !isOpen)
                      }
                    : undefined
        }
      />

      {route.view === 'pokedex' && (
        <PokedexView
          list={list}
          listError={listError}
          loadingList={loadingList}
          filter={filter}
          selected={selected}
          detail={detail}
          detailError={detailError}
          loadingDetail={loadingDetail}
          allNames={allNames}
          onFilterChange={setFilter}
          onNavigatePokedexHome={() => navigate({ view: 'pokedex' })}
          onSelectPokemon={(name) =>
            navigate({ view: 'pokedex', pokemon: name })
          }
          onOpenMove={(key) => navigate({ view: 'move', key })}
          onOpenItem={(key) => navigate({ view: 'item', key })}
          onOpenLocation={(region, routeName) =>
            navigate({ view: 'location', region, route: routeName })
          }
          mobileSidebarOpen={mobilePokedexSidebarOpen}
          onCloseSidebar={() => setMobilePokedexSidebarOpen(false)}
        />
      )}

      {route.view === 'moves' && (
        <MovesView
          moveList={moveList}
          moveListError={moveListError}
          loadingMoveList={loadingMoveList}
          moveFilter={moveFilter}
          onMoveFilterChange={setMoveFilter}
          onNavigateMovesHome={() => navigate({ view: 'moves' })}
          onOpenMove={(key) => navigate({ view: 'move', key })}
          mobileSidebarOpen={mobileMovesSidebarOpen}
          onCloseSidebar={() => setMobileMovesSidebarOpen(false)}
        />
      )}

      {route.view === 'move' && (
        <MovesView
          moveList={moveList}
          moveListError={moveListError}
          loadingMoveList={loadingMoveList}
          moveFilter={moveFilter}
          onMoveFilterChange={setMoveFilter}
          onNavigateMovesHome={() => navigate({ view: 'moves' })}
          onOpenMove={(key) => navigate({ view: 'move', key })}
          mobileSidebarOpen={mobileMovesSidebarOpen}
          onCloseSidebar={() => setMobileMovesSidebarOpen(false)}
        >
          <MoveDetailView
            moveDetail={moveDetail}
            moveDetailError={moveDetailError}
            loadingMoveDetail={loadingMoveDetail}
            moveList={moveList}
            onOpenMove={(key) => navigate({ view: 'move', key })}
          />
        </MovesView>
      )}
      {route.view === 'type' && (
        <MovesView
          moveList={moveList}
          moveListError={moveListError}
          loadingMoveList={loadingMoveList}
          moveFilter={moveFilter}
          onMoveFilterChange={setMoveFilter}
          onNavigateMovesHome={() => navigate({ view: 'moves' })}
          onOpenMove={(key) => navigate({ view: 'move', key })}
          mobileSidebarOpen={mobileMovesSidebarOpen}
          onCloseSidebar={() => setMobileMovesSidebarOpen(false)}
        >
          <TypeDetailView
            type={route.type}
            list={list}
            moveList={moveList}
            allNames={allNames}
            onOpenType={(type) => navigate({ view: 'type', type })}
            onOpenMove={(key) => navigate({ view: 'move', key })}
            onSelectPokemon={(name) =>
              navigate({ view: 'pokedex', pokemon: name })
            }
          />
        </MovesView>
      )}
      {route.view === 'items' && (
        <ItemsView
          itemList={itemList}
          itemListError={itemListError}
          loadingItemList={loadingItemList}
          itemFilter={itemFilter}
          onItemFilterChange={setItemFilter}
          onNavigateItemsHome={() => navigate({ view: 'items' })}
          onOpenItem={(key) => navigate({ view: 'item', key })}
          mobileSidebarOpen={mobileItemsSidebarOpen}
          onCloseSidebar={() => setMobileItemsSidebarOpen(false)}
        />
      )}

      {route.view === 'item' && (
        <ItemsView
          itemList={itemList}
          itemListError={itemListError}
          loadingItemList={loadingItemList}
          itemFilter={itemFilter}
          onItemFilterChange={setItemFilter}
          onNavigateItemsHome={() => navigate({ view: 'items' })}
          onOpenItem={(key) => navigate({ view: 'item', key })}
          mobileSidebarOpen={mobileItemsSidebarOpen}
          onCloseSidebar={() => setMobileItemsSidebarOpen(false)}
        >
          <ItemDetailView
            itemDetail={itemDetail}
            itemDetailError={itemDetailError}
            loadingItemDetail={loadingItemDetail}
            itemList={itemList}
            allNames={allNames}
            onOpenItem={(key) => navigate({ view: 'item', key })}
            onSelectPokemon={(name) =>
              navigate({ view: 'pokedex', pokemon: name })
            }
          />
        </ItemsView>
      )}
      {route.view === 'shrines' && (
        <ShrinesView
          shrines={shrines}
          loading={loadingShrines}
          error={shrinesError}
          routes={encounterRoutes}
          onOpenLocation={(region, routeName) =>
            navigate({ view: 'location', region, route: routeName })
          }
          onOpenItem={(key) => navigate({ view: 'item', key })}
        />
      )}
      {route.view === 'trainers' && (
        <TrainersView
          trainers={trainerList}
          loading={loadingTrainerList}
          error={trainerListError}
          filter={trainerFilter}
          onFilterChange={setTrainerFilter}
          onOpenTrainer={(key) => navigate({ view: 'trainer', key })}
          mobileSidebarOpen={mobileTrainersSidebarOpen}
          onCloseSidebar={() => setMobileTrainersSidebarOpen(false)}
        />
      )}
      {route.view === 'trainer' && (
        <TrainerDetailView
          key={route.key}
          trainer={trainerDetail}
          error={trainerDetailError}
          loading={loadingTrainerDetail}
          allTrainers={trainerList}
          allNames={allNames}
          onOpenLocation={(region, routeName) =>
            navigate({ view: 'location', region, route: routeName })
          }
          onOpenItem={(key) => navigate({ view: 'item', key })}
          onOpenMove={(key) => navigate({ view: 'move', key })}
          onSelectPokemon={(name) =>
            navigate({ view: 'pokedex', pokemon: name })
          }
        />
      )}
      {route.view === 'save' && (
        <SaveEditorView
          pokemonList={list}
          moveList={moveList}
          itemList={itemList}
        />
      )}
      {route.view === 'save-black2' && <Black2SaveEditorView />}
      {route.view === 'about' && (
        <AboutView
          version={aboutVersion}
          lastSynced={lastSynced}
          loadingAbout={loadingAbout}
        />
      )}
      {(route.view === 'locations' || route.view === 'location') && (
        <LocationsLayout
          routes={filteredLocationRoutes}
          loading={loadingEncounterRoutes}
          error={encounterRoutesError}
          locationFilter={locationFilter}
          onLocationFilterChange={setLocationFilter}
          onOpenLocation={(region, routeName) =>
            navigate({ view: 'location', region, route: routeName })
          }
          onNavigateLocationsHome={() => navigate({ view: 'locations' })}
          mobileSidebarOpen={mobileLocationsSidebarOpen}
          onCloseSidebar={() => setMobileLocationsSidebarOpen(false)}
        >
          {route.view === 'locations' ? (
            <LocationsView
              routes={filteredLocationRoutes}
              loading={loadingEncounterRoutes}
              error={encounterRoutesError}
              allRoutes={encounterRoutes}
              onOpenLocation={(region, routeName) =>
                navigate({ view: 'location', region, route: routeName })
              }
            />
          ) : (
            <LocationDetailView
              region={route.region}
              route={route.route}
              trainers={trainerList}
              onOpenTrainer={(key) => navigate({ view: 'trainer', key })}
              onOpenItem={(key) => navigate({ view: 'item', key })}
              locationInfo={locationInfo}
              routeDetail={
                encounterRoutes.find(
                  (routeEntry) =>
                    routeEntry.region.toLowerCase() ===
                      route.region.toLowerCase() &&
                    routeEntry.route.toUpperCase() ===
                      route.route.toUpperCase(),
                ) ?? null
              }
              allRoutes={encounterRoutes}
              loading={loadingEncounterRoutes}
              error={encounterRoutesError}
              allNames={allNames}
              onBack={() => navigate({ view: 'locations' })}
              onOpenLocation={(region, routeName) =>
                navigate({ view: 'location', region, route: routeName })
              }
              onSelectPokemon={(name: string) =>
                navigate({ view: 'pokedex', pokemon: name })
              }
            />
          )}
        </LocationsLayout>
      )}
    </div>
  )
}

import { useMemo, useState } from 'react'
import {
  formatConstant,
  formatName,
  moveAccuracy,
  type MoveCatalogItem,
  type PokemonListItem,
  type PokemonStats,
} from '../pokemon'
import {
  CategoryMetaChip,
  TYPE_HEADER_COLORS,
  TYPE_ICONS,
  headerTextColor,
} from './moveMeta'
import { typeMatchups, isKnownType } from './typeChart'

interface TypeDetailViewProps {
  type: string
  list: PokemonListItem[]
  moveList: MoveCatalogItem[]
  allNames: Set<string>
  onOpenType: (type: string) => void
  onOpenMove: (key: string) => void
  onSelectPokemon: (name: string) => void
}

type StatKey = keyof PokemonStats
type SortKey = 'name' | StatKey | 'bst'

const STAT_KEYS: StatKey[] = [
  'hp',
  'attack',
  'defense',
  'speed',
  'specialAttack',
  'specialDefense',
]

const POKEMON_COLUMNS: { key: SortKey; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'hp', label: 'HP' },
  { key: 'attack', label: 'Atk' },
  { key: 'defense', label: 'Def' },
  { key: 'speed', label: 'Spd' },
  { key: 'specialAttack', label: 'SAtk' },
  { key: 'specialDefense', label: 'SDef' },
  { key: 'bst', label: 'BST' },
]

const bst = (p: PokemonListItem) =>
  STAT_KEYS.reduce((sum, k) => sum + p.stats[k], 0)

// Shows the first frame of an icon sheet, falling back to the front sprite.
function PokemonIcon({ icon, fallback }: { icon: string; fallback: string }) {
  const [failed, setFailed] = useState(false)
  const src = failed ? fallback : icon
  return (
    <span className="type-pokemon-icon" aria-hidden="true">
      <img src={src} alt="" onError={() => !failed && setFailed(true)} />
    </span>
  )
}

export function TypeDetailView({
  type,
  list,
  moveList,
  allNames,
  onOpenType,
  onOpenMove,
  onSelectPokemon,
}: TypeDetailViewProps) {
  const [movesOpen, setMovesOpen] = useState(false)
  const [pokemonOpen, setPokemonOpen] = useState(false)
  const color = TYPE_HEADER_COLORS[type] ?? '#666'

  const moves = useMemo(
    () =>
      moveList
        .filter((m) => m.type.toLowerCase() === type)
        .sort((a, b) => a.name.localeCompare(b.name)),
    [moveList, type],
  )
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({
    key: 'name',
    dir: 'asc',
  })
  const toggleSort = (key: SortKey) =>
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'name' ? 'asc' : 'desc' },
    )
  const pokemon = useMemo(() => {
    const dir = sort.dir === 'asc' ? 1 : -1
    const value = (p: PokemonListItem) =>
      sort.key === 'name' ? 0 : sort.key === 'bst' ? bst(p) : p.stats[sort.key]
    return list
      .filter((p) => p.types.some((t) => t.toLowerCase() === type))
      .sort((a, b) =>
        sort.key === 'name'
          ? a.name.localeCompare(b.name) * dir
          : (value(a) - value(b)) * dir || a.name.localeCompare(b.name),
      )
  }, [list, type, sort])

  if (!isKnownType(type)) {
    return (
      <main className="move-detail-page !pt-0">
        <p className="error">Unknown type: {type}</p>
      </main>
    )
  }
  const m = typeMatchups(type)

  const row = (
    label: string,
    types: string[],
    direction: 'up' | 'down' | 'none',
  ) =>
    types.length > 0 && (
      <li className="type-matchup-row">
        <span
          className={`type-arrow type-arrow-${direction === 'up' ? 'good' : 'bad'}`}
          aria-hidden="true"
        >
          {direction === 'up' ? '▲' : direction === 'down' ? '▼' : '✕'}
        </span>
        <span className="type-matchup-label">{label}</span>
        <span className="type-matchup-chips">
          {types.map((t) => (
            <TypeButton key={t} type={t} onOpen={onOpenType} />
          ))}
        </span>
      </li>
    )

  return (
    <main className="move-detail-page !pt-0">
      <article className="move-detail-content type-detail-content">
        <h2 className="move-detail-title">
          <span
            className="item-icon-lg type-icon-square"
            style={{ backgroundColor: color }}
          >
            {TYPE_ICONS[type] && (
              <img src={TYPE_ICONS[type]} alt="" aria-hidden="true" />
            )}
          </span>
          {formatConstant(type)}
        </h2>

        <section className="type-matchups">
          <h3 className="route-detail-table-title">Offense</h3>
          <ul className="type-matchup-list">
            {row('Super effective against', m.offenseStrong, 'up')}
            {row('Not very effective against', m.offenseWeak, 'down')}
            {row('No effect on', m.offenseNone, 'none')}
          </ul>
          <h3 className="route-detail-table-title">Defense</h3>
          <ul className="type-matchup-list">
            {row('Resisted by', m.defenseStrong, 'up')}
            {row('Immune to', m.defenseNone, 'none')}
            {row('Weak to', m.defenseWeak, 'down')}
          </ul>
        </section>

        <section className="move-type-section">
          <h3
            className="move-type-heading move-type-heading-toggle"
            role="button"
            tabIndex={0}
            aria-expanded={movesOpen}
            onClick={() => setMovesOpen((o) => !o)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setMovesOpen((o) => !o)
              }
            }}
            style={{ backgroundColor: color, color: headerTextColor(color) }}
          >
            <span className="move-type-heading-inner">
              {formatConstant(type)} Moves ({moves.length})
            </span>
            <span aria-hidden="true">{movesOpen ? '▾' : '▸'}</span>
          </h3>
          {movesOpen && (
            <div className="move-table-wrap">
              <table className="move-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Category</th>
                    <th>Power</th>
                    <th>Accuracy</th>
                    <th>PP</th>
                  </tr>
                </thead>
                <tbody>
                  {moves.map((mv) => (
                    <tr
                      key={mv.key}
                      className="move-table-row"
                      onClick={() => onOpenMove(mv.key)}
                    >
                      <td className="move-table-name-cell">{mv.name}</td>
                      <td>
                        <CategoryMetaChip category={mv.category} />
                      </td>
                      <td>{mv.power > 0 ? mv.power : '-'}</td>
                      <td>{moveAccuracy(mv) > 0 ? moveAccuracy(mv) : '-'}</td>
                      <td>{mv.pp}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="move-type-section">
          <h3
            className="move-type-heading move-type-heading-toggle"
            role="button"
            tabIndex={0}
            aria-expanded={pokemonOpen}
            onClick={() => setPokemonOpen((o) => !o)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                setPokemonOpen((o) => !o)
              }
            }}
            style={{ backgroundColor: color, color: headerTextColor(color) }}
          >
            <span className="move-type-heading-inner">
              {formatConstant(type)} Pokemon ({pokemon.length})
            </span>
            <span aria-hidden="true">{pokemonOpen ? '▾' : '▸'}</span>
          </h3>
          {pokemonOpen && (
            <div className="move-table-wrap">
              <table className="move-table type-pokemon-table">
                <thead>
                  <tr>
                    <th aria-label="Icon" />
                    {POKEMON_COLUMNS.map((c) => (
                      <th key={c.key}>
                        <button
                          className="sort-btn"
                          onClick={() => toggleSort(c.key)}
                        >
                          {c.label}
                          {sort.key === c.key
                            ? sort.dir === 'asc'
                              ? ' ▲'
                              : ' ▼'
                            : ''}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pokemon.map((p) => (
                    <tr
                      key={`${p.region}/${p.name}`}
                      className="move-table-row"
                      onClick={() => onSelectPokemon(p.name.toLowerCase())}
                    >
                      <td>
                        <PokemonIcon
                          icon={p.iconSprite}
                          fallback={p.frontSprite}
                        />
                      </td>
                      <td className="move-table-name-cell">
                        {formatName(p.name, p.region, allNames)}
                      </td>
                      {STAT_KEYS.map((k) => (
                        <td key={k}>{p.stats[k]}</td>
                      ))}
                      <td>{bst(p)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </article>
    </main>
  )
}

function TypeButton({
  type,
  onOpen,
}: {
  type: string
  onOpen: (type: string) => void
}) {
  return (
    <button
      className="meta-chip meta-chip-type meta-chip-link"
      style={{
        backgroundColor: TYPE_HEADER_COLORS[type] ?? '#666',
        color: '#fff',
      }}
      onClick={() => onOpen(type)}
    >
      {TYPE_ICONS[type] && (
        <img
          className="meta-icon"
          src={TYPE_ICONS[type]}
          alt=""
          width={14}
          height={14}
        />
      )}
      {formatConstant(type)}
    </button>
  )
}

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
  DefenseMultiplier,
  TypeMetaChip,
  TYPE_ICONS,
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
type MoveSortKey = 'name' | 'category' | 'power' | 'accuracy' | 'pp'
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

export function TypeDetailView({
  type,
  list,
  moveList,
  allNames,
  onOpenType,
  onOpenMove,
  onSelectPokemon,
}: TypeDetailViewProps) {
  const [movesCollapsed, setMovesCollapsed] = useState(false)
  const [pokemonCollapsed, setPokemonCollapsed] = useState(false)
  const [moveSort, setMoveSort] = useState<{
    key: MoveSortKey
    dir: 'asc' | 'desc'
  }>({ key: 'name', dir: 'asc' })
  const toggleMoveSort = (key: MoveSortKey) =>
    setMoveSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' },
    )
  const moveSortIndicator = (key: MoveSortKey) =>
    moveSort.key === key ? (moveSort.dir === 'asc' ? ' ▲' : ' ▼') : ''
  const moves = useMemo(() => {
    const direction = moveSort.dir === 'asc' ? 1 : -1
    return moveList
      .filter((m) => m.type.toLowerCase() === type)
      .sort((a, b) => {
        if (moveSort.key === 'name' || moveSort.key === 'category') {
          const left = String(a[moveSort.key]).toLowerCase()
          const right = String(b[moveSort.key]).toLowerCase()
          return left.localeCompare(right) * direction
        }
        const left =
          moveSort.key === 'accuracy' ? moveAccuracy(a) : a[moveSort.key]
        const right =
          moveSort.key === 'accuracy' ? moveAccuracy(b) : b[moveSort.key]
        return (left - right) * direction
      })
  }, [moveList, type, moveSort])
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

  const row = (multiplier: number, types: string[]) =>
    types.length > 0 && (
      <li className="type-matchup-row">
        <DefenseMultiplier multiplier={multiplier} />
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
        <div className="type-detail-badge">
          <TypeMetaChip type={type} />
        </div>

        <section className="type-matchups">
          <h3 className="route-detail-table-title">Type Effectiveness</h3>
          <p className="muted">
            The effectiveness of <strong>{formatConstant(type)}</strong> moves on
            others
          </p>
          <ul className="type-matchup-list">
            {row(2, m.offenseStrong)}
            {row(0.5, m.offenseWeak)}
            {row(0, m.offenseNone)}
          </ul>
          <p className="muted">
            The effectiveness of other moves on{' '}
            <strong>{formatConstant(type)}</strong>
          </p>
          <ul className="type-matchup-list">
            {row(2, m.defenseWeak)}
            {row(0.5, m.defenseStrong)}
            {row(0, m.defenseNone)}
          </ul>
        </section>

        <section className="type-list-section">
          <button
            type="button"
            className="type-section-toggle"
            aria-expanded={!movesCollapsed}
            onClick={() => setMovesCollapsed((v) => !v)}
          >
            <h3 className="route-detail-table-title">Moves ({moves.length})</h3>
            <span
              className={`type-section-arrow${movesCollapsed ? ' collapsed' : ''}`}
              aria-hidden="true"
            >
              ▼
            </span>
          </button>
          <div className="move-table-wrap" hidden={movesCollapsed}>
            <table className="move-table">
              <thead>
                <tr>
                  <th>
                    <button
                      className="sort-btn"
                      onClick={() => toggleMoveSort('name')}
                    >
                      Name{moveSortIndicator('name')}
                    </button>
                  </th>
                  <th>
                    <button
                      className="sort-btn"
                      onClick={() => toggleMoveSort('category')}
                    >
                      Category{moveSortIndicator('category')}
                    </button>
                  </th>
                  <th>
                    <button
                      className="sort-btn"
                      onClick={() => toggleMoveSort('power')}
                    >
                      Power{moveSortIndicator('power')}
                    </button>
                  </th>
                  <th>
                    <button
                      className="sort-btn"
                      onClick={() => toggleMoveSort('accuracy')}
                    >
                      Accuracy{moveSortIndicator('accuracy')}
                    </button>
                  </th>
                  <th>
                    <button
                      className="sort-btn"
                      onClick={() => toggleMoveSort('pp')}
                    >
                      PP{moveSortIndicator('pp')}
                    </button>
                  </th>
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
        </section>

        <section className="type-list-section">
          <button
            type="button"
            className="type-section-toggle"
            aria-expanded={!pokemonCollapsed}
            onClick={() => setPokemonCollapsed((v) => !v)}
          >
            <h3 className="route-detail-table-title">
              Pokemon ({pokemon.length})
            </h3>
            <span
              className={`type-section-arrow${pokemonCollapsed ? ' collapsed' : ''}`}
              aria-hidden="true"
            >
              ▼
            </span>
          </button>
          <div className="move-table-wrap" hidden={pokemonCollapsed}>
            <table className="move-table type-pokemon-table">
              <thead>
                <tr>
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

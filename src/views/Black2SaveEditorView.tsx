import { useMemo, useState } from 'react'
import {
  MAX_EV,
  NATURES,
  NUM_MOVES,
  abilityChoices,
  abilityName,
  itemName,
  itemOptions,
  moveInfo,
  moveOptions,
  parseBlack2Save,
  speciesName,
  speciesOptions,
  writeBlack2Save,
  type Black2Save,
  type PartyMon,
} from '../black2Save'
import { EditablePicker } from './SaveEditorView'

const EV_LABELS = ['HP', 'Atk', 'Def', 'Spe', 'SpA', 'SpD']

export function Black2SaveEditorView() {
  const [save, setSave] = useState<Black2Save | null>(null)
  const [party, setParty] = useState<PartyMon[]>([])
  const [fileName, setFileName] = useState('save.sav')
  const [error, setError] = useState<string | null>(null)

  const species = useMemo(
    () => speciesOptions().map((s) => ({ key: String(s.id), label: s.name })),
    [],
  )
  const items = useMemo(
    () => itemOptions().map((o) => ({ key: String(o.id), label: o.name })),
    [],
  )
  const moves = useMemo(
    () => moveOptions().map((m) => ({ key: String(m.id), label: m.name })),
    [],
  )

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      const parsed = parseBlack2Save(await file.arrayBuffer())
      setSave(parsed)
      setParty(parsed.party.map((m) => ({ ...m })))
      setFileName(file.name)
    } catch (err) {
      setSave(null)
      setParty([])
      setError(err instanceof Error ? err.message : 'Could not read save')
    }
  }

  const update = (i: number, patch: Partial<PartyMon>) =>
    setParty((prev) => prev.map((m, n) => (n === i ? { ...m, ...patch } : m)))

  const setSpecies = (i: number, id: number) => {
    const first = abilityChoices(id)[0]
    update(i, {
      species: id,
      ability: first?.id ?? party[i].ability,
      hiddenAbility: first?.hidden ?? false,
    })
  }

  const setMove = (i: number, slot: number, id: number) => {
    const info = moveInfo(id)
    if (!info) return
    const mon = party[i]
    update(i, {
      moves: mon.moves.map((m, s) => (s === slot ? id : m)),
      pp: mon.pp.map((p, s) => (s === slot ? info.pp : p)),
    })
  }

  const download = () => {
    if (!save) return
    try {
      const bytes = writeBlack2Save(save, party)
      const url = URL.createObjectURL(
        new Blob([bytes as BlobPart], { type: 'application/octet-stream' }),
      )
      const a = document.createElement('a')
      a.href = url
      a.download = fileName
      a.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not write save')
    }
  }

  return (
    <main className="about-page">
      <div className="about-content save-editor">
        <h1 className="about-title">Black 2 Save Editor</h1>
        <p className="about-description">
          Works with Pokémon Black 2 / White 2 and Boundless Black 2 saves.
          Upload your <code>.sav</code>, edit your party, then download the
          modified save. Keep a backup of your original file.
        </p>
        <input
          type="file"
          accept=".sav,.dsv,application/octet-stream"
          onChange={(e) => void onFile(e.target.files?.[0])}
          aria-label="Upload save file"
        />
        {error && <p className="error">{error}</p>}

        {save && (
          <>
            <ul className="save-party">
              {party.map((mon, i) => {
                const name = speciesName(mon.species) ?? `Unknown (#${mon.species})`
                const abilities = abilityChoices(mon.species)
                const abilityOptions = abilities.map((a) => ({
                  key: `${a.id}:${a.hidden ? 1 : 0}`,
                  label: `${abilityName(a.id) ?? `#${a.id}`}${a.hidden ? ' (Hidden)' : ''}`,
                }))
                const maxed = mon.evs.every((ev) => ev === MAX_EV)
                return (
                  <li key={i}>
                    <details className="save-mon">
                      <summary>
                        <strong>{name}</strong>
                        <span className="meta-text"> Lv. {mon.level}</span>
                      </summary>
                      <div className="save-mon-body">
                        <dl className="save-fields">
                          <dt>Pokémon</dt>
                          <dd>
                            <EditablePicker
                              options={species}
                              label="Pokémon"
                              placeholder="Search Pokémon..."
                              onSelect={(k) => setSpecies(i, Number(k))}
                            >
                              <strong>{name}</strong>
                            </EditablePicker>
                          </dd>

                          <dt>Level</dt>
                          <dd>
                            <input
                              className="search"
                              type="number"
                              min={1}
                              max={100}
                              value={mon.level}
                              aria-label="Level"
                              onChange={(e) =>
                                update(i, {
                                  level: Math.min(
                                    100,
                                    Math.max(1, Number(e.target.value) || 1),
                                  ),
                                })
                              }
                            />
                          </dd>

                          <dt>Nature</dt>
                          <dd>
                            <select
                              value={mon.nature}
                              aria-label="Nature"
                              onChange={(e) =>
                                update(i, { nature: Number(e.target.value) })
                              }
                            >
                              {NATURES.map((n, v) => (
                                <option key={n} value={v}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          </dd>

                          <dt>Ability</dt>
                          <dd>
                            <EditablePicker
                              options={abilityOptions}
                              showAll
                              label="ability"
                              placeholder="Search abilities..."
                              onSelect={(k) => {
                                const [id, hidden] = k.split(':').map(Number)
                                update(i, { ability: id, hiddenAbility: !!hidden })
                              }}
                            >
                              <strong>
                                {abilityName(mon.ability) ?? `#${mon.ability}`}
                              </strong>
                              {mon.hiddenAbility && (
                                <span className="ability-hidden-tag">Hidden</span>
                              )}
                            </EditablePicker>
                          </dd>

                          <dt>Held item</dt>
                          <dd>
                            <EditablePicker
                              options={items}
                              label="held item"
                              placeholder="Search items..."
                              onSelect={(k) => update(i, { item: Number(k) })}
                            >
                              <strong>
                                {mon.item === 0
                                  ? 'None'
                                  : (itemName(mon.item) ?? `Item #${mon.item}`)}
                              </strong>
                            </EditablePicker>
                            {mon.item !== 0 && (
                              <button
                                className="move-link"
                                onClick={() => update(i, { item: 0 })}
                              >
                                Remove
                              </button>
                            )}
                          </dd>

                          <dt>EVs</dt>
                          <dd>
                            <label className="shiny-toggle">
                              <input
                                type="checkbox"
                                checked={maxed}
                                onChange={(e) =>
                                  update(i, {
                                    evs: e.target.checked
                                      ? mon.evs.map(() => MAX_EV)
                                      : [...save.party[i].evs],
                                  })
                                }
                              />
                              <span>Max EVs ({MAX_EV} in every stat)</span>
                            </label>
                            <span className="meta-text">
                              {' '}
                              {mon.evs
                                .map((ev, n) => `${EV_LABELS[n]} ${ev}`)
                                .join(' · ')}
                            </span>
                          </dd>
                        </dl>

                        <h3>Moves</h3>
                        <ul className="move-list">
                          {Array.from({ length: NUM_MOVES }, (_, slot) => {
                            const info = moveInfo(mon.moves[slot])
                            return (
                              <li key={slot} className="mb-2">
                                <EditablePicker
                                  options={moves}
                                  label={`move ${slot + 1}`}
                                  placeholder="Search moves..."
                                  onSelect={(k) => setMove(i, slot, Number(k))}
                                >
                                  <span className="move-link">
                                    {info
                                      ? info.name
                                      : mon.moves[slot]
                                        ? `Move #${mon.moves[slot]}`
                                        : '— empty —'}
                                  </span>
                                </EditablePicker>
                                {info && (
                                  <span className="move-meta">
                                    <span className="meta-text">
                                      {info.type} · {info.category}
                                    </span>
                                    <span className="meta-text">
                                      Pow {info.power > 0 ? info.power : '-'}
                                    </span>
                                    <span className="meta-text">
                                      Acc{' '}
                                      {info.accuracy > 0 && info.accuracy <= 100
                                        ? info.accuracy
                                        : '-'}
                                    </span>
                                    <span className="meta-text">PP {info.pp}</span>
                                  </span>
                                )}
                              </li>
                            )
                          })}
                        </ul>
                      </div>
                    </details>
                  </li>
                )
              })}
            </ul>
            <button className="move-link" onClick={download}>
              Download save
            </button>
          </>
        )}
      </div>
    </main>
  )
}

import { Fragment } from 'react'
import {
  formatName,
  moveAccuracy,
  type MoveCatalogItem,
  type MoveDetailItem,
  type MoveLearner,
} from '../pokemon'
import { DetailAccordionSection } from './PokemonDetailView'
import { tmIconUrl } from '../itemCategories'
import { MoveAutocomplete } from '../components/MoveAutocomplete'
import {
  CategoryMetaChip,
  TypeMetaChip,
  moveTags,
  moveTargetInfo,
} from './moveMeta'

interface MoveDetailViewProps {
  moveDetail: MoveDetailItem | null
  moveDetailError: string | null
  loadingMoveDetail: boolean
  moveList: MoveCatalogItem[]
  onOpenMove: (key: string) => void
  allNames: Set<string>
  onSelectPokemon: (name: string) => void
}

export function MoveDetailView({
  moveDetail,
  moveDetailError,
  loadingMoveDetail,
  moveList,
  onOpenMove,
  allNames,
  onSelectPokemon,
}: MoveDetailViewProps) {
  return (
    <main className="move-detail-page !pt-0">
      <div className="block md:hidden">
        <MoveAutocomplete moveList={moveList} onSelectMove={onOpenMove} />
      </div>
      {loadingMoveDetail && <p className="muted">Loading...</p>}
      {moveDetailError && <p className="error">{moveDetailError}</p>}
      {moveDetail && (
        <article className="move-detail-content">
          <h2 className="move-detail-title">
            <img
              className="item-icon item-icon-lg"
              src={tmIconUrl(moveDetail.type)}
              alt=""
              aria-hidden="true"
            />
            {moveDetail.name}
          </h2>
          <p className="move-key">{moveDetail.key}</p>
          <p className="move-description">
            {moveDetail.description || 'No description available.'}
          </p>
          <p className="move-meta move-detail-meta">
            <TypeMetaChip type={moveDetail.type} />
            <CategoryMetaChip category={moveDetail.category} />
            <span className="meta-text">
              Power {moveDetail.power > 0 ? moveDetail.power : '-'}
            </span>
            <span className="meta-text">
              Accuracy{' '}
              {moveAccuracy(moveDetail) > 0 ? moveAccuracy(moveDetail) : '-'}
            </span>
            <span className="meta-text">PP {moveDetail.pp}</span>
          </p>
          <MoveAttributesList move={moveDetail} />
          {moveDetail.tutors && moveDetail.tutors.length > 0 && (
            <DetailAccordionSection title="Move Tutor">
              <dl className="move-attributes">
                {moveDetail.tutors.map((t) => (
                  <Fragment key={t.location}>
                    <dt>Location</dt>
                    <dd>{t.location}</dd>
                    <dt>Requirements</dt>
                    <dd>
                      {t.cost}; the Pokémon must be compatible with the move
                    </dd>
                  </Fragment>
                ))}
              </dl>
            </DetailAccordionSection>
          )}
          {moveDetail.learners && (
            <>
              <LearnerSection
                title="Level Up"
                learners={moveDetail.learners.levelUp}
                allNames={allNames}
                onSelectPokemon={onSelectPokemon}
              />
              <LearnerSection
                title="Breeding"
                learners={moveDetail.learners.egg}
                allNames={allNames}
                onSelectPokemon={onSelectPokemon}
              />
              <LearnerSection
                title="TM/HM"
                learners={moveDetail.learners.tm}
                allNames={allNames}
                onSelectPokemon={onSelectPokemon}
              />
            </>
          )}
        </article>
      )}
    </main>
  )
}

function MoveAttributesList({ move }: { move: MoveCatalogItem }) {
  const flags = move.flags ?? []
  const target = moveTargetInfo(move.target ?? 'selected')
  const tags = moveTags(flags)
  return (
    <dl className="move-attributes">
      <dt>Target</dt>
      <dd>{target.label}</dd>
      <dt>Hits multiple targets</dt>
      <dd>{target.multi ? 'Yes' : 'No'}</dd>
      <dt>Makes contact</dt>
      <dd>{flags.includes('contact') ? 'Yes' : 'No'}</dd>
      {tags.length > 0 && (
        <>
          <dt>Tags</dt>
          <dd>{tags.join(', ')}</dd>
        </>
      )}
    </dl>
  )
}

function LearnerSection({
  title,
  learners,
  allNames,
  onSelectPokemon,
}: {
  title: string
  learners: MoveLearner[]
  allNames: Set<string>
  onSelectPokemon: (name: string) => void
}) {
  if (learners.length === 0) return null
  return (
    <DetailAccordionSection title={`${title} (${learners.length})`}>
      <div className="moves">
        <ul className="move-list">
          {learners.map((l, i) => (
            <li key={`${l.name}-${l.detail}-${i}`} className="mb-2">
              <span className="move-level">{l.detail}</span>
              <button
                className="move-link mb-1"
                onClick={() => onSelectPokemon(l.name.toLowerCase())}
              >
                {formatName(l.name, l.region, allNames)}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </DetailAccordionSection>
  )
}

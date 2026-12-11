import {
  formatConstant,
  formatLocation,
  type Shrine,
  type ShrineService,
} from '../pokemon'
import { BLESSINGS } from '../blessings'
import { TYPE_ICONS } from '../views/moveMeta'

interface ShrineListProps {
  shrines: Shrine[]
  // Show the map each shrine is in (omit on the map's own page)
  showLocation?: boolean
  hasLocationPage?: (region: string, route: string) => boolean
  onOpenLocation?: (region: string, route: string) => void
  onOpenItem: (key: string) => void
}

function typeName(type: string): string {
  return formatConstant(type)
}

function describeService(service: ShrineService): string {
  const type = service.hpType ? typeName(service.hpType) : ''
  switch (service.kind) {
    case 'align':
      return `Hidden Power becomes ${type} (colors unchanged)`
    case 'typeColors':
      return `${type} Blessing: Hidden Power becomes ${type} and it gets ${type}-type colors`
    case 'shiny': {
      const blessing = BLESSINGS.find((b) => b.id === service.blessing)
      return service.legendary && blessing
        ? `${blessing.label}: shiny with legendary colors, Hidden Power becomes ${type}`
        : `Makes it shiny, Hidden Power becomes ${type}`
    }
    case 'invert':
      return 'Swaps its light and dark colors (or puts them back)'
    case 'wash':
      return 'Washes it back to its normal colors (removes shiny, blessings and swaps)'
  }
}

function paletteFor(service: ShrineService) {
  if (service.kind !== 'typeColors' && !service.legendary) return null
  return BLESSINGS.find((b) => b.id === service.blessing)?.palette ?? null
}

export function ShrineList({
  shrines,
  showLocation = true,
  hasLocationPage,
  onOpenLocation,
  onOpenItem,
}: ShrineListProps) {
  return (
    <div className="shrine-list">
      {shrines.map((shrine) => (
        <section className="shrine-card" key={shrine.id}>
          <h3 className="shrine-name">{shrine.name}</h3>
          {showLocation && (
            <p className="shrine-location muted">
              {hasLocationPage?.(shrine.region, shrine.route) &&
              onOpenLocation ? (
                <button
                  type="button"
                  className="move-table-link"
                  onClick={() => onOpenLocation(shrine.region, shrine.route)}
                >
                  {formatLocation(shrine.route)}
                </button>
              ) : (
                formatLocation(shrine.route)
              )}
              {shrine.region && <> · {formatConstant(shrine.region)}</>}
            </p>
          )}
          <ul className="shrine-services">
            {shrine.services.map((service, index) => {
              const palette = paletteFor(service)
              const typeIcon =
                !palette && service.hpType ? TYPE_ICONS[service.hpType] : null
              return (
                <li key={index}>
                  {palette && (
                    <span
                      className="shrine-swatch"
                      style={{
                        background: `linear-gradient(135deg, ${palette.color1} 50%, ${palette.color2} 50%)`,
                      }}
                      aria-hidden="true"
                    />
                  )}
                  {typeIcon && (
                    <img
                      className="shrine-swatch shrine-type-icon"
                      src={typeIcon}
                      alt={`${typeName(service.hpType!)} icon`}
                      width={20}
                      height={20}
                    />
                  )}
                  <span className="shrine-service-text">
                    {describeService(service)}
                  </span>
                  <span className="shrine-cost">
                    {service.itemKey ? (
                      <button
                        type="button"
                        className="move-table-link"
                        onClick={() => onOpenItem(service.itemKey!)}
                      >
                        {formatConstant(service.itemKey)}
                      </button>
                    ) : service.money ? (
                      `¥${service.money.toLocaleString()}`
                    ) : (
                      'Free'
                    )}
                    {service.freeIfAltered && (
                      <span className="muted">
                        {' '}
                        (free if already shiny, recolored or swapped)
                      </span>
                    )}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

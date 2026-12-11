import { useLayoutEffect, useRef } from 'react'

interface AppHeaderProps {
  active:
    | 'pokedex'
    | 'moves'
    | 'items'
    | 'shrines'
    | 'locations'
    | 'trainers'
    | 'about'
    | null
  onNavigateHome: () => void
  onNavigatePokedex: () => void
  onNavigateMoves: () => void
  onNavigateItems: () => void
  onNavigateShrines: () => void
  onNavigateLocations: () => void
  onNavigateTrainers: () => void
  onNavigateAbout: () => void
  mobileSidebarOpen?: boolean
  onToggleSidebar?: () => void
}

interface NavItem {
  key:
    | 'pokedex'
    | 'moves'
    | 'items'
    | 'shrines'
    | 'locations'
    | 'trainers'
    | 'about'
  label: string
  onClick: () => void
}

export function AppHeader({
  active,
  onNavigateHome,
  onNavigatePokedex,
  onNavigateMoves,
  onNavigateItems,
  onNavigateShrines,
  onNavigateLocations,
  onNavigateTrainers,
  onNavigateAbout,
  mobileSidebarOpen,
  onToggleSidebar,
}: AppHeaderProps) {
  const headerRef = useRef<HTMLElement>(null)
  const navItems: NavItem[] = [
    { key: 'pokedex', label: 'Pokédex', onClick: onNavigatePokedex },
    { key: 'moves', label: 'Moves', onClick: onNavigateMoves },
    { key: 'items', label: 'Items', onClick: onNavigateItems },
    { key: 'shrines', label: 'Shrines', onClick: onNavigateShrines },
    { key: 'locations', label: 'Locations', onClick: onNavigateLocations },
    { key: 'trainers', label: 'Trainers', onClick: onNavigateTrainers },
    { key: 'about', label: 'About', onClick: onNavigateAbout },
  ]
  const secondRowKeys = new Set<NavItem['key']>(['items', 'shrines', 'about'])
  const primaryNavItems = navItems.filter((item) => item.key !== 'about')
  const aboutNavItem = navItems.find((item) => item.key === 'about')
  const secondRowItems = navItems.filter((item) => secondRowKeys.has(item.key))

  useLayoutEffect(() => {
    const root = document.documentElement

    const updateHeaderHeight = () => {
      const height = headerRef.current?.offsetHeight ?? 0
      root.style.setProperty('--app-header-height', `${height}px`)
    }

    updateHeaderHeight()

    const observer = new ResizeObserver(updateHeaderHeight)
    if (headerRef.current) observer.observe(headerRef.current)

    void document.fonts?.ready.then(() => {
      updateHeaderHeight()
    })

    return () => {
      observer.disconnect()
      root.style.removeProperty('--app-header-height')
    }
  }, [])

  return (
    <header className="app-header" ref={headerRef}>
      <div className="topbar">
        {onToggleSidebar && (
          <button
            className="mobile-nav-launcher"
            onClick={onToggleSidebar}
            aria-label={
              mobileSidebarOpen
                ? `Close ${active === 'moves' || active === 'items' ? active : 'Pokédex'} sidebar`
                : `Open ${active === 'moves' || active === 'items' ? active : 'Pokédex'} sidebar`
            }
          >
            <span className="mobile-nav-launcher-icon" aria-hidden="true">
              <span className="mobile-nav-launcher-line" />
              <span className="mobile-nav-launcher-line" />
              <span className="mobile-nav-launcher-line" />
            </span>
          </button>
        )}
        <button
          className="brand"
          onClick={onNavigateHome}
          aria-label="Go to Pokédex home"
        >
          <img
            className="brand-crystal"
            src="/crystal.png"
            alt=""
            aria-hidden="true"
          />
          DEX
        </button>
        <nav className="topnav" aria-label="Primary">
          {primaryNavItems.map((item) => (
            <button
              key={item.key}
              className={[
                active === item.key ? 'active' : '',
                item.key === 'items' || item.key === 'shrines'
                  ? 'topnav-items-inline'
                  : '',
              ]
                .filter(Boolean)
                .join(' ')}
              onClick={item.onClick}
            >
              {item.label}
            </button>
          ))}
          {aboutNavItem && (
            <button
              className={
                active === aboutNavItem.key
                  ? 'active topnav-about-inline'
                  : 'topnav-about-inline'
              }
              onClick={aboutNavItem.onClick}
            >
              {aboutNavItem.label}
            </button>
          )}
        </nav>
      </div>
      {secondRowItems.length > 0 && (
        <nav className="topnav-about-row" aria-label="More">
          {secondRowItems.map((item) => (
            <button
              key={item.key}
              className={active === item.key ? 'active' : ''}
              onClick={item.onClick}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}
    </header>
  )
}

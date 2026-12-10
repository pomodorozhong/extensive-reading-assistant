import { CheckIcon, HamburgerMenuIcon } from '@radix-ui/react-icons'
import { DropdownMenu, Flex, IconButton } from '@radix-ui/themes'
import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { loadVocabulary } from '../lib/storage'
import { Onboarding } from './Onboarding'
import { PwaStatus } from './PwaStatus'

const NAV = [
  { to: '/new', label: 'New Story' },
  { to: '/stories', label: 'My Stories' },
  { to: '/vocabulary', label: 'Vocabulary' },
  { to: '/exam', label: 'Exam' },
  { to: '/settings', label: 'Settings' },
] as const

// My Stories stays current while a story is open.
function isCurrent(pathname: string, to: string): boolean {
  return to === '/stories' ? pathname.startsWith('/stories') : pathname === to
}

export function Layout() {
  const { pathname } = useLocation()
  useEffect(() => {
    loadVocabulary()
  }, [])

  return (
    <div className="app-shell">
      <header className="app-header">
        <Flex align="center" justify="between" gap="3" className="app-header-inner">
          <Link to="/" className="brand">
            Extensive Reading
          </Link>

          <nav className="nav-desktop" aria-label="Main navigation">
            {NAV.map((item) => (
              <NavLink key={item.to} to={item.to} className={isCurrent(pathname, item.to) ? 'nav-link is-current' : 'nav-link'}>
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="nav-menu-btn">
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                <IconButton variant="ghost" aria-label="Open menu">
                  <HamburgerMenuIcon />
                </IconButton>
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end" aria-label="Main navigation">
                {NAV.map((item) => (
                  <DropdownMenu.Item key={item.to} asChild>
                    <NavLink to={item.to} className="nav-menu-link">
                      {item.label}
                      <CheckIcon className="nav-current-icon" aria-hidden="true" />
                    </NavLink>
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
        </Flex>
      </header>

      <main className="app-main">
        <Outlet />
      </main>
      <PwaStatus />
      <Onboarding />
    </div>
  )
}

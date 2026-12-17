import type { ThemeProps } from '@radix-ui/themes'

/**
 * Mockup themes for the design review, shown only in prototype mode (open the app with
 * ?prototype=1). Each theme names a set of colour, font, and shape tokens; the tokens themselves live
 * in `src/theme/tokens.css` under `html[data-era-theme='<id>']`. This list holds what the switcher
 * shows and the Radix Themes settings that go with each set. "Current" is the app as it is on main,
 * with no tokens, so it can be compared with the others on the same page.
 */
export interface MockupTheme {
  id: string
  name: string
  description: string
  radix: Pick<ThemeProps, 'accentColor' | 'grayColor' | 'radius'>
}

/** The app's normal look: what every visitor sees outside prototype mode. */
export const CURRENT_RADIX: MockupTheme['radix'] = { accentColor: 'blue', radius: 'medium' }

export const MOCKUP_THEMES: readonly MockupTheme[] = [
  {
    id: 'current',
    name: 'Current',
    description: 'The app as it is today, for comparison.',
    radix: CURRENT_RADIX,
  },
  {
    id: 'meadow',
    name: 'Meadow',
    description: "美幸's 2026-12 mockup: deep green, cool paper, Literata and Instrument Sans.",
    radix: { accentColor: 'jade', grayColor: 'sage', radius: 'full' },
  },
  {
    id: 'clay',
    name: 'Clay',
    description: 'Terracotta on warm cream, Source Serif and Figtree, softer corners.',
    radix: { accentColor: 'bronze', grayColor: 'sand', radius: 'large' },
  },
  {
    id: 'harbor',
    name: 'Harbor',
    description: 'Ink blue on misty paper, Newsreader and Nunito, the roundest shapes.',
    radix: { accentColor: 'indigo', grayColor: 'slate', radius: 'full' },
  },
]

/** Prototype mode opens on 美幸's theme; the normal app never reads this. */
export const DEFAULT_THEME_ID = 'meadow'

const THEME_KEY = 'era.mockup.theme'
const PROTOTYPE_KEY = 'era.mockup.prototype'

export function findTheme(id: string | null | undefined): MockupTheme {
  return MOCKUP_THEMES.find((theme) => theme.id === id) ?? findTheme(DEFAULT_THEME_ID)
}

export function nextThemeId(id: string, step = 1): string {
  const index = MOCKUP_THEMES.findIndex((theme) => theme.id === id)
  const next = (Math.max(index, 0) + step + MOCKUP_THEMES.length) % MOCKUP_THEMES.length
  return MOCKUP_THEMES[next].id
}

/**
 * The prototype flag from the URL, before the hash (`/?prototype=1#/stories`) or inside the hash
 * route (`#/stories?prototype=1`): '1' turns prototype mode on, '0' turns it off, null leaves it as it was.
 */
export function prototypeFlag(search: string, hash: string): '1' | '0' | null {
  const hashQuery = hash.includes('?') ? hash.slice(hash.indexOf('?')) : ''
  for (const query of [hashQuery, search]) {
    const value = new URLSearchParams(query).get('prototype')
    if (value === '1' || value === '0') return value
  }
  return null
}

/**
 * Whether the design-review prototype is on. ?prototype=1 turns it on and remembers that on this
 * device, so later links without the flag stay in it; ?prototype=0 turns it off and forgets it.
 * Without either, a visitor who never used the flag gets the normal app.
 */
export function isPrototypeMode(location: Pick<Location, 'search' | 'hash'> = window.location): boolean {
  const flag = prototypeFlag(location.search, location.hash)
  try {
    if (flag === '1') localStorage.setItem(PROTOTYPE_KEY, '1')
    if (flag === '0') localStorage.removeItem(PROTOTYPE_KEY)
    if (flag !== null) return flag === '1'
    return localStorage.getItem(PROTOTYPE_KEY) === '1'
  } catch {
    return flag === '1'
  }
}

export function loadThemeId(): string {
  try {
    return findTheme(localStorage.getItem(THEME_KEY)).id
  } catch {
    return DEFAULT_THEME_ID
  }
}

export function saveThemeId(id: string): void {
  try {
    localStorage.setItem(THEME_KEY, id)
  } catch {
    // Private windows or blocked storage: the theme still changes, it just isn't remembered.
  }
}

/**
 * Sets the tokens on <html>, so the page background and anything outside the Radix root follow too.
 * "Current" (and the normal app) leaves no attribute, so none of the mockup CSS applies.
 */
export function applyThemeId(id: string | null): void {
  if (id && id !== 'current') document.documentElement.dataset.eraTheme = id
  else delete document.documentElement.dataset.eraTheme
}

/**
 * True while the reader is typing, so the theme hotkey never eats a letter: text inputs, text areas,
 * selects, editable text, and Radix Select menus.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  return Boolean(target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="listbox"], [role="combobox"]'))
}

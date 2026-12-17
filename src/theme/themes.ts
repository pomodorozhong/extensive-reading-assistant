import type { ThemeProps } from '@radix-ui/themes'

/**
 * Mockup themes for the design review: each one names a set of colour, font, and shape tokens. The
 * tokens themselves live in `src/theme/tokens.css` under `html[data-era-theme='<id>']`; this list
 * holds what the switcher shows and the Radix Themes settings that go with each set.
 */
export interface MockupTheme {
  id: string
  name: string
  description: string
  radix: Pick<ThemeProps, 'accentColor' | 'grayColor' | 'radius'>
}

export const MOCKUP_THEMES: readonly MockupTheme[] = [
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

export const DEFAULT_THEME_ID = MOCKUP_THEMES[0].id

const STORAGE_KEY = 'era.mockup.theme'

export function findTheme(id: string | null | undefined): MockupTheme {
  return MOCKUP_THEMES.find((theme) => theme.id === id) ?? MOCKUP_THEMES[0]
}

export function nextThemeId(id: string, step = 1): string {
  const index = MOCKUP_THEMES.findIndex((theme) => theme.id === id)
  const next = (Math.max(index, 0) + step + MOCKUP_THEMES.length) % MOCKUP_THEMES.length
  return MOCKUP_THEMES[next].id
}

export function loadThemeId(): string {
  try {
    return findTheme(localStorage.getItem(STORAGE_KEY)).id
  } catch {
    return DEFAULT_THEME_ID
  }
}

export function saveThemeId(id: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    // Private windows or blocked storage: the theme still changes, it just isn't remembered.
  }
}

/** Sets the tokens on <html>, so the page background and anything outside the Radix root follow too. */
export function applyThemeId(id: string): void {
  document.documentElement.dataset.eraTheme = id
}

/**
 * True while the reader is typing, so the theme hotkey never eats a letter: text inputs, text areas,
 * selects, editable text, and Radix Select menus.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  if (target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="listbox"], [role="combobox"]')) {
    return true
  }
  return false
}

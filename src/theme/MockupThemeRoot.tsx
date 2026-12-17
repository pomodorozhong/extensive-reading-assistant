import { Theme } from '@radix-ui/themes'
import { useEffect, useState, type ReactNode } from 'react'
import './switcher.css'
import { applyThemeId, findTheme, isTypingTarget, loadThemeId, MOCKUP_THEMES, nextThemeId, saveThemeId } from './themes'

/**
 * Design-review mockup: the Radix theme plus a set of named tokens that can be switched at runtime.
 * Press T to go to the next theme (Shift+T for the previous one), or use the small switcher in the
 * bottom-left corner. The choice is remembered on this device.
 */
export function MockupThemeRoot({ children }: { children: ReactNode }) {
  const [themeId, setThemeId] = useState(() => {
    const id = loadThemeId()
    applyThemeId(id)
    return id
  })
  const theme = findTheme(themeId)

  useEffect(() => {
    applyThemeId(themeId)
    saveThemeId(themeId)
  }, [themeId])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 't' && event.key !== 'T') return
      if (event.metaKey || event.ctrlKey || event.altKey || event.isComposing || event.defaultPrevented) return
      if (isTypingTarget(event.target)) return
      setThemeId((id) => nextThemeId(id, event.shiftKey ? -1 : 1))
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <Theme appearance="light" scaling="100%" {...theme.radix}>
      {children}
      <aside className="mockup-theme-switcher" aria-label="Mockup theme" title={theme.description}>
        <span className="mockup-theme-tag">Mockup</span>
        <label className="mockup-theme-label">
          <span className="visually-hidden">Theme</span>
          <select value={themeId} onChange={(event) => setThemeId(event.target.value)}>
            {MOCKUP_THEMES.map((option, index) => (
              <option key={option.id} value={option.id}>
                {index + 1}. {option.name}
              </option>
            ))}
          </select>
        </label>
        <kbd className="mockup-theme-key" title="Press T for the next theme, Shift+T for the previous one">T</kbd>
      </aside>
    </Theme>
  )
}

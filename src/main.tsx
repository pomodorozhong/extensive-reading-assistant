import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.tsx'
import { LibraryUnavailable } from './components/LibraryUnavailable.tsx'
import { LibraryUnavailableError, openIndexedDbStore } from './lib/indexeddb-store.ts'
import { mergeOldTabSaves, setLibraryStore } from './lib/storage.ts'
import { MockupThemeRoot } from './theme/MockupThemeRoot.tsx'
import { applyThemeId, loadThemeId } from './theme/themes.ts'
import '@radix-ui/themes/styles.css'
import './theme/fonts.css'
import './theme/tokens.css'
import './index.css'

// The remembered mockup theme goes on <html> first, so the page does not flash Meadow while the library loads.
applyThemeId(loadThemeId())

// Pages read the library synchronously, so it is loaded (and moved from localStorage the first time)
// before the first render.
let libraryOpened = true
try {
  const store = await openIndexedDbStore()
  if (store) {
    setLibraryStore(store)
    await mergeOldTabSaves().catch((error) => console.warn('Saves from an older tab could not be merged yet.', error))
  }
} catch (error) {
  if (!(error instanceof LibraryUnavailableError)) throw error
  console.error(error)
  libraryOpened = false
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MockupThemeRoot>
      {libraryOpened ? (
        <HashRouter>
          <App />
        </HashRouter>
      ) : (
        <LibraryUnavailable />
      )}
    </MockupThemeRoot>
  </StrictMode>,
)

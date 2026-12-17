import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.tsx'
import { LibraryUnavailable } from './components/LibraryUnavailable.tsx'
import { LibraryUnavailableError, openIndexedDbStore } from './lib/indexeddb-store.ts'
import { mergeOldTabSaves, setLibraryStore } from './lib/storage.ts'
import { MockupThemeRoot } from './theme/MockupThemeRoot.tsx'
import { applyThemeId, isPrototypeMode, loadThemeId } from './theme/themes.ts'
import '@radix-ui/themes/styles.css'
import './theme/fonts.css'
import './theme/tokens.css'
import './index.css'
import './theme/prototype.css'

// The design-review mockup themes appear only in prototype mode (?prototype=1); see doc/development.md.
// Its remembered theme goes on <html> first, so the page does not flash another look while the library loads.
const prototype = isPrototypeMode()
if (prototype) applyThemeId(loadThemeId())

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
    <MockupThemeRoot prototype={prototype}>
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

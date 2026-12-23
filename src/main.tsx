import { Theme } from '@radix-ui/themes'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.tsx'
import { LibraryUnavailable } from './components/LibraryUnavailable.tsx'
import { LibraryUnavailableError, openIndexedDbStore } from './lib/indexeddb-store.ts'
import { mergeOldTabSaves, setLibraryStore } from './lib/storage.ts'
import '@radix-ui/themes/styles.css'
import './theme/fonts.css'
import './theme/tokens.css'
import './index.css'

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
    <Theme appearance="light" accentColor="jade" grayColor="sage" radius="full" scaling="100%">
      {libraryOpened ? (
        <HashRouter>
          <App />
        </HashRouter>
      ) : (
        <LibraryUnavailable />
      )}
    </Theme>
  </StrictMode>,
)

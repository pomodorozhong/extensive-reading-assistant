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

// Load the fonts before the first render: one that arrives later rewraps a story after it opened at the
// reader's place, which moves the text and saves the wrong place. A slow connection waits a second at most.
const fontsReady = Promise.race([
  Promise.allSettled([document.fonts.load('1em Literata'), document.fonts.load("1em 'Instrument Sans'")]),
  new Promise((resolve) => setTimeout(resolve, 1000)),
])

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

await fontsReady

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

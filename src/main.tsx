import { Theme } from '@radix-ui/themes'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.tsx'
import { openIndexedDbStore } from './lib/indexeddb-store.ts'
import { setLibraryStore } from './lib/storage.ts'
import '@radix-ui/themes/styles.css'
import './index.css'

// Pages read the library synchronously, so it is loaded (and moved from localStorage the first time)
// before the first render.
const store = await openIndexedDbStore()
if (store) setLibraryStore(store)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Theme appearance="light" accentColor="blue" radius="medium" scaling="100%">
      <HashRouter>
        <App />
      </HashRouter>
    </Theme>
  </StrictMode>,
)

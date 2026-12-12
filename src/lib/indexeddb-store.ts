import { STORIES_KEY, VOCABULARY_KEY, type LibraryStore, type LibraryWrite } from './library-store.ts'

/**
 * The library in IndexedDB (#60). `localStorage` holds about 5 MB and is rewritten whole on every
 * word tap; here each story and each Vocabulary word is its own record, and a write puts only the
 * records that changed. Reads come from a copy in memory, loaded once when the app starts, so the
 * pages can keep reading synchronously.
 *
 * Stories have an order (newest first, saved starters last), which records keyed by ID do not keep,
 * so the list of IDs is stored on its own in `meta`.
 */
const DB_NAME = 'era'
const DB_VERSION = 1
const STORIES = 'stories'
const VOCABULARY = 'vocabulary'
const META = 'meta'
const ORDER = 'story-order'
const MIGRATED = 'migrated-from-local-storage'
const CHANNEL = 'era-library'
/** Set in `localStorage` once the library is in IndexedDB, so a later failure to open it is not mistaken for no library. */
const MOVED_KEY = 'era.v1.library-in-indexeddb'
/** Some Safari versions leave `indexedDB.open` pending forever; past this, opening has failed. */
const OPEN_TIMEOUT_MS = 5000

/** IndexedDB holds the library but could not be opened, so the app must not start on an empty one. */
export class LibraryUnavailableError extends Error {}

type StoryRecord = { id: string }
type WordRecord = { key: string }

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('The save was aborted.'))
  })
}

function openDatabase(timeoutMs: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    let gaveUp = false
    const timer = setTimeout(() => {
      gaveUp = true
      reject(new Error('IndexedDB did not open in time.'))
    }, timeoutMs)
    req.onupgradeneeded = () => {
      const db = req.result
      db.createObjectStore(STORIES, { keyPath: 'id' })
      db.createObjectStore(VOCABULARY, { keyPath: 'key' })
      db.createObjectStore(META)
    }
    req.onsuccess = () => {
      clearTimeout(timer)
      // An open that finishes after the app gave up must not move the library under it.
      if (gaveUp) req.result.close()
      else resolve(req.result)
    }
    req.onerror = () => {
      clearTimeout(timer)
      reject(req.error)
    }
  })
}

function libraryMoved(): boolean {
  try {
    return localStorage.getItem(MOVED_KEY) !== null
  } catch {
    return false
  }
}

function legacyList<T>(key: string, valid: (entry: Record<string, unknown>) => boolean): T[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    // Records need their key to be stored at all; storage.ts checks the rest as it does today.
    return Array.isArray(parsed) ? parsed.filter((entry) => entry && typeof entry === 'object' && valid(entry)) : []
  } catch {
    return []
  }
}

/**
 * Copy the `localStorage` library into IndexedDB once. The check for an earlier copy, the copy, and
 * its marker are one transaction, which commits whole or not at all, and the browser runs one such
 * transaction at a time: two tabs starting together copy once, and a failed copy leaves the old
 * entries to try again. They are removed only after it commits.
 */
async function migrate(db: IDBDatabase): Promise<void> {
  const tx = db.transaction([STORIES, VOCABULARY, META], 'readwrite')
  const meta = tx.objectStore(META)
  const migrated = meta.get(MIGRATED)
  let copied = false
  migrated.onsuccess = () => {
    if (migrated.result !== undefined) return
    copied = true
    const stories = legacyList<StoryRecord>(STORIES_KEY, (entry) => typeof entry.id === 'string')
    const words = legacyList<WordRecord>(VOCABULARY_KEY, (entry) => typeof entry.key === 'string')
    const storyStore = tx.objectStore(STORIES)
    const wordStore = tx.objectStore(VOCABULARY)
    storyStore.clear()
    wordStore.clear()
    for (const story of stories) storyStore.put(story)
    for (const word of words) wordStore.put(word)
    meta.put([...new Set(stories.map((story) => story.id))], ORDER)
    meta.put(new Date().toISOString(), MIGRATED)
  }
  await done(tx)

  // Old entries that reappear after the move were written by a tab still running a version from
  // before it; storage.ts merges them in (mergeOldTabSaves) and removes them once that is saved.
  if (!copied && libraryMoved()) return

  try {
    // The old entries go first: a localStorage too full for the marker has room once they are gone,
    // and a marker left unwritten would keep them, and keep it full, on every start.
    localStorage.removeItem(STORIES_KEY)
    localStorage.removeItem(VOCABULARY_KEY)
    localStorage.setItem(MOVED_KEY, 'yes')
  } catch {
    // Without the marker, a later failure to open falls back to localStorage; the next start sets it.
  }
}

async function readAll(db: IDBDatabase): Promise<{ stories: StoryRecord[]; vocabulary: WordRecord[] }> {
  const tx = db.transaction([STORIES, VOCABULARY, META])
  const [records, vocabulary, order] = await Promise.all([
    request(tx.objectStore(STORIES).getAll() as IDBRequest<StoryRecord[]>),
    request(tx.objectStore(VOCABULARY).getAll() as IDBRequest<WordRecord[]>),
    request(tx.objectStore(META).get(ORDER) as IDBRequest<string[] | undefined>),
  ])
  const position = new Map((order ?? []).map((id, index) => [id, index]))
  // A story missing from the order (written by another tab, say) goes first, as a new story would.
  const stories = [...records].sort((a, b) => (position.get(a.id) ?? -1) - (position.get(b.id) ?? -1))
  return { stories, vocabulary }
}

class IndexedDbStore implements LibraryStore {
  private stories!: StoryRecord[]
  private vocabulary!: WordRecord[]
  /** The JSON of each record as last saved, to find what changed without rereading the database. */
  private storyJson!: Map<string, string>
  private wordJson!: Map<string, string>
  private readonly db: IDBDatabase
  private readonly channel: BroadcastChannel | null
  /** Counts the writes that changed the copy in memory, so a reload can tell it read too early. */
  private writes = 0

  constructor(db: IDBDatabase, data: { stories: StoryRecord[]; vocabulary: WordRecord[] }) {
    this.db = db
    // A newer version of the app opening the database in another tab needs this connection closed.
    db.onversionchange = () => db.close()
    this.load(data)
    // Another tab's saves reach this one, so a tab left open does not show or save a stale library.
    this.channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)
    if (this.channel) {
      this.channel.onmessage = () => void this.reload()
      // Node (the tests) would otherwise wait for the channel before exiting; browsers have no unref.
      ;(this.channel as BroadcastChannel & { unref?: () => void }).unref?.()
    }
  }

  readStories(): unknown {
    return this.stories
  }

  readVocabulary(): unknown {
    return this.vocabulary
  }

  private load(data: { stories: StoryRecord[]; vocabulary: WordRecord[] }): void {
    this.stories = data.stories
    this.vocabulary = data.vocabulary
    this.storyJson = new Map(data.stories.map((story) => [story.id, JSON.stringify(story)]))
    this.wordJson = new Map(data.vocabulary.map((word) => [word.key, JSON.stringify(word)]))
  }

  /**
   * Read the library again, after another tab's save or this tab's refused one. A write that
   * starts here while the read is under way is not in what it reads, so loading that would undo
   * the write in memory, and the next save would undo it in the database too; such a read is
   * thrown away and made again, and the new read, queued after that write, includes it.
   */
  private async reload(): Promise<void> {
    for (;;) {
      const writes = this.writes
      try {
        const data = await readAll(this.db)
        if (this.writes === writes) {
          this.load(data)
          return
        }
      } catch {
        // Keep the copy in memory; the next save or reload tries again.
        return
      }
    }
  }

  async write(next: LibraryWrite): Promise<void> {
    const tx = this.db.transaction([STORIES, VOCABULARY, META], 'readwrite')
    try {
      await this.writeIn(tx, next)
    } catch (error) {
      // A request that throws, such as a value that cannot be stored, must not let the others commit.
      try {
        tx.abort()
      } catch {
        // Already finished.
      }
      throw error
    }
  }

  private async writeIn(tx: IDBTransaction, next: LibraryWrite): Promise<void> {
    let changes = 0
    let storyJson = this.storyJson
    let wordJson = this.wordJson
    if (next.stories) {
      storyJson = new Map()
      const store = tx.objectStore(STORIES)
      for (const story of next.stories) {
        const json = JSON.stringify(story)
        storyJson.set(story.id, json)
        if (this.storyJson.get(story.id) !== json) {
          store.put(story)
          changes++
        }
      }
      for (const id of this.storyJson.keys()) {
        if (!storyJson.has(id)) {
          store.delete(id)
          changes++
        }
      }
      const order = next.stories.map((story) => story.id)
      if (order.join('\n') !== this.stories.map((story) => story.id).join('\n')) {
        tx.objectStore(META).put(order, ORDER)
        changes++
      }
    }
    if (next.vocabulary) {
      wordJson = new Map()
      const store = tx.objectStore(VOCABULARY)
      for (const word of next.vocabulary) {
        const json = JSON.stringify(word)
        wordJson.set(word.key, json)
        if (this.wordJson.get(word.key) !== json) {
          store.put(word)
          changes++
        }
      }
      for (const key of this.wordJson.keys()) {
        if (!wordJson.has(key)) {
          store.delete(key)
          changes++
        }
      }
    }
    if (changes === 0) {
      tx.abort()
      return
    }

    // Pages read the new library at once; if the save fails, the copy goes back to what is stored.
    if (next.stories) this.stories = next.stories
    if (next.vocabulary) this.vocabulary = next.vocabulary
    this.storyJson = storyJson
    this.wordJson = wordJson
    this.writes++
    try {
      await done(tx)
    } catch (error) {
      await this.reload()
      throw error
    }
    this.channel?.postMessage('changed')
  }
}

/**
 * Open the library in IndexedDB, copying it over from `localStorage` the first time. Before the
 * library has moved, resolves to null where IndexedDB is missing or fails, and the app keeps the
 * `localStorage` library. After it has moved, `localStorage` holds no library, so a failure rejects
 * with `LibraryUnavailableError` instead of starting the app empty and saving where the next start
 * will not look.
 */
export async function openIndexedDbStore({ timeoutMs = OPEN_TIMEOUT_MS } = {}): Promise<LibraryStore | null> {
  try {
    if (typeof indexedDB === 'undefined') throw new Error('This browser has no IndexedDB.')
    const db = await openDatabase(timeoutMs)
    await migrate(db)
    return new IndexedDbStore(db, await readAll(db))
  } catch (error) {
    if (libraryMoved()) throw new LibraryUnavailableError('The library in IndexedDB could not be opened.', { cause: error })
    console.warn('Keeping the library in localStorage: IndexedDB could not be opened.', error)
    return null
  }
}

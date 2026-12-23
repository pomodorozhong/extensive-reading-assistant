import { ArrowLeftIcon, CheckIcon, Cross2Icon } from '@radix-ui/react-icons'
import {
  Badge,
  Button,
  Container,
  Dialog,
  Flex,
  Heading,
  IconButton,
  Progress,
  Select,
  Spinner,
  Switch,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@radix-ui/themes'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ExamButton } from '../components/ExamButton'
import { NextStoryBar } from '../components/NextStoryBar'
import { StoryChips } from '../components/StoryChips'
import { VocabularyReport } from '../components/VocabularyReport'
import { isDebugFixture } from '../lib/debug-fixtures'
import { lookupDefinition, preloadShards, whenIdle } from '../lib/dictionary'
import { tagPartsOfSpeech, type PartOfSpeech } from '../lib/part-of-speech'
import { finishStory, loadProgress, saveReadingPosition } from '../lib/progress'
import {
  READING_FONTS,
  READING_FONT_LABELS,
  READING_FONT_STACKS,
  MAX_READING_SIZE,
  MIN_READING_SIZE,
  isReadingFont,
} from '../lib/reading-type'
import type { ReadingFont } from '../lib/reading-type'
import { getStory, loadSettings, saveSettings, updateExplanations, updateWordExplanation, updateWordMark } from '../lib/storage'
import { explanationsNeedRefresh, explanationText, refreshExplanations } from '../lib/explanations'
import { splitSectionBreaks, splitTouchingPunctuation, tokenize } from '../lib/tokenize'
import type { Story, WordMark } from '../types'

// Wide enough for the story and the Vocabulary card beside it; narrower screens use the bottom bar instead.
const SIDE_PANEL_QUERY = '(min-width: 941px)'

function subscribeToSidePanelQuery(onChange: () => void) {
  const query = window.matchMedia(SIDE_PANEL_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function useSidePanel() {
  return useSyncExternalStore(subscribeToSidePanelQuery, () => window.matchMedia(SIDE_PANEL_QUERY).matches)
}

// About the height of the bottom bar, which covers the end of the viewport on narrow screens.
const BOTTOM_BAR_HEIGHT = 72

type WordEntry = { key: string; sample: string; index: number }

// How long scrolling must pause before the reading position is saved.
const POSITION_SAVE_DELAY = 400

// A restored word sits this far below the header, so the line above it hints at what came before.
const RESTORE_MARGIN = 16

/** The first word at the top of the screen, and how far its top is below the header. */
type Anchor = { index: number; offset: number }

// The sticky header's bottom edge: words above it are hidden behind it.
function topEdge(): number {
  return Math.max(0, document.querySelector('.app-header')?.getBoundingClientRect().bottom ?? 0)
}

/**
 * The first word whose line ends below the header, found by binary search, since words are laid out
 * in reading order. Past the end of the story, the last word.
 */
function firstVisibleWord(wordIndices: number[]): Anchor | null {
  const edge = topEdge()
  let low = 0
  let high = wordIndices.length - 1
  let found = wordIndices.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const word = document.getElementById(`word-${wordIndices[middle]}`)
    if (!word) return null
    if (word.getBoundingClientRect().bottom > edge) {
      found = middle
      high = middle - 1
    } else {
      low = middle + 1
    }
  }
  const word = found >= 0 ? document.getElementById(`word-${wordIndices[found]}`) : null
  return word ? { index: wordIndices[found], offset: word.getBoundingClientRect().top - edge } : null
}

/** Scroll so the word's top is `offset` pixels below the header. */
function scrollToWord({ index, offset }: Anchor): void {
  const word = document.getElementById(`word-${index}`)
  if (!word) return
  window.scrollTo({ top: Math.max(0, window.scrollY + word.getBoundingClientRect().top - topEdge() - offset) })
}

export function StoryView() {
  const { id } = useParams()
  // A new key starts the page fresh, so lookups and the open meaning never carry over between stories.
  return <StoryReader key={id} id={id} />
}

function StoryReader({ id }: { id: string | undefined }) {
  const [searchParams] = useSearchParams()
  const [story, setStory] = useState<Story | undefined>(() => (id ? getStory(id) : undefined))
  const [showVocabularyReport] = useState(() => loadSettings().showVocabularyReport)
  const [readingSize, setReadingSize] = useState(() => loadSettings().readingSize)
  const [readingFont, setReadingFont] = useState<ReadingFont>(() => loadSettings().readingFont)
  // Definitions are chosen for the Settings level (#14).
  const [level] = useState(() => loadSettings().cefrLevel)
  // A lookup is 'pending' for its first moments and 'slow' once it is worth a spinner.
  const [loadingKeys, setLoadingKeys] = useState<Record<string, 'pending' | 'slow'>>({})
  const [lookupErrors, setLookupErrors] = useState<Record<string, string>>({})
  // The word whose meaning is shown; only ever set in Review mode.
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  // Wide screens show the Vocabulary card beside the story; narrow ones the bottom bar and its dictionary.
  const sidePanel = useSidePanel()
  // Reading mode (the default): tapping a word only saves it, and no meaning or word list shows.
  // Review mode: tapping also shows the meaning, and the list shows every saved word's meaning.
  const [reviewMode, setReviewMode] = useState(false)
  // On narrow screens, Review words opens the word list in a bottom sheet.
  const [sheetOpen, setSheetOpen] = useState(false)
  const sheetRef = useRef<HTMLDivElement>(null)
  // Where a drag on the sheet's top started, and how far down it has gone.
  const sheetDrag = useRef<{ startY: number; dy: number; onHandle: boolean } | null>(null)
  const pickedFromSheet = useRef<WordEntry | null>(null)
  const [readPercent, setReadPercent] = useState(0)
  const pendingLookups = useRef(new Set<string>())
  const storyRef = useRef(story)
  const bodyRef = useRef<HTMLDivElement>(null)
  const bottomRef = useRef<HTMLDivElement>(null)
  const tokens = useMemo(() => tokenize(story?.body ?? ''), [story?.body])
  // Punctuation touching a word is drawn with it, so a line never starts with a comma or ends with an opening quote.
  const punctuation = useMemo(
    () => tokens.map((token, index) => (token.type === 'word' ? null : splitTouchingPunctuation(token.value, index > 0, index < tokens.length - 1))),
    [tokens],
  )
  const wordIndices = useMemo(() => tokens.flatMap((token, index) => (token.type === 'word' ? [index] : [])), [tokens])
  // A link from Vocabulary to one use of a word (?word=) wins over the saved position (#57).
  const linkedWord = /^\d+$/.test(searchParams.get('word') ?? '') && tokens[Number(searchParams.get('word'))]?.type === 'word'
  const [finished, setFinished] = useState(() => (id ? loadProgress().read.includes(id) : false))
  const finishHeadingRef = useRef<HTMLHeadingElement>(null)
  const justFinished = useRef(false)
  // Where the reader is, kept as a word so a resize or zoom can bring the same text back.
  const anchor = useRef<Anchor | null>(null)
  // Tagged on the first lookup rather than on render, since tagging a long story takes a moment.
  const partsOfSpeech = useRef<{ body: string; tags: Map<number, PartOfSpeech> } | null>(null)
  const activeToken = activeIndex === null ? undefined : tokens[activeIndex]
  const activeKey = activeToken?.type === 'word' ? activeToken.key : undefined
  const explanation = activeKey ? story?.explanations[activeKey] : undefined
  const error = activeKey ? lookupErrors[activeKey] : undefined
  const loading = activeKey ? loadingKeys[activeKey] : undefined

  const unknownEntries = useMemo(() => {
    if (!story) {
      return []
    }
    const seen = new Set<string>()
    const entries: WordEntry[] = []
    tokens.forEach((token, index) => {
      if (token.type === 'word' && story.wordMarks[token.key] === 'unknown' && !seen.has(token.key)) {
        seen.add(token.key)
        entries.push({ key: token.key, sample: token.value, index })
      }
    })
    return entries
  }, [story, tokens])

  // The story's parts of speech, tagged once per text.
  function storyTags(body: string): Map<number, PartOfSpeech> {
    if (partsOfSpeech.current?.body !== body) {
      partsOfSpeech.current = { body, tags: tagPartsOfSpeech(body, tokenize(body)) }
    }
    return partsOfSpeech.current.tags
  }

  // Explanations saved for another Settings level, or before levels, are looked up again for this
  // one, so changing the level reaches words already saved. Marks are left as they are. It waits
  // for an idle moment, since a word saved before parts of speech were kept needs the story tagged.
  useEffect(() => {
    const current = storyRef.current
    if (!current || !explanationsNeedRefresh(current, level)) return
    let cancelled = false
    void whenIdle().then(async () => {
      if (cancelled) return
      const refreshed = await refreshExplanations(current, level, undefined, () => storyTags(current.body))
      if (cancelled || !refreshed || storyRef.current?.id !== current.id) return
      const saved = updateExplanations(current.id, refreshed, level)
      if (saved) {
        storyRef.current = saved
        setStory(saved)
      }
    })
    return () => {
      cancelled = true
    }
  }, [story?.id, level])

  // The Vocabulary card can scroll on its own, so keep the highlighted row in view.
  useEffect(() => {
    if (!sidePanel || activeIndex === null) return
    document.querySelector('.vocab-card .word-row.is-active')?.scrollIntoView({ block: 'nearest' })
  }, [sidePanel, activeIndex])

  // How much of the story has scrolled into view, for the bottom bar on narrow screens.
  useEffect(() => {
    if (sidePanel) return
    function update() {
      const body = bodyRef.current
      if (!body) return
      const rect = body.getBoundingClientRect()
      const seen = window.innerHeight - BOTTOM_BAR_HEIGHT - rect.top
      const fraction = rect.height > 0 ? seen / rect.height : 1
      setReadPercent(Math.round(Math.min(1, Math.max(0, fraction)) * 100))
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [sidePanel, tokens, readingSize, readingFont])

  // Open where the reader stopped, or at the top. A finished story's position was cleared.
  useLayoutEffect(() => {
    if (!id || linkedWord) return
    const saved = loadProgress().positions[id]
    const word = saved && tokens[saved.tokenIndex]?.type === 'word' ? document.getElementById(`word-${saved.tokenIndex}`) : null
    // A word already on the first screen needs no scrolling, which keeps the title in view.
    if (word && word.getBoundingClientRect().bottom + window.scrollY > window.innerHeight) {
      scrollToWord({ index: saved!.tokenIndex, offset: RESTORE_MARGIN })
    } else {
      window.scrollTo(0, 0)
    }
    anchor.current = firstVisibleWord(wordIndices)
    // These stay the same while the story is open, so this runs once, as it opens.
  }, [id, linkedWord, tokens, wordIndices])

  // Save the position once scrolling pauses, and when the page closes. Opening a story saves it too,
  // which puts the story in progress. A visit from a Vocabulary link saves nothing, so it never moves
  // the reader's place, and neither does reading a story already finished.
  useEffect(() => {
    if (!id || linkedWord || finished) return
    const storyId = id
    let timer: number | undefined
    let frame = 0
    function save() {
      window.clearTimeout(timer)
      timer = undefined
      // Finished reading, or the exam, may have finished the story since this effect started.
      if (anchor.current && !loadProgress().read.includes(storyId)) saveReadingPosition(storyId, anchor.current.index)
    }
    function onScroll() {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        anchor.current = firstVisibleWord(wordIndices) ?? anchor.current
        window.clearTimeout(timer)
        timer = window.setTimeout(save, POSITION_SAVE_DELAY)
      })
    }
    save()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('pagehide', save)
    return () => {
      cancelAnimationFrame(frame)
      if (timer !== undefined) save()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('pagehide', save)
    }
  }, [id, linkedWord, finished, wordIndices])

  // A new window width or zoom rewraps the lines; bring the same word back to the same place.
  useEffect(() => {
    let width = window.innerWidth
    function onResize() {
      if (window.innerWidth === width) return
      width = window.innerWidth
      if (anchor.current) scrollToWord(anchor.current)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  // After Finished reading, move focus to the next steps that replaced the button.
  useEffect(() => {
    if (finished && justFinished.current) finishHeadingRef.current?.focus()
  }, [finished])

  useLayoutEffect(() => {
    const target = searchParams.get('word')
    if (target === null || !/^\d+$/.test(target)) return
    const index = Number(target)
    if (tokens[index]?.type !== 'word') return
    const word = document.getElementById(`word-${index}`)
    word?.scrollIntoView({ block: 'center' })
    word?.focus({ preventScroll: true })
  }, [searchParams, tokens])

  // Explanations are kept per word, so a word the story ever writes in lowercase is
  // looked up as an ordinary word everywhere, and one it only capitalizes may be a name.
  const lowercaseKeys = useMemo(() => {
    const keys = new Set<string>()
    tokens.forEach((token) => {
      if (token.type === 'word' && token.value === token.value.toLowerCase()) keys.add(token.key)
    })
    return keys
  }, [tokens])

  useEffect(() => {
    const keys = new Set<string>()
    tokens.forEach((token) => {
      if (token.type === 'word') keys.add(token.key)
    })
    return preloadShards(keys)
  }, [tokens])

  // On narrow screens the dictionary opens at the bottom of the screen; keep the tapped word above it.
  useLayoutEffect(() => {
    if (sidePanel || activeIndex === null) return
    const word = document.getElementById(`word-${activeIndex}`)
    const bottom = bottomRef.current
    if (!word || !bottom) return
    const overlap = word.getBoundingClientRect().bottom + 12 - bottom.getBoundingClientRect().top
    if (overlap > 0) window.scrollBy({ top: overlap, behavior: 'smooth' })
  }, [activeIndex, sidePanel, explanation, loading])

  if (!story) {
    return (
      <Container size="2" px="4">
        <Heading size="7" mb="3">
          Story not found
        </Heading>
        <Text as="p" mb="4" color="gray">
          This story is not saved on this device.
        </Text>
        <Button asChild>
          <Link to="/stories">Back to My Stories</Link>
        </Button>
      </Container>
    )
  }

  // A word's part of speech where the reader tapped it, which picks the noun or the verb of a
  // word such as "project". Explanations are kept per word, so the first tapped use decides.
  function partOfSpeechAt(index: number): PartOfSpeech | undefined {
    return storyTags(storyRef.current?.body ?? '').get(index)
  }

  async function lookupWord(key: string, index: number, currentStory: Story, showSpinnerNow = false) {
    if (currentStory.explanations[key] || pendingLookups.current.has(key)) {
      return
    }

    pendingLookups.current.add(key)
    setLoadingKeys((keys) => ({ ...keys, [key]: showSpinnerNow ? 'slow' : 'pending' }))
    const spinnerTimer = window.setTimeout(() => {
      setLoadingKeys((keys) => (keys[key] === 'pending' ? { ...keys, [key]: 'slow' } : keys))
    }, 150)
    setLookupErrors((errors) => {
      const next = { ...errors }
      delete next[key]
      return next
    })

    const partOfSpeech = partOfSpeechAt(index)
    const result = await lookupDefinition(key, undefined, {
      mayBeName: !lowercaseKeys.has(key),
      partOfSpeech,
      level,
    })

    window.clearTimeout(spinnerTimer)
    pendingLookups.current.delete(key)
    setLoadingKeys((keys) => {
      const next = { ...keys }
      delete next[key]
      return next
    })

    const latest = storyRef.current
    if (!latest || latest.id !== currentStory.id) {
      return
    }

    if (!result.ok) {
      setLookupErrors((errors) => ({ ...errors, [key]: result.message }))
      return
    }

    const saved = updateWordExplanation(latest.id, key, explanationText(result), level, partOfSpeech)
    if (saved) {
      storyRef.current = saved
      setStory(saved)
    }
  }

  function setMark(key: string, mark: WordMark | undefined) {
    const latest = storyRef.current
    if (!latest || latest.wordMarks[key] === mark) return
    const next = updateWordMark(latest.id, key, mark)
    if (!next) return
    storyRef.current = next
    setStory(next)
  }

  function showMeaning(key: string, index: number) {
    const latest = storyRef.current
    if (!latest) return
    setActiveIndex(index)
    void lookupWord(key, index, latest)
  }

  function closeMeaning() {
    if (activeIndex !== null) {
      document.getElementById(`word-${activeIndex}`)?.focus({ preventScroll: true })
    }
    setActiveIndex(null)
  }

  // A tap always saves the word. In Reading mode nothing else shows, and tapping a saved word
  // again clears it, so a stray tap is easy to undo and never counts as knowing the word.
  // In Review mode the tap also shows the meaning; tapping the shown word again closes it.
  function tapWord(key: string, index: number) {
    const latest = storyRef.current
    if (!latest) return
    const saved = latest.wordMarks[key] === 'unknown'

    if (reviewMode) {
      if (!saved) setMark(key, 'unknown')
      if (activeIndex === index) {
        closeMeaning()
      } else {
        showMeaning(key, index)
      }
      return
    }

    if (saved) {
      setMark(key, undefined)
    } else {
      setMark(key, 'unknown')
      // Look the meaning up now, so it is ready in Review mode.
      if (storyRef.current) void lookupWord(key, index, storyRef.current)
    }
  }

  function finishReading() {
    const latest = storyRef.current
    if (!latest) return
    finishStory(latest.id)
    justFinished.current = true
    setFinished(true)
  }

  function changeMode(review: boolean) {
    setReviewMode(review)
    if (!review) setActiveIndex(null)
  }

  // Closing the sheet without picking a word goes back to Reading mode, since no meaning is left
  // on screen for Hide meanings to hide.
  function changeSheetOpen(open: boolean) {
    setSheetOpen(open)
    if (!open && !pickedFromSheet.current) changeMode(false)
  }

  // Kept in Settings, so the next story opens with the same text size and font.
  function changeReadingType(change: { readingSize?: number; readingFont?: ReadingFont }) {
    if (change.readingSize !== undefined) setReadingSize(change.readingSize)
    if (change.readingFont !== undefined) setReadingFont(change.readingFont)
    saveSettings({ ...loadSettings(), ...change })
  }

  function meaningText(key: string): ReactNode {
    const state = loadingKeys[key]
    if (state === 'slow') return <><Spinner size="1" /> Looking up…</>
    // Keeps its place, with no text, while a fast lookup finishes.
    if (state === 'pending') return ' '
    return lookupErrors[key] ?? story?.explanations[key] ?? 'No definition saved.'
  }

  function retryButton(key: string): ReactNode {
    if (!error || loading) return null
    return (
      <button
        type="button"
        className="gloss-action"
        onClick={() => {
          const latest = storyRef.current
          if (latest && activeIndex !== null) void lookupWord(key, activeIndex, latest, true)
        }}
      >
        Retry
      </button>
    )
  }

  // The shown word and its meaning: in the Vocabulary card on wide screens, at the bottom on narrow ones.
  function dictionary(): ReactNode {
    if (activeToken?.type !== 'word') return null
    return (
      <div
        id="word-dictionary"
        className="word-dictionary"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault()
            closeMeaning()
          }
        }}
      >
        <button type="button" className="word-dictionary-close" aria-label="Close meaning" onClick={closeMeaning}>
          <Cross2Icon />
        </button>
        <Heading as="h3" size="3" className="word-dictionary-word">
          {activeToken.value}
        </Heading>
        <Text as="p" size="2" mt="1" className="word-dictionary-body">
          {meaningText(activeToken.key)}
        </Text>
        {retryButton(activeToken.key)}
      </div>
    )
  }

  function goToWord(entry: WordEntry) {
    showMeaning(entry.key, entry.index)
    requestAnimationFrame(() => {
      const word = document.getElementById(`word-${entry.index}`)
      word?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      word?.focus({ preventScroll: true })
    })
  }

  // Shown only in Review mode. Tapping a word in the list finds it in the story and shows its meaning.
  function wordList(inSheet = false) {
    return (
      <Flex direction="column" gap="1" className="word-list">
        {unknownEntries.map((entry) => (
          <Flex
            key={entry.key}
            gap="3"
            align="start"
            justify="between"
            className={activeToken?.type === 'word' && activeToken.key === entry.key ? 'word-row is-active' : 'word-row'}
          >
            <button
              type="button"
              className="glossary-item"
              aria-label={`Go to ${entry.sample} in the story`}
              onClick={() => {
                if (inSheet) {
                  // The sheet's close handler moves to the word once the sheet is gone.
                  pickedFromSheet.current = entry
                  setSheetOpen(false)
                } else {
                  goToWord(entry)
                }
              }}
            >
              <span className="text-body">{entry.sample}</span>
              <span className="glossary-definition text-subheadline text-secondary">
                {loadingKeys[entry.key] === 'pending' ? (
                  ' '
                ) : loadingKeys[entry.key] === 'slow' ? (
                  <><Spinner size="1" /> Looking up…</>
                ) : (
                  lookupErrors[entry.key] ?? story?.explanations[entry.key] ?? 'Tap to look up a definition.'
                )}
              </span>
            </button>
            <Tooltip content="Learned">
              <IconButton
                size="1"
                variant="ghost"
                color="gray"
                aria-label={`Learned ${entry.sample}: remove it`}
                onClick={() => setMark(entry.key, 'known')}
              >
                <Cross2Icon />
              </IconButton>
            </Tooltip>
          </Flex>
        ))}
      </Flex>
    )
  }

  function modeSwitch(): ReactNode {
    return (
      <label className="text-footnote text-secondary">
        <Flex align="center" gap="2">
          {reviewMode ? 'Review mode' : 'Reading mode'}
          <Switch size="1" color="gray" highContrast checked={reviewMode} onCheckedChange={changeMode} aria-label="Show meanings" />
        </Flex>
      </label>
    )
  }

  const wordCount = `${unknownEntries.length} ${unknownEntries.length === 1 ? 'word' : 'words'}`
  const status =
    unknownEntries.length === 0
      ? 'Tap a word in the story to save it.'
      : reviewMode
        ? `${wordCount} saved`
        : `${wordCount} saved · meanings hidden`

  return (
    <Container size="4" maxWidth="1024px" px="4" className={sidePanel ? 'story-page' : 'story-page story-page-with-bar'}>
      <div className="story-layout">
        <div className="story-main">
          <article className="story-panel story-article">
            <Button asChild variant="ghost" size="1" color="gray" mb="4">
              {linkedWord ? (
                <Link to="/vocabulary">
                  <ArrowLeftIcon />
                  Back to Vocabulary
                </Link>
              ) : (
                <Link to="/stories">
                  <ArrowLeftIcon />
                  My Stories
                </Link>
              )}
            </Button>
            <Flex align="center" gap="2" wrap="wrap" mb="4">
              <StoryChips story={story} />
              {isDebugFixture(story.id) && <Badge size="2" color="amber" radius="full">Debug fixture</Badge>}
              {finished && <Badge size="2" color="green" radius="full">Finished</Badge>}
            </Flex>
            <Heading size={{ initial: '7', sm: '8' }} className="story-title">
              {story.title}
            </Heading>
            <Flex align="center" gap="2" className="reading-toolbar" role="group" aria-label="Reading text">
              <Text size="1" color="gray" mr="1" aria-hidden="true">
                Text size
              </Text>
              <Button
                type="button"
                variant="outline"
                color="gray"
                size="1"
                aria-label="Smaller text"
                disabled={readingSize <= MIN_READING_SIZE}
                onClick={() => changeReadingType({ readingSize: readingSize - 1 })}
              >
                A−
              </Button>
              <Button
                type="button"
                variant="outline"
                color="gray"
                size="1"
                aria-label="Larger text"
                disabled={readingSize >= MAX_READING_SIZE}
                onClick={() => changeReadingType({ readingSize: readingSize + 1 })}
              >
                A+
              </Button>
              <Select.Root
                size="1"
                value={readingFont}
                onValueChange={(value) => {
                  if (isReadingFont(value)) changeReadingType({ readingFont: value })
                }}
              >
                <Select.Trigger variant="surface" color="gray" aria-label="Reading font" />
                <Select.Content position="popper">
                  {READING_FONTS.map((font) => (
                    <Select.Item key={font} value={font} style={{ fontFamily: READING_FONT_STACKS[font] }}>
                      {READING_FONT_LABELS[font]}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select.Root>
            </Flex>
            <p id="story-word-hint" className="visually-hidden">
              Each word is a button. Choose a word to save it for review.
            </p>
            <div
              className="story-body"
              ref={bodyRef}
              style={{ fontSize: `${readingSize}px`, fontFamily: READING_FONT_STACKS[readingFont] }}
            >
              {tokens.map((token, index) => {
                if (token.type !== 'word') {
                  const parts = splitSectionBreaks(punctuation[index]!.middle, index === 0, index === tokens.length - 1)
                  return (
                    <span key={`other-${index}`}>
                      {parts.map((part, partIndex) => (
                        <Fragment key={partIndex}>
                          {partIndex > 0 && <span role="separator" className="story-section-break" />}
                          {part}
                        </Fragment>
                      ))}
                    </span>
                  )
                }

                const saved = story.wordMarks[token.key] === 'unknown'
                const isActive = activeIndex === index
                const className = ['story-word', saved ? 'unknown' : '', isActive ? 'active' : '']
                  .filter(Boolean)
                  .join(' ')

                return (
                  <span key={`word-${index}`} className="story-word-group">
                    {punctuation[index - 1]?.after}
                    <button
                      type="button"
                      id={`word-${index}`}
                      className={className}
                      onClick={() => tapWord(token.key, index)}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && isActive) {
                          event.preventDefault()
                          closeMeaning()
                        }
                      }}
                      aria-pressed={saved}
                      aria-describedby={index === 0 ? 'story-word-hint' : undefined}
                      aria-expanded={reviewMode ? isActive : undefined}
                      aria-controls={isActive ? 'word-dictionary' : undefined}
                    >
                      {token.value}
                    </button>
                    {punctuation[index + 1]?.before}
                  </span>
                )
              })}
            </div>
            <section className="story-finish" aria-label="After reading">
              {finished ? (
                <>
                  <Heading as="h2" size="4" ref={finishHeadingRef} tabIndex={-1} className="story-finish-heading">
                    You finished this story
                  </Heading>
                  <Text as="p" size="2" color="gray" mt="1" mb="3">
                    {unknownEntries.length > 0
                      ? `What next? Review the ${wordCount} you saved, or start a new story.`
                      : 'What next? Start a new story when you are ready.'}
                  </Text>
                  <Flex gap="2" wrap="wrap">
                    <Button asChild>
                      <Link to="/new">Start a new story</Link>
                    </Button>
                    {unknownEntries.length > 0 && (
                      <Button asChild variant="outline" color="gray" highContrast>
                        <Link to="/vocabulary">Review in Vocabulary</Link>
                      </Button>
                    )}
                  </Flex>
                </>
              ) : (
                <Button type="button" variant="outline" color="gray" highContrast onClick={finishReading}>
                  <CheckIcon aria-hidden="true" />
                  Finished reading
                </Button>
              )}
            </section>
            <NextStoryBar story={story} />
          </article>
          {/* The chips above the title show the main choices, so the full record is a debugging aid.
              A fixture's topic only labels it as debug content; it was not generated. */}
          {showVocabularyReport && <VocabularyReport body={story.body} level={story.level} />}
        </div>

        {sidePanel && (
          <aside className="story-side" aria-label="Vocabulary">
            <section className="story-panel vocab-card">
              <Flex align="center" justify="between" gap="2">
                <h2 className="text-headline">Vocabulary</h2>
                {modeSwitch()}
              </Flex>
              <p className="vocab-status text-footnote text-secondary">{status}</p>
              {/* The shown word's row is highlighted in the list; this announces its meaning to screen readers. */}
              <VisuallyHidden aria-live="polite">
                {reviewMode && activeToken?.type === 'word' && (
                  <>
                    {activeToken.value}: {meaningText(activeToken.key)}
                  </>
                )}
              </VisuallyHidden>
              {reviewMode && unknownEntries.length > 0 && wordList()}
              <div className="vocab-exam">
                <ExamButton storyId={story.id} label="Take an exam" showLastScore />
              </div>
            </section>
          </aside>
        )}
      </div>

      {!sidePanel && (
        <div className="story-bottom" ref={bottomRef}>
          <div aria-live="polite">{reviewMode && dictionary()}</div>
          <div className="story-bottom-bar">
            <div className="story-bottom-progress">
              <Text size="2" color="gray">
                <Text weight="bold" highContrast>{readPercent}%</Text> read
                {unknownEntries.length > 0 && ` · ${wordCount}`}
              </Text>
              <Progress value={readPercent} size="1" color="gray" aria-label="Reading progress" />
            </div>
            <Flex gap="2" flexShrink="0">
              {/* As in the mockup, this button is the mode switch on narrow screens. */}
              {reviewMode ? (
                <Button size="2" variant="outline" color="gray" highContrast onClick={() => changeMode(false)}>
                  Hide meanings
                </Button>
              ) : unknownEntries.length > 0 && (
                <Button
                  size="2"
                  variant="outline"
                  color="gray"
                  highContrast
                  onClick={() => {
                    changeMode(true)
                    setSheetOpen(true)
                  }}
                >
                  Review words
                </Button>
              )}
              <ExamButton storyId={story.id} />
            </Flex>
          </div>
        </div>
      )}

      <Dialog.Root open={sheetOpen} onOpenChange={changeSheetOpen}>
        <Dialog.Content
          ref={sheetRef}
          className="word-sheet"
          onOpenAutoFocus={(event) => {
            // Focus the sheet, not its first button, so the handle doesn't open with a focus ring.
            event.preventDefault()
            sheetRef.current?.focus()
          }}
          onCloseAutoFocus={(event) => {
            // Picking a word closes the sheet and moves focus to that word instead of the button.
            const entry = pickedFromSheet.current
            if (!entry) return
            event.preventDefault()
            pickedFromSheet.current = null
            goToWord(entry)
          }}
        >
          {/* Like an iOS sheet: tap the handle, or drag the top of the sheet down, to close it. */}
          <div
            className="word-sheet-top"
            onPointerDown={(event) => {
              const onHandle = (event.target as Element).classList.contains('word-sheet-handle')
              sheetDrag.current = { startY: event.clientY, dy: 0, onHandle }
              // Capturing sends the click to this wrapper, so a tap on the handle closes in pointerup.
              event.currentTarget.setPointerCapture(event.pointerId)
            }}
            onPointerMove={(event) => {
              const drag = sheetDrag.current
              const sheet = sheetRef.current
              if (!drag || !sheet) return
              drag.dy = Math.max(0, event.clientY - drag.startY)
              if (drag.dy < 4) return
              sheet.style.transition = 'none'
              sheet.style.transform = `translateY(${drag.dy}px)`
            }}
            onPointerUp={() => {
              const drag = sheetDrag.current
              const sheet = sheetRef.current
              sheetDrag.current = null
              if (!drag || !sheet) return
              sheet.style.transition = ''
              sheet.style.transform = ''
              if (drag.dy > 80 || (drag.onHandle && drag.dy < 4)) changeSheetOpen(false)
            }}
            onPointerCancel={() => {
              sheetDrag.current = null
              if (sheetRef.current) sheetRef.current.style.transform = ''
            }}
          >
            <Dialog.Close>
              <button type="button" className="word-sheet-handle" aria-label="Close" />
            </Dialog.Close>
            <Dialog.Title size="4" mb="1">
              Saved words
            </Dialog.Title>
          </div>
          <Dialog.Description size="2" color="gray" mb="3">
            {unknownEntries.length > 0 ? 'Tap a word to find it in the story.' : 'No words left to review.'}
          </Dialog.Description>
          {wordList(true)}
        </Dialog.Content>
      </Dialog.Root>
    </Container>
  )
}

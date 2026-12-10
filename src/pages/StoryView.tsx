import { ArrowLeftIcon, Cross2Icon, EyeNoneIcon, EyeOpenIcon } from '@radix-ui/react-icons'
import {
  Badge,
  Button,
  Card,
  Container,
  Dialog,
  Flex,
  Heading,
  IconButton,
  Progress,
  Select,
  Spinner,
  Text,
  Tooltip,
} from '@radix-ui/themes'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { StoryChips } from '../components/StoryChips'
import { StoryFinish } from '../components/StoryFinish'
import { StoryGenerationDetails } from '../components/StoryGenerationDetails'
import { VocabularyReport } from '../components/VocabularyReport'
import { isDebugFixture } from '../lib/debug-fixtures'
import { lookupDefinition, preloadShards } from '../lib/dictionary'
import { loadProgress } from '../lib/progress'
import {
  READING_FONTS,
  READING_FONT_LABELS,
  READING_FONT_STACKS,
  MAX_READING_SIZE,
  MIN_READING_SIZE,
  isReadingFont,
} from '../lib/reading-type'
import type { ReadingFont } from '../lib/reading-type'
import { getStory, loadSettings, saveSettings, updateWordExplanation, updateWordMark } from '../lib/storage'
import { splitSectionBreaks, tokenize } from '../lib/tokenize'
import type { Story } from '../types'

// Wide enough for the story and the side panel; the panel moves below the story otherwise.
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

export function StoryView() {
  const { id } = useParams()
  // A new key starts the page fresh, so lookups and the open note never carry over between stories.
  return <StoryReader key={id} id={id} />
}

function StoryReader({ id }: { id: string | undefined }) {
  const [searchParams] = useSearchParams()
  const [story, setStory] = useState<Story | undefined>(() => (id ? getStory(id) : undefined))
  const [showVocabularyReport] = useState(() => loadSettings().showVocabularyReport)
  const [showGenerationDetails] = useState(() => loadSettings().showGenerationDetails)
  const [readingSize, setReadingSize] = useState(() => loadSettings().readingSize)
  const [readingFont, setReadingFont] = useState<ReadingFont>(() => loadSettings().readingFont)
  // A lookup is 'pending' for its first moments and 'slow' once it is worth a spinner.
  const [loadingKeys, setLoadingKeys] = useState<Record<string, 'pending' | 'slow'>>({})
  const [lookupErrors, setLookupErrors] = useState<Record<string, string>>({})
  const [activeIndex, setActiveIndex] = useState<number | null>(null)
  const [tallNoteIndex, setTallNoteIndex] = useState<number | null>(null)
  // On wide screens the clicked word's meaning shows in the side Dictionary card
  // instead of a note under the word.
  const sidePanel = useSidePanel()
  // Reading mode keeps the meanings in the word list hidden; Review mode shows them.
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
  const noteRef = useRef<HTMLSpanElement>(null)
  const noteSpaceRef = useRef<HTMLSpanElement>(null)
  const tokens = useMemo(() => tokenize(story?.body ?? ''), [story?.body])
  const activeToken = activeIndex === null ? undefined : tokens[activeIndex]
  const activeKey = activeToken?.type === 'word' ? activeToken.key : undefined
  const explanation = activeKey ? story?.explanations[activeKey] : undefined
  const error = activeKey ? lookupErrors[activeKey] : undefined
  const loading = activeKey ? loadingKeys[activeKey] : undefined
  // The note stays closed while a lookup is pending, so a fast lookup opens it once,
  // with the definition already in place.
  const noteOpen = loading !== 'pending'
  const inlineNoteOpen = noteOpen && !sidePanel
  // Once a note has shown the spinner, it keeps a two-line minimum so a short
  // definition replacing the spinner does not move the text again.
  if (loading === 'slow' && tallNoteIndex !== activeIndex) {
    setTallNoteIndex(activeIndex)
  }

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
  }, [sidePanel, tokens])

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

  useLayoutEffect(() => {
    if (activeIndex === null || !inlineNoteOpen) return
    const body = bodyRef.current
    const note = noteRef.current
    const space = noteSpaceRef.current
    const word = document.getElementById(`word-${activeIndex}`)
    if (!body || !note || !space || !word) return

    function positionNote() {
      if (!body || !note || !space || !word) return
      const wordRect = word.getBoundingClientRect()
      const bodyRect = body.getBoundingClientRect()
      // A zero-width spacer extends the line below its baseline. The note is
      // positioned separately so it cannot change which words fit on that line.
      space.style.height = `${wordRect.height + note.getBoundingClientRect().height + 4}px`
      note.style.top = `${wordRect.bottom - bodyRect.top + 2}px`
      note.style.visibility = 'visible'
    }

    positionNote()
    let frame = 0
    const observer = new ResizeObserver(() => {
      // Updating the spacer also resizes the body. Defer those writes to avoid
      // changing an observed element during the observer's delivery cycle.
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(positionNote)
    })
    observer.observe(body)
    observer.observe(note)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [activeIndex, inlineNoteOpen])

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

  async function lookupWord(key: string, currentStory: Story, showSpinnerNow = false) {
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

    const result = await lookupDefinition(key, undefined, { mayBeName: !lowercaseKeys.has(key) })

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

    const saved = updateWordExplanation(latest.id, key, result.text)
    if (saved) {
      storyRef.current = saved
      setStory(saved)
    }
  }

  function openWord(key: string, index: number) {
    // Looking a word up only shows its meaning; the reader decides whether to track it.
    const latest = storyRef.current
    if (!latest) {
      return
    }
    setActiveIndex(index)
    void lookupWord(key, latest)
  }

  // Kept in Settings, so the next story opens with the same text size and font.
  function changeReadingType(change: { readingSize?: number; readingFont?: ReadingFont }) {
    if (change.readingSize !== undefined) setReadingSize(change.readingSize)
    if (change.readingFont !== undefined) setReadingFont(change.readingFont)
    saveSettings({ ...loadSettings(), ...change })
  }

  function closeNote() {
    if (activeIndex !== null) {
      document.getElementById(`word-${activeIndex}`)?.focus({ preventScroll: true })
    }
    setActiveIndex(null)
  }

  // The meaning stays open after either mark, so the reader sees the change and can undo it.
  function markWord(key: string, mark: 'known' | 'unknown') {
    const latest = storyRef.current
    if (!latest || latest.wordMarks[key] === mark) return
    if (mark === 'known' && latest.wordMarks[key] !== 'unknown') return
    const next = updateWordMark(latest.id, key, mark)
    if (!next) return
    storyRef.current = next
    setStory(next)
  }

  function glossBody(): ReactNode {
    if (loading === 'slow') return <><Spinner size="1" /> Looking up…</>
    // A side card keeps its place, with no text, while a fast lookup finishes.
    if (loading === 'pending') return '\u00a0'
    return error ?? explanation ?? 'No definition saved.'
  }

  function glossActions(key: string): ReactNode {
    return (
      <>
        {loading ? (
          // Holds Retry's place so the row wraps the same way if the lookup fails.
          <span className="gloss-action gloss-action-placeholder" aria-hidden="true">
            Retry
          </span>
        ) : error && (
          <button
            type="button"
            className="gloss-action"
            onClick={() => {
              const latest = storyRef.current
              if (latest) {
                void lookupWord(key, latest, true)
              }
            }}
          >
            Retry
          </button>
        )}
        {story?.wordMarks[key] === 'unknown' ? (
          <button type="button" className="gloss-action" onClick={() => markWord(key, 'known')}>
            Unsave
          </button>
        ) : (
          <button type="button" className="gloss-action" onClick={() => markWord(key, 'unknown')}>
            Save
          </button>
        )}
      </>
    )
  }

  function goToWord(entry: WordEntry) {
    openWord(entry.key, entry.index)
    requestAnimationFrame(() => {
      const word = document.getElementById(`word-${entry.index}`)
      word?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      word?.focus({ preventScroll: true })
    })
  }

  // Both modes lay the list out the same way, so switching modes moves nothing.
  // Tapping a word still looks it up.
  function wordList(showMeanings: boolean, inSheet = false) {
    return (
      <Flex direction="column" gap="3">
        {unknownEntries.map((entry) => (
          <Flex key={entry.key} gap="3" align="start" justify="between">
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
              <Text weight="medium" size="2">
                {entry.sample}
              </Text>
              {/* Reading mode keeps the meaning in place but covers each line with a grey bar. */}
              <span
                className={showMeanings ? 'glossary-definition' : 'glossary-definition is-hidden'}
                aria-hidden={showMeanings ? undefined : true}
              >
                <span>
                  {loadingKeys[entry.key] === 'pending' ? (
                    '\u00a0'
                  ) : loadingKeys[entry.key] === 'slow' ? (
                    <><Spinner size="1" /> Looking up…</>
                  ) : (
                    lookupErrors[entry.key] ?? story?.explanations[entry.key] ??
                    'Tap to look up a definition.'
                  )}
                </span>
              </span>
            </button>
            {/* Hidden, not removed, in Reading mode so the rows keep their width. */}
            <span className={showMeanings ? undefined : 'glossary-unsave-hidden'}>
              <Tooltip content="Unsave">
                <IconButton
                  size="1"
                  variant="ghost"
                  color="gray"
                  aria-label={`Unsave ${entry.sample}`}
                  onClick={() => markWord(entry.key, 'known')}
                >
                  <Cross2Icon />
                </IconButton>
              </Tooltip>
            </span>
          </Flex>
        ))}
      </Flex>
    )
  }

  const wordCount = `${unknownEntries.length} ${unknownEntries.length === 1 ? 'word' : 'words'}`

  return (
    <Container size="4" maxWidth="1024px" px="4" className={sidePanel ? undefined : 'story-page-with-bar'}>
      <Flex direction="column" gap="4">
        <div>
          <Button asChild variant="ghost" size="2" mb="3">
            <Link to="/stories">
              <ArrowLeftIcon />
              My Stories
            </Link>
          </Button>
          <Heading size="7" mb="2">{story.title}</Heading>
          <Flex align="center" gap="2" wrap="wrap" mb="2">
            <StoryChips story={story} />
            {isDebugFixture(story.id) && <Badge size="2" color="amber" radius="full">Debug fixture</Badge>}
            {loadProgress().read.includes(story.id) && <Badge size="2" color="green" radius="full">Read</Badge>}
          </Flex>
          <Text as="p" size="2" color="gray">
            Tap a word to see its meaning. Choose Save to highlight it and keep it in
            Vocabulary until you unsave it.
          </Text>
          <Flex align="center" gap="2" mt="3" className="reading-toolbar" role="group" aria-label="Reading text">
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
              <Select.Trigger variant="surface" aria-label="Reading font" />
              <Select.Content position="popper">
                {READING_FONTS.map((font) => (
                  <Select.Item key={font} value={font} style={{ fontFamily: READING_FONT_STACKS[font] }}>
                    {READING_FONT_LABELS[font]}
                  </Select.Item>
                ))}
              </Select.Content>
            </Select.Root>
          </Flex>
        </div>

        <div className="story-layout">
          <div className="story-main">
            <div
              className="story-body"
              ref={bodyRef}
              style={{ fontSize: `${readingSize}px`, fontFamily: READING_FONT_STACKS[readingFont] }}
            >
              {tokens.map((token, index) => {
                if (token.type !== 'word') {
                  const parts = splitSectionBreaks(token.value, index === 0, index === tokens.length - 1)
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

                const mark = story.wordMarks[token.key]
                const isActive = activeIndex === index
                const className = [
                  'story-word',
                  mark === 'unknown' ? 'unknown' : '',
                  isActive ? 'active' : '',
                ].filter(Boolean).join(' ')
                const showGloss = isActive && inlineNoteOpen
                const showSideCard = isActive && sidePanel

                return (
                  <span key={`word-${index}`}>
                    <button
                      type="button"
                      id={`word-${index}`}
                      className={className}
                      onClick={() => {
                        if (isActive) {
                          closeNote()
                        } else {
                          openWord(token.key, index)
                        }
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && isActive) {
                          event.preventDefault()
                          closeNote()
                        }
                      }}
                      aria-label={`Look up ${token.value}`}
                      aria-expanded={showGloss || showSideCard}
                      aria-controls={
                        showGloss ? `gloss-${index}` : showSideCard ? 'side-dictionary' : undefined
                      }
                    >
                      {token.value}
                    </button>
                    {showGloss && (
                      <span className="story-note-space" ref={noteSpaceRef} aria-hidden="true" />
                    )}
                    {showGloss && (
                      <span
                        className={tallNoteIndex === index ? 'inline-gloss inline-gloss-tall' : 'inline-gloss'}
                        ref={noteRef}
                        id={`gloss-${activeIndex}`}
                        role="note"
                        aria-label={`Definition of ${token.value}`}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape') {
                            event.preventDefault()
                            closeNote()
                          }
                        }}
                      >
                        <span className="inline-gloss-word">{token.value}: </span>
                        <span className="inline-gloss-body" aria-live="polite">
                          {glossBody()}
                        </span>
                        <span className="inline-gloss-actions">
                          {glossActions(token.key)}
                          <button type="button" className="gloss-action" onClick={closeNote}>
                            Close
                          </button>
                        </span>
                      </span>
                    )}
                  </span>
                )
              })}
            </div>
            <div className="story-after">
              <StoryFinish storyId={story.id} />
              {/* The chips under the title show the main choices, so the full record is a debugging aid.
                  A fixture's topic only labels it as debug content; it was not generated. */}
              {showGenerationDetails && !isDebugFixture(story.id) && <StoryGenerationDetails story={story} />}
              {showVocabularyReport && <VocabularyReport body={story.body} level={story.level} />}
            </div>
          </div>

          {/* Narrow screens show meanings in notes under the words and the word list in the bottom bar's sheet. */}
          {sidePanel && (
            <aside className="story-side" aria-label="Dictionary and words in this story">
              <Card
                id="side-dictionary"
                className="side-dictionary"
                onKeyDown={(event) => {
                  if (event.key === 'Escape' && activeToken) {
                    event.preventDefault()
                    closeNote()
                  }
                }}
              >
                <Text as="p" size="1" weight="bold" className="side-eyebrow">
                  Dictionary
                </Text>
                {/* Always mounted, so screen readers announce each new word and its meaning. */}
                <div aria-live="polite">
                  {activeToken?.type === 'word' ? (
                    <>
                      <button
                        type="button"
                        className="side-dictionary-close"
                        aria-label="Close definition"
                        onClick={closeNote}
                      >
                        <Cross2Icon />
                      </button>
                      <Heading as="h2" size="4" mt="1" className="side-dictionary-word">
                        {activeToken.value}
                      </Heading>
                      <Text as="p" size="2" mt="1" className="side-dictionary-body">
                        {glossBody()}
                      </Text>
                      <Flex gap="3" wrap="wrap" mt="2">
                        {glossActions(activeToken.key)}
                      </Flex>
                    </>
                  ) : (
                    <Text as="p" size="2" color="gray" mt="1">
                      Tap a word in the story to see its meaning here.
                    </Text>
                  )}
                </div>
              </Card>
              <Card className="glossary">
                <Flex align="center" justify="between" gap="2" mb="1">
                  <Heading as="h2" size="4">
                    Saved words
                  </Heading>
                  {/* Not pressed is Reading mode, which hides the meanings; pressed is Review mode. */}
                  {unknownEntries.length > 0 && (
                    <Tooltip content={reviewMode ? 'Hide meanings' : 'Show meanings'}>
                      <IconButton
                        variant="soft"
                        color={reviewMode ? undefined : 'gray'}
                        aria-label="Show meanings"
                        aria-pressed={reviewMode}
                        onClick={() => setReviewMode((on) => !on)}
                      >
                        {reviewMode ? <EyeOpenIcon /> : <EyeNoneIcon />}
                      </IconButton>
                    </Tooltip>
                  )}
                </Flex>
                <Text as="p" size="2" color="gray" mb={unknownEntries.length > 0 ? '3' : undefined}>
                  {unknownEntries.length === 0 ? (
                    'Nothing saved yet. Tap a word in the story and choose Save to keep it here.'
                  ) : (
                    // Both lines share one grid cell, so the taller one sets the height in both modes.
                    <span className="glossary-mode-text">
                      <span className={reviewMode ? 'is-off' : undefined} aria-hidden={reviewMode || undefined}>
                        {wordCount} from this story. Meanings stay hidden so you can focus on reading.
                      </span>
                      <span className={reviewMode ? undefined : 'is-off'} aria-hidden={!reviewMode || undefined}>
                        {wordCount} from this story. Choose × when you know a word.
                      </span>
                    </span>
                  )}
                </Text>
                {unknownEntries.length > 0 && wordList(reviewMode)}
              </Card>
            </aside>
          )}
        </div>
      </Flex>

      {!sidePanel && (
        <div className="story-bottom-bar">
          <div className="story-bottom-progress">
            <Text size="2" color="gray">
              <Text weight="bold" highContrast>{readPercent}%</Text> read
              {unknownEntries.length > 0 && ` · ${wordCount}`}
            </Text>
            <Progress value={readPercent} size="1" aria-label="Reading progress" />
          </div>
          {unknownEntries.length > 0 && (
            <Button size="3" onClick={() => setSheetOpen(true)}>
              Review words
            </Button>
          )}
        </div>
      )}

      <Dialog.Root open={sheetOpen} onOpenChange={setSheetOpen}>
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
              if (drag.dy > 80 || (drag.onHandle && drag.dy < 4)) setSheetOpen(false)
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
            {unknownEntries.length > 0
              ? 'Tap a word to find it in the story.'
              : 'No words left to review.'}
          </Dialog.Description>
          {wordList(true, true)}
        </Dialog.Content>
      </Dialog.Root>
    </Container>
  )
}

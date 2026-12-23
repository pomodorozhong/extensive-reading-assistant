import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { createGeneratedStory, generateStory } from '../lib/generate'
import type { GenerationChoices } from '../lib/generation-options'
import { loadSettings, trySaveNewStory } from '../lib/storage'
import type { Story } from '../types'

export type StoryGeneration = ReturnType<typeof useStoryGeneration>

/**
 * Generates a story from `choices`, saves it, and opens it. Asks for a key first when there is none,
 * and keeps a story that could not be saved, so its text is not lost.
 */
export function useStoryGeneration({ choices, previousStory, onSaved }: {
  choices: GenerationChoices
  /** The story just read, when the next one must differ from it. */
  previousStory?: Story
  onSaved?: () => void
}) {
  const navigate = useNavigate()
  const hasKey = Boolean(loadSettings().apiKey.trim())
  const [error, setError] = useState<string | null>(null)
  const [generating, setGenerating] = useState(false)
  const [unsavedStory, setUnsavedStory] = useState<Story | null>(null)
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null)
  const [keyDialogOpen, setKeyDialogOpen] = useState(false)
  const generateButton = useRef<HTMLButtonElement>(null)
  const request = useRef<AbortController | null>(null)
  const [isOnline, setIsOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine,
  )

  useEffect(() => {
    const updateConnection = () => setIsOnline(navigator.onLine)
    window.addEventListener('online', updateConnection)
    window.addEventListener('offline', updateConnection)
    return () => {
      window.removeEventListener('online', updateConnection)
      window.removeEventListener('offline', updateConnection)
    }
  }, [])

  // Leaving the page cancels an in-flight request so it cannot save or navigate later.
  useEffect(() => () => request.current?.abort(), [])

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!hasKey) {
      setKeyDialogOpen(true)
      return
    }
    void start()
  }

  async function start() {
    // The ref blocks a second submit before the generating state re-renders.
    if (!navigator.onLine || request.current) {
      return
    }

    const controller = new AbortController()
    request.current = controller
    setError(null)
    setUnsavedStory(null)
    setCopyFeedback(null)
    setGenerating(true)
    const submitted = { ...choices }
    const result = await generateStory({
      ...submitted,
      previousStory,
      // Read settings now: a key saved in the dialog is not in this render's copy.
      settings: loadSettings(),
      signal: controller.signal,
    })
    if (controller.signal.aborted) {
      return
    }
    request.current = null
    setGenerating(false)

    if (!result.ok) {
      setError(result.message)
      return
    }

    await saveAndOpen(createGeneratedStory(result, submitted))
  }

  function cancel() {
    request.current?.abort()
    request.current = null
    setGenerating(false)
    // The Cancel button disappears, so keep focus nearby.
    generateButton.current?.focus({ preventScroll: true })
  }

  async function saveAndOpen(story: Story) {
    if (!(await trySaveNewStory(story))) {
      setUnsavedStory(story)
      setError(null)
      return
    }
    onSaved?.()
    navigate(`/stories/${story.id}`)
  }

  async function copyUnsavedStory(story: Story) {
    try {
      await navigator.clipboard.writeText(`${story.title}\n\n${story.body}`)
      setCopyFeedback('Story text copied.')
    } catch {
      setCopyFeedback('Copying is blocked in this browser. Select the text below and copy it instead.')
    }
  }

  return {
    error,
    generating,
    unsavedStory,
    copyFeedback,
    keyDialogOpen,
    setKeyDialogOpen,
    generateButton,
    isOnline,
    // Without a key, generating opens the key dialog, so only being offline blocks it.
    blocked: hasKey && !isOnline,
    submit,
    start,
    cancel,
    saveAndOpen,
    copyUnsavedStory,
  }
}

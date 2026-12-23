import { Button, Heading, Text } from '@radix-ui/themes'
import { useEffect, useRef } from 'react'
import { isDebugFixture } from '../lib/debug-fixtures'
import { choicesFromStory } from '../lib/generation-options'
import { loadSettings } from '../lib/storage'
import type { Story } from '../types'
import { GeminiKeyDialog } from './GeminiKeyDialog'
import { StoryChoiceChips } from './StoryChoiceChips'
import { StoryGenerationNotices } from './StoryGenerationNotices'
import { StoryTopicBar } from './StoryTopicBar'
import { useStoryChoices } from './useStoryChoices'
import { useStoryGeneration } from './useStoryGeneration'

// The bar ends the page, so its menus open upward, clear of the sticky header and the phones' bottom bar.
const MENU_POSITION = { side: 'top', collisionPadding: { top: 64, bottom: 80, left: 10, right: 10 } } as const

/** The start choices: the story's own. A debug fixture's topic only labels it, so it is left out. */
function startChoices(story: Story) {
  const choices = choicesFromStory(story, loadSettings())
  return isDebugFixture(story.id) ? { ...choices, topic: '' } : choices
}

/**
 * New Story's bar as the green bottom edge of the story card, filled in with the choices of the story
 * just read, so one click makes another like it. Its edits stay here; New Story keeps its own draft.
 */
export function NextStoryBar({ story }: { story: Story }) {
  const next = useStoryChoices(() => startChoices(story))
  const { choices, updateChoices } = next
  // A new topic makes a new story by itself; only the same one needs the last story to differ from.
  const sameTopic = choices.topic.trim() === startChoices(story).topic.trim()
  const generation = useStoryGeneration({ choices, previousStory: sameTopic ? story : undefined })
  const { generating } = generation
  const progress = useRef<HTMLDivElement>(null)

  // The progress line adds height at the end of the page, where it could open off screen.
  useEffect(() => {
    if (generating) progress.current?.scrollIntoView({ block: 'nearest' })
  }, [generating])

  return (
    <section className="next-story" aria-labelledby="next-story-title" data-generating={generating || undefined}>
      <div className="next-story-ink" aria-hidden="true" />
      <form onSubmit={generation.submit} className="next-story-form">
        {/* Phones show only an arrow on the button, so the heading says what the bar is for. */}
        <Heading as="h2" id="next-story-title" size="4" weight="medium" className="next-story-title">
          Next story
        </Heading>
        <StoryGenerationNotices generation={generation} />
        <StoryTopicBar
          topic={choices.topic}
          onTopicChange={(topic) => updateChoices({ topic })}
          placeholder="Type a topic, or leave it empty"
          label="Generate New Story"
          generation={generation}
          clearable
        />
        <StoryChoiceChips story={next} generating={generating} menuPosition={MENU_POSITION} optionsAlign="end" />
        <div ref={progress} className="next-story-progress">
          <div role="status">
            {generating && <Text as="p" size="2">Writing your story… This can take up to a minute.</Text>}
          </div>
          {generating && (
            <Button type="button" variant="ghost" size="2" onClick={generation.cancel}>
              Cancel
            </Button>
          )}
        </div>
      </form>

      {/* Outside the form: the dialog's own form would otherwise submit this one through the React tree. */}
      <GeminiKeyDialog
        open={generation.keyDialogOpen}
        onOpenChange={generation.setKeyDialogOpen}
        onSaved={() => void generation.start()}
        isOnline={generation.isOnline}
        returnFocusTo={generation.generateButton}
        fromStoryId={story.id}
      />
    </section>
  )
}

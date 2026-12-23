import { QuestionMarkCircledIcon, ShuffleIcon } from '@radix-ui/react-icons'
import { Button, Card, Flex, Heading, Text } from '@radix-ui/themes'
import { useState } from 'react'
import { GeminiKeyDialog } from '../components/GeminiKeyDialog'
import { ContinueReading } from '../components/ReadingStatus'
import { StoryChoiceChips } from '../components/StoryChoiceChips'
import { StoryGenerationNotices } from '../components/StoryGenerationNotices'
import { StoryTopicBar } from '../components/StoryTopicBar'
import { useStoryChoices } from '../components/useStoryChoices'
import { useStoryGeneration } from '../components/useStoryGeneration'
import { useTypingPlaceholder } from '../components/useTypingPlaceholder'
import { initialGenerationChoices, TEXT_TYPE_INFO, topicIdeasForLevel } from '../lib/generation-options'
import { clearNewStoryDraft, loadNewStoryDraft, saveNewStoryDraft } from '../lib/new-story-draft'
import { setOnboardingOpen } from '../lib/onboarding'
import { loadProgress } from '../lib/progress'
import { loadSettings, loadVisibleStories } from '../lib/storage'

// One row of ideas at a time; the shuffle button shows the next row.
const IDEAS_PER_ROW = 3

const PLACEHOLDER_FALLBACK = 'Type a topic, or leave it empty'
const PLACEHOLDER_TOPICS = [
  'A weekend in Tokyo',
  'A robot learns to cook',
  'A ghost in the school library',
  'Anything you like, or leave it empty',
]

export function NewStory() {
  // Save only learner edits, so an untouched form keeps following Settings defaults.
  const story = useStoryChoices(() => loadNewStoryDraft(initialGenerationChoices(loadSettings())), saveNewStoryDraft)
  const { choices, updateChoices } = story
  const generation = useStoryGeneration({ choices, onSaved: clearNewStoryDraft })
  const { generating } = generation
  // Read once: this page re-renders as its placeholder types, and nothing here changes them.
  const [progress] = useState(loadProgress)
  const [visibleStories] = useState(loadVisibleStories)
  const [ideaRow, setIdeaRow] = useState(0)
  const placeholder = useTypingPlaceholder(PLACEHOLDER_TOPICS, PLACEHOLDER_FALLBACK, !choices.topic && !generating)
  const ideas = topicIdeasForLevel(choices.level)
  const ideaRows = Math.max(1, Math.ceil(ideas.length / IDEAS_PER_ROW))
  const shownIdeas = ideas.slice((ideaRow % ideaRows) * IDEAS_PER_ROW, (ideaRow % ideaRows + 1) * IDEAS_PER_ROW)

  return (
    <div className="new-story-page">
      <form onSubmit={generation.submit} className="new-story-home" aria-label="Story generation">
        <Heading as="h1" size={{ initial: '7', sm: '8' }} className="new-story-heading home-rise">
          What would you like to read?
        </Heading>

        <ContinueReading progress={progress} stories={visibleStories} className="continue-reading new-story-continue" />

        <StoryGenerationNotices generation={generation} />

        <StoryTopicBar
          topic={choices.topic}
          onTopicChange={(topic) => updateChoices({ topic })}
          placeholder={placeholder}
          label="Generate Story"
          generation={generation}
          className="home-rise"
        />

        <StoryChoiceChips story={story} generating={generating} className="home-rise" />

        <section className="new-story-ideas home-rise" aria-labelledby="new-story-ideas-title">
          <Flex align="center" justify="between" className="new-story-ideas-head">
            <Text as="div" id="new-story-ideas-title" size="2" weight="medium" color="gray">
              Topic ideas
            </Text>
            {ideaRows > 1 && (
              <Button
                type="button"
                variant="ghost"
                color="gray"
                size="1"
                disabled={generating}
                onClick={() => setIdeaRow((row) => row + 1)}
              >
                <ShuffleIcon aria-hidden="true" /> More ideas
              </Button>
            )}
          </Flex>
          <div className="new-story-idea-cards">
            {shownIdeas.map((idea) => {
              const picked = choices.topic === idea.topic && choices.textType === idea.textType
              const info = TEXT_TYPE_INFO[idea.textType]
              return (
                <Card key={idea.topic} asChild size="2" className="new-story-idea">
                  <button
                    type="button"
                    aria-pressed={picked}
                    disabled={generating}
                    onClick={() => updateChoices({ topic: idea.topic, textType: idea.textType })}
                  >
                    <Text as="div" size="1" className="new-story-idea-type">{info.label}</Text>
                    <Text as="div" size="3" weight="medium" className="new-story-idea-topic">{idea.topic}</Text>
                    <Text as="div" size="1" color="gray" className="new-story-idea-description">{info.description}</Text>
                  </button>
                </Card>
              )
            })}
          </div>
        </section>


        {/* The guide never opens by itself, so this is how a new reader finds it. */}
        <Button
          type="button"
          variant="ghost"
          color="gray"
          size="2"
          className="new-story-guide home-rise"
          onClick={() => setOnboardingOpen(true)}
        >
          <QuestionMarkCircledIcon aria-hidden="true" /> How it works
        </Button>

        <div role="status">
          {generating && (
            <Text as="p" size="2" color="gray" align="center">
              Writing your story… This can take up to a minute.
            </Text>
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
      />
    </div>
  )
}

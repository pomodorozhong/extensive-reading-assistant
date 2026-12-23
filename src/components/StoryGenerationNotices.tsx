import { InfoCircledIcon } from '@radix-ui/react-icons'
import { Button, Callout, Flex, Text } from '@radix-ui/themes'
import { useEffect, useRef } from 'react'
import type { StoryGeneration } from './useStoryGeneration'

const SAVE_FAILED_MESSAGE =
  'Your story was generated, but this browser could not save it. Free up browser storage, then try saving again, or copy the text so it is not lost.'

/** Why a story cannot be generated or was not saved: offline, a failed request, or full storage. */
export function StoryGenerationNotices({ generation }: { generation: StoryGeneration }) {
  const { error, unsavedStory, copyFeedback, isOnline } = generation
  // These messages can be off screen, as on phones; focusing them shows and announces them.
  const errorMessage = useRef<HTMLDivElement>(null)
  const saveFailedMessage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (error) errorMessage.current?.focus()
  }, [error])

  useEffect(() => {
    if (unsavedStory) saveFailedMessage.current?.focus()
  }, [unsavedStory])

  return (
    <>
      {/* Live regions stay mounted so screen readers announce content added to them. */}
      <div role="status" className="new-story-notices">
        {!isOnline && (
          <Callout.Root color="amber" id="new-story-offline">
            <Callout.Icon>
              <InfoCircledIcon />
            </Callout.Icon>
            <Callout.Text>
              You’re offline. Saved stories remain available, but Gemini story generation requires
              an internet connection.
            </Callout.Text>
          </Callout.Root>
        )}
      </div>

      {error && (
        <div ref={errorMessage} tabIndex={-1} className="new-story-message new-story-notices">
          <Callout.Root color="red">
            <Callout.Icon>
              <InfoCircledIcon />
            </Callout.Icon>
            <Callout.Text>{error} Your choices are kept, so you can try again.</Callout.Text>
          </Callout.Root>
        </div>
      )}

      {unsavedStory && (
        <div className="new-story-unsaved new-story-notices">
          <div ref={saveFailedMessage} tabIndex={-1} className="new-story-message">
            <Callout.Root color="red" mb="3">
              <Callout.Icon>
                <InfoCircledIcon />
              </Callout.Icon>
              <Callout.Text>{SAVE_FAILED_MESSAGE}</Callout.Text>
            </Callout.Root>
          </div>
          <Flex wrap="wrap" gap="2" mb="3">
            <Button type="button" onClick={() => void generation.saveAndOpen(unsavedStory)}>
              Try saving again
            </Button>
            <Button type="button" variant="soft" onClick={() => void generation.copyUnsavedStory(unsavedStory)}>
              Copy story text
            </Button>
          </Flex>
          <div role="status">
            {copyFeedback && (
              <Text as="p" size="2" color="gray" mb="3">
                {copyFeedback}
              </Text>
            )}
          </div>
          <div className="new-story-unsaved-text" tabIndex={0} aria-label="Unsaved story text">
            <Text as="p" weight="bold" mb="2">{unsavedStory.title}</Text>
            <Text as="p" size="2" className="new-story-unsaved-body">{unsavedStory.body}</Text>
          </div>
        </div>
      )}
    </>
  )
}

import { ArrowRightIcon } from '@radix-ui/react-icons'
import { Button, TextField } from '@radix-ui/themes'
import { MAX_TOPIC_LENGTH } from '../lib/generation-options'
import type { StoryGeneration } from './useStoryGeneration'

type StoryTopicBarProps = {
  topic: string
  onTopicChange: (topic: string) => void
  placeholder: string
  /** The generate button's name; phones show only its arrow. */
  label: string
  generation: StoryGeneration
  className?: string
}

/** The topic field with the generate button at its right end. Goes inside a form that submits `generation`. */
export function StoryTopicBar({ topic, onTopicChange, placeholder, label, generation, className }: StoryTopicBarProps) {
  const { generating, generateButton, blocked, isOnline } = generation
  return (
    <TextField.Root
      size="3"
      radius="full"
      className={className ? `new-story-topic ${className}` : 'new-story-topic'}
      aria-label="Topic (optional)"
      placeholder={placeholder}
      value={topic}
      onChange={(event) => onTopicChange(event.target.value)}
      maxLength={MAX_TOPIC_LENGTH}
      disabled={generating}
    >
      <TextField.Slot>
        <svg
          className="new-story-spark"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
          <path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z" />
        </svg>
      </TextField.Slot>
      <TextField.Slot side="right" className="new-story-generate-slot">
        {/* aria-disabled keeps the button focusable so keyboard and screen-reader users reach the
            reason it is unavailable; submitting ignores it. disabled={false} stops loading from
            disabling it, which would drop focus during generation. */}
        <Button
          ref={generateButton}
          type="submit"
          size="3"
          radius="full"
          className="new-story-generate"
          disabled={false}
          aria-disabled={blocked || undefined}
          data-disabled={blocked || undefined}
          aria-describedby={isOnline ? undefined : 'new-story-offline'}
          loading={generating}
        >
          <span className="new-story-generate-label">{label}</span> <ArrowRightIcon aria-hidden="true" />
        </Button>
      </TextField.Slot>
    </TextField.Root>
  )
}

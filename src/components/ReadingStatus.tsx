import { Badge, Card, Flex, Heading, Text } from '@radix-ui/themes'
import { ArrowRightIcon } from '@radix-ui/react-icons'
import { Link } from 'react-router-dom'
import { readingStatus, storyToContinue, type Progress } from '../lib/progress'
import { tokenize } from '../lib/tokenize'
import type { Story } from '../types'

const STATUS_LABELS = { 'not-started': 'Not started', 'in-progress': 'In progress', finished: 'Finished' } as const

/** A story's reading status (#57), as a badge beside its other badges. */
export function ReadingStatusBadge({ progress, storyId }: { progress: Progress; storyId: string }) {
  const status = readingStatus(progress, storyId)
  return (
    <Badge
      size="2"
      radius="full"
      color={status === 'finished' ? 'green' : status === 'in-progress' ? 'blue' : 'gray'}
      variant={status === 'not-started' ? 'outline' : 'soft'}
    >
      {STATUS_LABELS[status]}
    </Badge>
  )
}

/** A card that opens the unfinished story read most recently at its saved position, or nothing. */
export function ContinueReading({ progress, stories, className }: {
  progress: Progress
  stories: Story[]
  className?: string
}) {
  const story = storyToContinue(progress, stories)
  if (!story) return null
  const tokens = tokenize(story.body)
  const percent = tokens.length > 0
    ? Math.min(99, Math.round((progress.positions[story.id].tokenIndex / tokens.length) * 100))
    : 0
  return (
    <Card asChild className={className}>
      <Link to={`/stories/${story.id}`} className="card-link">
        <Flex align="center" justify="between" gap="3">
          <div>
            <Text as="div" size="1" color="gray" mb="1">
              Continue reading
            </Text>
            <Heading as="h2" size="4">
              {story.title}
            </Heading>
            <Text as="div" size="1" color="gray" mt="1">
              {percent}% read
            </Text>
          </div>
          <ArrowRightIcon aria-hidden="true" />
        </Flex>
      </Link>
    </Card>
  )
}

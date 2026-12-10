import { Button, Flex, Link as RadixLink, Text } from '@radix-ui/themes'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { loadProgress, markStoryRead } from '../lib/progress'

/** Opens the exam on the story's words; taking it marks the story as read. */
export function ExamButton({ storyId, label = 'Exam', size = '2', showLastScore = false }: {
  storyId: string
  label?: string
  size?: '2' | '3'
  showLastScore?: boolean
}) {
  const navigate = useNavigate()
  const [previous] = useState(() => loadProgress().readingResults[storyId])

  function startExam() {
    markStoryRead(storyId)
    navigate(`/stories/${storyId}/exam`)
  }

  const button = (
    <Button type="button" size={size} onClick={startExam}>
      {label}
    </Button>
  )
  if (!showLastScore) return button

  return (
    <Flex direction="column" gap="2">
      {button}
      {previous && (
        <Text size="1" color="gray" align="center">
          <RadixLink asChild>
            <Link to={`/stories/${storyId}/exam?result=1`}>
              Last score: {previous.score} of {previous.total}
            </Link>
          </RadixLink>
        </Text>
      )}
    </Flex>
  )
}

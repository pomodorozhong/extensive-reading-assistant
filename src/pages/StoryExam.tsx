import { ArrowLeftIcon } from '@radix-ui/react-icons'
import { Button, Callout, Container, Flex, Heading, Spinner, Text } from '@radix-ui/themes'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ExamQuiz } from '../components/ExamQuiz'
import { ExamResults } from '../components/ExamResults'
import { buildStoryWordExam, generateReadingQuestions } from '../lib/exam'
import { loadProgress, saveReadingResult, scoreAnswers, type ExamQuestion, type ExamResult } from '../lib/progress'
import { getStory, loadSettings } from '../lib/storage'

export function StoryExam() {
  const { id = '' } = useParams()
  const [searchParams] = useSearchParams()
  const showSaved = searchParams.get('result') === '1'
  const urlKind: ExamKind = searchParams.get('kind') === 'comprehension' ? 'comprehension' : 'words'
  // A new key starts the page fresh when the story, the exam kind, or the saved-result view changes.
  return <StoryExamPage key={`${id}:${urlKind}:${showSaved}`} id={id} showSaved={showSaved} urlKind={urlKind} />
}

// The exam after a story asks about its words by default, with no Gemini key needed; with a key,
// Gemini's reading comprehension questions are offered too.
type ExamKind = 'words' | 'comprehension'

const KIND_TEXT: Record<ExamKind, { title: string; label: string; loading: string }> = {
  words: { title: 'Words from this story', label: 'Words', loading: 'Picking words from this story…' },
  comprehension: {
    title: 'Check your understanding',
    label: 'Reading comprehension',
    loading: 'Writing questions about this story…',
  },
}

function kindOf(result: ExamResult): ExamKind {
  return result.questions.some((question) => question.word) ? 'words' : 'comprehension'
}

function StoryExamPage({ id, showSaved, urlKind }: { id: string; showSaved: boolean; urlKind: ExamKind }) {
  const navigate = useNavigate()
  const [story] = useState(() => getStory(id))
  const [result, setResult] = useState<ExamResult | undefined>(() =>
    showSaved ? loadProgress().readingResults[id] : undefined,
  )
  // A saved result is retaken as the same kind of exam.
  const [kind] = useState<ExamKind>(() => (result ? kindOf(result) : urlKind))
  const [hasKey] = useState(() => Boolean(loadSettings().apiKey.trim()))
  const [questions, setQuestions] = useState<ExamQuestion[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const needsQuestions = Boolean(story) && !result

  useEffect(() => {
    if (!story || !needsQuestions) return
    const controller = new AbortController()
    const questionsFor =
      kind === 'comprehension'
        ? generateReadingQuestions(story, loadSettings(), controller.signal)
        : buildStoryWordExam(story)
    void questionsFor.then((outcome) => {
      if (controller.signal.aborted) return
      if (outcome.ok) setQuestions(outcome.questions)
      else setError(outcome.message)
    })
    return () => controller.abort()
    // The story is fixed for this page; only a retry should ask again.
  }, [attempt]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!story) {
    return (
      <Container size="2" px="4">
        <Heading size="7" mb="3">
          Story not found
        </Heading>
        <Button asChild>
          <Link to="/stories">Back to My Stories</Link>
        </Button>
      </Container>
    )
  }

  const backToStory = () => navigate(`/stories/${id}`)
  const text = KIND_TEXT[kind]
  const otherKind: ExamKind = kind === 'words' ? 'comprehension' : 'words'
  // Comprehension questions need a key; the word exam is always there to go back to.
  const offerOther = otherKind === 'words' || hasKey
  const otherButton = offerOther && (
    <Button asChild variant="soft" color="gray">
      <Link to={otherKind === 'words' ? `/stories/${id}/exam` : `/stories/${id}/exam?kind=comprehension`}>
        {otherKind === 'words' ? 'Word quiz' : 'Comprehension questions'}
      </Link>
    </Button>
  )

  if (result) {
    return (
      <ExamResults
        result={result}
        label={`${text.label} · ${story.title}`}
        backLabel="Back to story"
        onBack={backToStory}
        actions={
          <>
            <Button
              type="button"
              onClick={() => {
                setResult(undefined)
                setQuestions(null)
                setError(null)
                setAttempt(attempt + 1)
                window.scrollTo(0, 0)
              }}
            >
              Retake exam
            </Button>
            {otherButton}
            <Button asChild variant="soft" color="gray">
              <Link to="/stories">My Stories</Link>
            </Button>
          </>
        }
      />
    )
  }

  if (questions) {
    return (
      <ExamQuiz
        title={text.title}
        subtitle={story.title}
        questions={questions}
        exitLabel="Skip exam"
        onExit={backToStory}
        onFinish={(answers) => {
          const finished: ExamResult = {
            type: 'reading',
            source: null,
            storyId: id,
            score: scoreAnswers(questions, answers),
            total: questions.length,
            questions,
            answers,
            createdAt: new Date().toISOString(),
          }
          saveReadingResult(finished)
          setResult(finished)
          window.scrollTo(0, 0)
        }}
      />
    )
  }

  return (
    <Container size="2" px="4">
      <Button type="button" variant="ghost" size="2" mb="3" onClick={backToStory}>
        <ArrowLeftIcon />
        Skip exam
      </Button>
      <Heading size="7" mb="1">
        {text.title}
      </Heading>
      <Text as="p" color="gray" mb="5">
        {story.title}
      </Text>
      {error ? (
        <Flex direction="column" gap="3" align="start">
          <Callout.Root color="amber" role="alert">
            <Callout.Text>{error}</Callout.Text>
          </Callout.Root>
          <Flex gap="3" wrap="wrap">
            <Button
              type="button"
              onClick={() => {
                setError(null)
                setAttempt(attempt + 1)
              }}
            >
              Try again
            </Button>
            {kind === 'comprehension' ? (
              <Button asChild variant="soft" color="gray">
                <Link to="/settings">Open Settings</Link>
              </Button>
            ) : (
              otherButton
            )}
          </Flex>
        </Flex>
      ) : (
        <Flex align="center" gap="2" role="status">
          <Spinner />
          <Text color="gray">{text.loading}</Text>
        </Flex>
      )}
    </Container>
  )
}

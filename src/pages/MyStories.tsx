import { Button, Container } from '@radix-ui/themes'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { isDebugFixture } from '../lib/debug-fixtures'
import { loadProgress, type Progress } from '../lib/progress'
import { STARTER_STORIES, isStarterStory } from '../lib/starter-stories'
import { loadVisibleStories } from '../lib/storage'
import { splitSectionBreaks } from '../lib/tokenize'
import type { Story } from '../types'

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

/** The story's opening as one line of text, ending on a whole word; the card's CSS clamps it. */
function excerpt(body: string): string {
  const text = splitSectionBreaks(body.slice(0, 900)).join(' ').replace(/\s+/g, ' ').trim()
  return body.length > 900 ? `${text.replace(/\s+\S*$/u, '')}…` : text
}

/**
 * A card from 美幸's mockup: the title, a long excerpt, then one grey line with the level, length, date,
 * and the reader's progress. In a row, cards keep a fixed width and snap into place as it scrolls.
 */
function StoryCard({ story, progress, inRow = false }: { story: Story; progress: Progress; inRow?: boolean }) {
  const result = progress.readingResults[story.id]
  const meta = [
    isDebugFixture(story.id) && 'Debug fixture',
    story.level,
    story.readingMinutes && `${story.readingMinutes} min`,
    !isStarterStory(story.id) && formatDate(story.createdAt),
    progress.read.includes(story.id) && 'Read',
    result && `Exam ${result.score}/${result.total}`,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Link to={`/stories/${story.id}`} className={inRow ? 'card-link story-card story-card-in-row' : 'card-link story-card'}>
      <strong className="story-card-title">{story.title}</strong>
      <span className="story-card-excerpt">{excerpt(story.body)}</span>
      <span className="story-card-meta">{meta}</span>
    </Link>
  )
}

export function MyStories() {
  const visible = loadVisibleStories()
  const stories = visible.filter((story) => !isStarterStory(story.id))
  // A starter the reader has changed is saved, but it keeps its place in this section, A1 to B2.
  const starters = STARTER_STORIES.map((starter) => visible.find((story) => story.id === starter.id) ?? starter)
  const progress = loadProgress()
  const { hash } = useLocation()

  // The key dialog links to #starter-stories; the router does not scroll to a hash itself.
  useEffect(() => {
    if (hash === '#starter-stories') document.getElementById('starter-stories')?.scrollIntoView()
  }, [hash])

  return (
    <Container size="4" maxWidth="1024px" px="4" className="shelf-page">
      <p className="page-eyebrow">Your reading shelf</p>
      <h1 className="page-title">My Stories</h1>
      <p className="page-subtitle">Saved stories stay on this device.</p>

      <section aria-labelledby="saved-stories-heading" className="shelf-section">
        <div className="shelf-section-head">
          <h2 className="page-section-title" id="saved-stories-heading">
            Saved stories
          </h2>
          {stories.length > 0 && <span className="shelf-count">{stories.length} saved</span>}
        </div>
        {stories.length === 0 ? (
          <div className="shelf-empty">
            <p>No stories of your own yet.</p>
            <Button asChild size="1" variant="outline" color="gray">
              <Link to="/new">Generate a story</Link>
            </Button>
          </div>
        ) : (
          <div className="story-card-grid">
            {stories.map((story) => (
              <StoryCard key={story.id} story={story} progress={progress} />
            ))}
          </div>
        )}
      </section>

      <section id="starter-stories" aria-labelledby="starter-stories-heading" className="shelf-section starter-stories">
        <div className="shelf-section-head">
          <div>
            <h2 className="page-section-title" id="starter-stories-heading">
              Starter stories
            </h2>
            <p className="page-section-note">
              Four short stories, one for each level from A1 to B2, ready to read. No Gemini key needed.
            </p>
          </div>
          <span className="shelf-count">{starters.length} stories</span>
        </div>
        <div className="story-card-row">
          {starters.map((story) => (
            <StoryCard key={story.id} story={story} progress={progress} inRow />
          ))}
        </div>
      </section>
    </Container>
  )
}

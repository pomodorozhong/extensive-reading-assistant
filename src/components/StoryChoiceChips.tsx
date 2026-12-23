import { ChevronDownIcon, Cross2Icon, InfoCircledIcon } from '@radix-ui/react-icons'
import { Button, Callout, Checkbox, DropdownMenu, Flex, Popover, SegmentedControl, Select, Text } from '@radix-ui/themes'
import { useState, type ComponentProps } from 'react'
import {
  allowsPointOfView,
  generationNotes,
  initialGenerationChoices,
  POINT_OF_VIEW_LABELS,
  READING_LENGTHS,
  READING_MINUTE_OPTIONS,
  SUPPORTED_MODELS,
  TEXT_MODE_LABELS,
  TEXT_TYPE_INFO,
  textTypeLevelRange,
  textTypesForLevel,
  TONE_LABELS,
  type GenerationChoices,
  type GenerationModel,
} from '../lib/generation-options'
import { loadSettings } from '../lib/storage'
import {
  CEFR_LEVELS,
  POINTS_OF_VIEW,
  TEXT_MODES,
  TONES,
  type CefrLevel,
  type PointOfView,
  type ReadingMinutes,
  type TextType,
} from '../types'
import type { StoryChoices } from './useStoryChoices'
import { VocabularyLevelInfo } from './VocabularyLevelInfo'

// The text type and point-of-view controls need a string value for "leave it to the model".
const ANY = 'any'

type MenuPosition = Pick<ComponentProps<typeof Popover.Content>, 'side' | 'collisionPadding'>

type StoryChoiceChipsProps = {
  story: StoryChoices
  generating: boolean
  /** Where the menus and Options open; the default is below, as Radix does. */
  menuPosition?: MenuPosition
  /** Which edge of the Options button its panel lines up with. */
  optionsAlign?: ComponentProps<typeof Popover.Content>['align']
  className?: string
}

/** The row of choices under the topic bar: level, length, text type, changed options, and Options. */
export function StoryChoiceChips({ story, generating, menuPosition, optionsAlign = 'start', className }: StoryChoiceChipsProps) {
  const { choices, clearedTextType, updateChoices, changeLevel } = story
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [levelInfoOpen, setLevelInfoOpen] = useState(false)
  const length = READING_LENGTHS[choices.readingMinutes]
  const notes = generationNotes(choices)
  const pointOfViewApplies = allowsPointOfView(choices.textType)
  const textTypeInfo = choices.textType ? TEXT_TYPE_INFO[choices.textType] : null
  // Each option changed from its default gets a chip under the bar; its × puts the default back.
  const defaults = initialGenerationChoices(loadSettings())
  const changedOptions: { key: string; label: string; name: string; reset: Partial<GenerationChoices> }[] = [
    ...(choices.tone ? [{ key: 'tone', label: TONE_LABELS[choices.tone], name: 'Tone', reset: { tone: null } }] : []),
    ...(pointOfViewApplies && choices.pointOfView
      ? [{ key: 'pov', label: POINT_OF_VIEW_LABELS[choices.pointOfView], name: 'Point of view', reset: { pointOfView: null } }]
      : []),
    ...(choices.variedSentences !== defaults.variedSentences
      ? [{
          key: 'varied',
          label: choices.variedSentences ? 'Sentence variety on' : 'Sentence variety off',
          name: 'Sentence length',
          reset: { variedSentences: defaults.variedSentences },
        }]
      : []),
    ...(choices.model !== defaults.model
      ? [{
          key: 'model',
          label: SUPPORTED_MODELS.find((model) => model.id === choices.model)?.label ?? choices.model,
          name: 'Model',
          reset: { model: defaults.model },
        }]
      : []),
  ]

  return (
    <>
      {/* One line under the bar holds every choice. The chips scroll sideways when they do not fit, so
          Options always stays at the right end, on the same line. */}
      <div className={className ? `new-story-chips ${className}` : 'new-story-chips'}>
        <div className="new-story-chip-list" role="group" aria-label="Story choices">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger disabled={generating}>
              <Button type="button" variant="soft" color="gray" radius="full" size="1"
                aria-label={`Vocabulary level: ${choices.level}`}>
                {choices.level} <ChevronDownIcon aria-hidden="true" />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content size="1" {...menuPosition}>
              <DropdownMenu.Label>Vocabulary level</DropdownMenu.Label>
              <DropdownMenu.RadioGroup value={choices.level} onValueChange={(value) => changeLevel(value as CefrLevel)}>
                {CEFR_LEVELS.map((level) => (
                  <DropdownMenu.RadioItem key={level} value={level}>{level}</DropdownMenu.RadioItem>
                ))}
              </DropdownMenu.RadioGroup>
              <DropdownMenu.Separator />
              <DropdownMenu.Item onSelect={() => setLevelInfoOpen(true)}>Which level should I choose?</DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>

          <DropdownMenu.Root>
            <DropdownMenu.Trigger disabled={generating}>
              <Button type="button" variant="soft" color="gray" radius="full" size="1"
                aria-label={`Reading length: ${choices.readingMinutes} minutes, about ${length.minWords.toLocaleString('en-US')}–${length.maxWords.toLocaleString('en-US')} words`}>
                {choices.readingMinutes} min <ChevronDownIcon aria-hidden="true" />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content size="1" {...menuPosition}>
              <DropdownMenu.Label>Reading length</DropdownMenu.Label>
              <DropdownMenu.RadioGroup
                value={String(choices.readingMinutes)}
                onValueChange={(value) => updateChoices({ readingMinutes: Number(value) as ReadingMinutes })}
              >
                {READING_MINUTE_OPTIONS.map((minutes) => {
                  const words = READING_LENGTHS[minutes]
                  return (
                    <DropdownMenu.RadioItem key={minutes} value={String(minutes)}>
                      {minutes} min
                      <Text color="gray" ml="2">
                        about {words.minWords.toLocaleString('en-US')}–{words.maxWords.toLocaleString('en-US')} words
                      </Text>
                    </DropdownMenu.RadioItem>
                  )
                })}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
          </DropdownMenu.Root>

          <DropdownMenu.Root>
            <DropdownMenu.Trigger disabled={generating}>
              <Button type="button" variant="soft" color="gray" radius="full" size="1"
                aria-label={`Text type: ${textTypeInfo ? textTypeInfo.label : 'any'}`}>
                {textTypeInfo ? textTypeInfo.label : 'Any type'} <ChevronDownIcon aria-hidden="true" />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content size="1" {...menuPosition}>
              <DropdownMenu.RadioGroup
                value={choices.textType ?? ANY}
                onValueChange={(value) => updateChoices({ textType: value === ANY ? null : (value as TextType) })}
              >
                <DropdownMenu.Label>Text type</DropdownMenu.Label>
                <DropdownMenu.RadioItem value={ANY}>Any (usually a story)</DropdownMenu.RadioItem>
                {TEXT_MODES.map((mode) => (
                  <DropdownMenu.Group key={mode}>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Label>{TEXT_MODE_LABELS[mode]}</DropdownMenu.Label>
                    {textTypesForLevel(mode, choices.level).map((textType) => (
                      <DropdownMenu.RadioItem key={textType} value={textType}>
                        {TEXT_TYPE_INFO[textType].label}
                      </DropdownMenu.RadioItem>
                    ))}
                  </DropdownMenu.Group>
                ))}
              </DropdownMenu.RadioGroup>
            </DropdownMenu.Content>
          </DropdownMenu.Root>

          {changedOptions.map((option) => (
            <Button
              key={option.key}
              type="button"
              variant="soft"
              radius="full"
              size="1"
              className="story-chip-changed"
              disabled={generating}
              aria-label={`${option.name}: ${option.label}. Remove`}
              onClick={() => updateChoices(option.reset)}
            >
              {option.label} <Cross2Icon aria-hidden="true" />
            </Button>
          ))}
        </div>

        <Flex align="center" gap="2" className="new-story-more">
          {/* Generating closes the panel and locks its controls: the story already being written
              would not use changes made now. */}
          <Popover.Root open={optionsOpen && !generating} onOpenChange={setOptionsOpen}>
            <Popover.Trigger>
              <Button type="button" variant="ghost" size="1" disabled={generating}>
                Options
              </Button>
            </Popover.Trigger>
            <Popover.Content {...menuPosition} align={optionsAlign} className="new-story-options-panel" aria-label="Story options">
              <Flex direction="column" gap="4">
                <div role="group" aria-labelledby="new-story-tone-label">
                  <Text as="div" id="new-story-tone-label" size="2" weight="medium" mb="2">
                    Tone
                  </Text>
                  <Flex wrap="wrap" gap="2">
                    {[null, ...TONES].map((tone) => (
                      <Button
                        key={tone ?? ANY}
                        type="button"
                        variant="soft"
                        color={choices.tone === tone ? undefined : 'gray'}
                        size="1"
                        aria-pressed={choices.tone === tone}
                        disabled={generating}
                        onClick={() => updateChoices({ tone })}
                      >
                        {tone ? TONE_LABELS[tone] : 'Any'}
                      </Button>
                    ))}
                  </Flex>
                </div>
                <div>
                  <Text as="div" id="new-story-pov-label" size="2" weight="medium" mb="2">
                    Point of view
                  </Text>
                  <SegmentedControl.Root
                    aria-labelledby="new-story-pov-label"
                    value={choices.pointOfView ?? ANY}
                    onValueChange={(value) =>
                      updateChoices({ pointOfView: value === ANY ? null : (value as PointOfView) })
                    }
                    aria-describedby={pointOfViewApplies ? undefined : 'new-story-pov-help'}
                    disabled={generating || !pointOfViewApplies}
                    size="1"
                    className="new-story-style-control"
                  >
                    <SegmentedControl.Item value={ANY}>Any</SegmentedControl.Item>
                    {POINTS_OF_VIEW.map((pointOfView) => (
                      <SegmentedControl.Item key={pointOfView} value={pointOfView}>
                        {POINT_OF_VIEW_LABELS[pointOfView]}
                      </SegmentedControl.Item>
                    ))}
                  </SegmentedControl.Root>
                  {textTypeInfo?.fixedPointOfView && (
                    <Text as="p" id="new-story-pov-help" size="1" color="gray" mt="2">
                      {textTypeInfo.fixedPointOfView === 'none'
                        ? `${textTypeInfo.label} has no narrator, so this does not apply.`
                        : `${textTypeInfo.label} is always in the ${POINT_OF_VIEW_LABELS[textTypeInfo.fixedPointOfView].toLowerCase()}.`}
                    </Text>
                  )}
                </div>
                <div>
                  <Text as="label" size="2">
                    <Flex gap="2" align="center">
                      <Checkbox
                        checked={choices.variedSentences}
                        onCheckedChange={(checked) => updateChoices({ variedSentences: checked === true })}
                        disabled={generating}
                        aria-describedby="new-story-varied-help"
                      />
                      <Text weight="medium">Varied sentence length</Text>
                    </Flex>
                  </Text>
                  <Text as="p" id="new-story-varied-help" size="1" color="gray" mt="1">
                    Mixes short and long sentences and paragraphs, so the text has more rhythm.
                  </Text>
                </div>
                <div>
                  <Text as="label" htmlFor="new-story-model" size="2" weight="medium">
                    Model
                  </Text>
                  <Select.Root
                    value={choices.model}
                    onValueChange={(value) => updateChoices({ model: value as GenerationModel })}
                    disabled={generating}
                  >
                    <Select.Trigger id="new-story-model" className="new-story-model" />
                    <Select.Content>
                      {SUPPORTED_MODELS.map((model) => (
                        <Select.Item key={model.id} value={model.id}>{model.label}</Select.Item>
                      ))}
                    </Select.Content>
                  </Select.Root>
                </div>

                {notes.length > 0 && (
                  <Flex direction="column" gap="2">
                    {notes.map((note) => (
                      <Callout.Root key={note} size="1">
                        <Callout.Icon>
                          <InfoCircledIcon />
                        </Callout.Icon>
                        <Callout.Text>{note}</Callout.Text>
                      </Callout.Root>
                    ))}
                  </Flex>
                )}
              </Flex>
            </Popover.Content>
          </Popover.Root>
        </Flex>
      </div>

      <div role="status" className="new-story-chip-notice">
        {clearedTextType && (
          <Text as="p" size="1" color="amber">
            {TEXT_TYPE_INFO[clearedTextType].label} ({textTypeLevelRange(clearedTextType)}) is not offered at{' '}
            {choices.level}, so it was cleared.
          </Text>
        )}
      </div>

      <VocabularyLevelInfo open={levelInfoOpen} onOpenChange={setLevelInfoOpen} />
    </>
  )
}

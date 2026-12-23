import { useState } from 'react'
import { textTypeFitsLevel, type GenerationChoices } from '../lib/generation-options'
import type { CefrLevel, TextType } from '../types'

export type StoryChoices = {
  choices: GenerationChoices
  /** A text type cleared because it is not offered at a newly chosen level. */
  clearedTextType: TextType | null
  updateChoices: (update: Partial<GenerationChoices>) => void
  changeLevel: (level: CefrLevel) => void
}

/** The choices for the next story. `onEdit` runs only for the reader's edits, such as to save a draft. */
export function useStoryChoices(initial: () => GenerationChoices, onEdit?: (choices: GenerationChoices) => void): StoryChoices {
  const [choices, setChoices] = useState(initial)
  const [clearedTextType, setClearedTextType] = useState<TextType | null>(null)

  function updateChoices(update: Partial<GenerationChoices>) {
    if ('textType' in update) setClearedTextType(null)
    setChoices((current) => {
      const next = { ...current, ...update }
      onEdit?.(next)
      return next
    })
  }

  function changeLevel(level: CefrLevel) {
    const { textType } = choices
    if (textType && !textTypeFitsLevel(textType, level)) {
      updateChoices({ level, textType: null })
      setClearedTextType(textType)
    } else {
      setClearedTextType(null)
      updateChoices({ level })
    }
  }

  return { choices, clearedTextType, updateChoices, changeLevel }
}

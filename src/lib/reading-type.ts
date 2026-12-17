/** Text size and font for the story text in Story View, chosen in its toolbar and kept in Settings. */

export const READING_FONTS = ['serif', 'sans', 'mono'] as const
export type ReadingFont = (typeof READING_FONTS)[number]

export const READING_FONT_LABELS: Record<ReadingFont, string> = {
  serif: 'Serif',
  sans: 'Sans',
  mono: 'Monospace',
}

export const READING_FONT_STACKS: Record<ReadingFont, string> = {
  // The mockup themes' reading and interface fonts, falling back to the earlier stacks.
  serif: "var(--era-font-reading, Georgia, 'Times New Roman', serif)",
  sans: 'var(--era-font-ui, system-ui, sans-serif)',
  mono: 'ui-monospace, Menlo, monospace',
}

/** Pixels; the range and default follow 美幸's 2026-11 prototype. */
export const MIN_READING_SIZE = 15
export const MAX_READING_SIZE = 25
export const DEFAULT_READING_SIZE = 18

export function isReadingFont(value: unknown): value is ReadingFont {
  return typeof value === 'string' && (READING_FONTS as readonly string[]).includes(value)
}

/** A whole number of pixels within the allowed range; anything else gives the default. */
export function normalizeReadingSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_READING_SIZE
  return Math.min(MAX_READING_SIZE, Math.max(MIN_READING_SIZE, Math.round(value)))
}

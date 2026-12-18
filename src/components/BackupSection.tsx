import { InfoCircledIcon } from '@radix-ui/react-icons'
import { Button, Callout, Flex, Text } from '@radix-ui/themes'
import { useRef, useState, type ChangeEvent } from 'react'
import {
  backupFileName, buildBackup, describeBackup, isEmptyImport, parseBackup, planImport,
  type Backup, type ImportSummary,
} from '../lib/backup'
import { requestPersistentStorage } from '../lib/persistent-storage'
import { DEFAULT_SETTINGS, loadLibrary, loadSettings, saveLibrary } from '../lib/storage'

function count(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? 'an unknown date'
    : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
}

/** One line per kind of change, leaving out the ones that are zero. */
function summaryLines(summary: ImportSummary): string[] {
  return [
    summary.storiesAdded && `${count(summary.storiesAdded, 'story', 'stories')} added`,
    summary.storiesUpdated &&
      `${count(summary.storiesUpdated, 'story', 'stories')} here ${summary.storiesUpdated === 1 ? 'gains' : 'gain'} marks or definitions`,
    summary.marksAdded && `${count(summary.marksAdded, 'word mark')} added`,
    summary.marksChanged &&
      `${count(summary.marksChanged, 'word')} known on one side and saved on the other ${summary.marksChanged === 1 ? 'stays' : 'stay'} saved`,
    summary.definitionsAdded && `${count(summary.definitionsAdded, 'definition')} added`,
    summary.storiesConflicting &&
      `${count(summary.storiesConflicting, 'story', 'stories')} here ${summary.storiesConflicting === 1 ? 'has' : 'have'} different text in the backup: the text here stays, with the backup’s marks and definitions added where it has none`,
    summary.removedSourcesAdded &&
      `${count(summary.removedSourcesAdded, 'Vocabulary entry', 'Vocabulary entries')} from removed stories added`,
    summary.readAdded && `${count(summary.readAdded, 'story', 'stories')} marked finished`,
    summary.examResultsAdded && `${count(summary.examResultsAdded, 'exam result')} added`,
    summary.examResultsUpdated &&
      `${count(summary.examResultsUpdated, 'story exam result')} replaced by a newer one`,
    summary.positionsAdded && `${count(summary.positionsAdded, 'reading position')} added`,
    summary.positionsUpdated &&
      `${count(summary.positionsUpdated, 'reading position')} replaced by a newer one`,
  ].filter((line): line is string => Boolean(line))
}

type Preview = { fileName: string; backup: Backup; summary: ImportSummary }

/** Export and import on Settings (#56); the library lives only in this browser until it is backed up. */
export function BackupSection() {
  const fileInput = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)

  function handleExport() {
    setMessage(null)
    requestPersistentStorage()
    const exportedAt = new Date().toISOString()
    const backup = buildBackup(loadLibrary(), loadSettings(), exportedAt)
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = backupFileName(exportedAt)
    link.click()
    // Revoking at once can cancel the download in Safari, which starts reading the file later.
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    setMessage({ text: 'Backup exported. Keep the file somewhere safe, or import it on your other device.', error: false })
  }

  async function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Clear the input so choosing the same file again still fires a change.
    event.target.value = ''
    if (!file) return
    setMessage(null)
    setPreview(null)
    const parsed = parseBackup(await file.text(), DEFAULT_SETTINGS)
    if (!parsed.ok) {
      setMessage({ text: `Nothing was imported. ${parsed.error}`, error: true })
      return
    }
    setPreview({ fileName: file.name, backup: parsed.backup, summary: planImport(loadLibrary(), parsed.backup).summary })
  }

  async function handleApply() {
    if (!preview) return
    // Plan again from what is stored now, in case another tab changed it since the preview.
    const plan = planImport(loadLibrary(), preview.backup)
    try {
      await saveLibrary(plan.library)
    } catch {
      setMessage({ text: 'The import could not be saved, perhaps because browser storage is full. Nothing was changed.', error: true })
      return
    }
    requestPersistentStorage()
    setPreview(null)
    setMessage({ text: `Imported. ${summaryLines(plan.summary).join('; ')}.`, error: false })
  }

  const contents = preview && describeBackup(preview.backup)
  const lines = preview ? summaryLines(preview.summary) : []

  return (
    <div>
      <Text as="div" size="2" weight="medium" mb="1">
        Backup
      </Text>
      <Text as="p" size="2" color="gray" mb="3">
        Your stories, saved words, definitions, and exam progress are kept only in this browser. Export a
        backup file to keep a copy or to move your library to another browser, another device, or the
        installed app. The file never includes your Gemini key.
      </Text>
      <Flex gap="2" wrap="wrap">
        <Button type="button" variant="soft" onClick={handleExport}>
          Export backup
        </Button>
        <Button type="button" variant="soft" onClick={() => fileInput.current?.click()}>
          Import backup
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          aria-label="Backup file"
          hidden
          onChange={(event) => void handleFile(event)}
        />
      </Flex>

      {preview && contents && (
        <Callout.Root color="gray" mt="3" role="region" aria-label="Backup to import">
          <Callout.Icon>
            <InfoCircledIcon />
          </Callout.Icon>
          <Flex direction="column" gap="2">
            <Callout.Text>
              <strong>{preview.fileName}</strong>, exported {formatDate(contents.exportedAt)}, holds{' '}
              {count(contents.stories, 'story', 'stories')}, {count(contents.starters, 'changed starter story', 'changed starter stories')},{' '}
              {count(contents.savedWords, 'saved word')}, {count(contents.definitions, 'definition')}, and{' '}
              {count(contents.examResults, 'exam result')}.
            </Callout.Text>
            {isEmptyImport(preview.summary) ? (
              <Callout.Text>Everything in it is already here, so importing would change nothing.</Callout.Text>
            ) : (
              <>
                <Callout.Text>Importing keeps everything already here. What it would change:</Callout.Text>
                <ul className="backup-summary">
                  {lines.map((line) => (
                    <li key={line}>
                      <Text size="2">{line}</Text>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <Callout.Text>Your settings here stay as they are.</Callout.Text>
            <Flex gap="2" wrap="wrap">
              {!isEmptyImport(preview.summary) && (
                <Button type="button" size="1" onClick={() => void handleApply()}>
                  Import
                </Button>
              )}
              <Button type="button" size="1" variant="soft" color="gray" onClick={() => setPreview(null)}>
                Cancel
              </Button>
            </Flex>
          </Flex>
        </Callout.Root>
      )}

      <div role="status">
        {message && (
          <Text as="p" size="2" color={message.error ? 'red' : 'gray'} mt="2">
            {message.text}
          </Text>
        )}
      </div>
    </div>
  )
}

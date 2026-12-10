/**
 * Ask the browser not to clear this site's storage under storage pressure; it may decide without
 * asking. Firefox shows a prompt, so this runs from the Backup buttons in Settings, where keeping
 * the library safe is what the reader is doing, not on the first word saved while reading.
 */
export function requestPersistentStorage(): void {
  const storage = typeof navigator === 'undefined' ? undefined : navigator.storage
  if (!storage?.persist || !storage.persisted) return
  storage.persisted().then((persisted) => (persisted ? undefined : storage.persist())).catch(() => undefined)
}

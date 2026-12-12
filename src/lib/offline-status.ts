import { useEffect, useState } from 'react'

export type OfflineStatus = 'checking' | 'ready' | 'not-ready' | 'unsupported'

/**
 * Whether this device can open the app without a connection: an active service worker means the
 * app's files are cached. Settings shows it so a reader can check later, not only in the message
 * that appears once (`PwaStatus`).
 */
export function useOfflineStatus(): OfflineStatus {
  const supported = typeof navigator !== 'undefined' && 'serviceWorker' in navigator
  const [status, setStatus] = useState<OfflineStatus>(supported ? 'checking' : 'unsupported')

  useEffect(() => {
    if (!supported) return
    let cancelled = false
    const check = () => {
      navigator.serviceWorker.getRegistration().then(
        (registration) => {
          if (!cancelled) setStatus(registration?.active ? 'ready' : 'not-ready')
        },
        () => {
          if (!cancelled) setStatus('not-ready')
        },
      )
    }
    check()
    navigator.serviceWorker.addEventListener('controllerchange', check)
    // A first install finishes after the page loads; the registration's worker becomes active then.
    void navigator.serviceWorker.ready.then(check)
    return () => {
      cancelled = true
      navigator.serviceWorker.removeEventListener('controllerchange', check)
    }
  }, [supported])

  return status
}

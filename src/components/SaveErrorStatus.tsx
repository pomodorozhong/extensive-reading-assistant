import { Button, Flex, Text } from '@radix-ui/themes'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { subscribeSaveErrors } from '../lib/storage'

/** Tells the reader when a word mark or definition could not be saved, instead of losing it silently. */
export function SaveErrorStatus() {
  const [failed, setFailed] = useState(false)

  useEffect(() => subscribeSaveErrors(() => setFailed(true)), [])

  if (!failed) return null

  return (
    <div className="pwa-status save-error-status" role="alert">
      <Flex direction="column" gap="2">
        <Text size="2">
          Your last change could not be saved, so it will be gone after a reload. Browser storage may be full or
          blocked. Free up space, or <Link to="/settings">export a backup</Link> in Settings.
        </Text>
        <Flex justify="end">
          <Button size="1" variant="soft" onClick={() => setFailed(false)}>
            Dismiss
          </Button>
        </Flex>
      </Flex>
    </div>
  )
}

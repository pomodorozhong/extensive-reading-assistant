import { Button, Callout, Flex, Heading, Text } from '@radix-ui/themes'

/**
 * Shown instead of the app when the library is in IndexedDB but the browser would not open it.
 * Starting anyway would show an empty library and save changes where the next start does not look.
 */
export function LibraryUnavailable() {
  return (
    <Flex direction="column" gap="3" p="4" mx="auto" style={{ maxWidth: 560 }}>
      <Heading as="h1" size="5">
        Your library could not be opened
      </Heading>
      <Callout.Root color="red" role="alert">
        <Callout.Text>
          This browser’s storage did not respond, so the app has not started, to keep from showing an empty
          library or saving changes where they would be lost. Your stories and words are still stored in this
          browser.
        </Callout.Text>
      </Callout.Root>
      <Text as="p" size="2" color="gray">
        Reload the page to try again. If this keeps happening, close the app’s other tabs or windows, or restart the
        browser.
      </Text>
      <Flex>
        <Button onClick={() => window.location.reload()}>Reload</Button>
      </Flex>
    </Flex>
  )
}

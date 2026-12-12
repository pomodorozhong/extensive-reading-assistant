# Vocabulary verification

Use a disposable browser profile so these steps do not overwrite personal stories. Start the app with `npm install` and `npm run dev`, then open the Vite URL. No API key is required. These steps assume the default local asset base `/`.

Saved stories and Vocabulary live in IndexedDB (the `era` database). The app copies them from `localStorage` only when that database does not exist yet, so seeding deletes it first. In the browser developer console, seed three saved stories and reset the disposable Vocabulary collection:

```js
await new Promise((done) => { const req = indexedDB.deleteDatabase('era'); req.onsuccess = req.onerror = req.onblocked = done })
const stories = await (await fetch('/tests/fixtures/vocabulary-stories.json')).json()
localStorage.setItem('era.v1.stories', JSON.stringify(stories))
localStorage.removeItem('era.v1.vocabulary')
location.hash = '#/vocabulary'
location.reload()
```

Later steps change saved stories with this helper, which runs `change` on the stories store and reloads:

```js
async function editStories(change) {
  const db = await new Promise((done) => { const req = indexedDB.open('era'); req.onsuccess = () => done(req.result) })
  const tx = db.transaction('stories', 'readwrite')
  change(tx.objectStore('stories'))
  await new Promise((done) => { tx.oncomplete = done })
  location.reload()
}
```

1. Open Vocabulary from the desktop navigation and the mobile menu. Expect `Cat` under **A1** with a count of one word and `zorblax` under **Unlisted** with a count of one word. Empty sections do not appear. Each word is sorted alphabetically within its section. The explanatory copy identifies CEFR levels as approximate and independent of story and Settings levels.
2. Follow each `Cat` source link. Expect the correct story and the first occurrence of that word to receive focus and scroll into view. Click it to see its saved definition. Mark `Cat` known only in **The Window** and reopen Vocabulary: **The Rug** keeps the entry. Clear the remaining source and expect `Cat` to disappear. Looking up `Cat` again adds it back.
3. Reseed using the console block above. Simulate removal of **The Window** in the disposable profile (the app currently has no story deletion control):

   ```js
   await editStories((stories) => stories.delete('vocabulary-cat-window'))
   ```

   Expect `Cat` to retain both definitions and sentences. **The Window** has a **Story removed** label and no broken source link; **The Rug** still links to its occurrence. Mark `Cat` known only in **The Rug** and reopen Vocabulary: the removed source still keeps `Cat` tracked.
4. Choose × (**Unsave**) on `Cat` in Vocabulary. Expect the entry and its **A1** section to disappear while **Unlisted** remains. All remaining saved stories should mark `cat` known. Reload to confirm it remains cleared. Choose the same action for `zorblax` and expect the section headings and explanatory empty state to disappear.
5. Reseed, then remove all stories with `await editStories((stories) => stories.clear())`. Expect both words with their saved context and **Story removed** labels. Clear them in Vocabulary, reload, and expect the empty state.
6. Reseed and enable **Settings → Debugging → Show CEFR fixture articles in My Stories**. Open **A small garden** in My Stories, tap `garden` and `cat` to save them. Open Vocabulary: expect `garden` with a **Debug fixture** source link and `Cat` with both saved-story and fixture sources. Follow the fixture link to check occurrence focus.
7. Turn the fixture option off and reopen Vocabulary. Expect `garden` to disappear and `Cat` to keep only its saved-story sources. Reload to confirm. Turn fixtures on again: both fixture sources return with their saved definitions.
8. With fixtures on, mark `Cat` known in Vocabulary. Expect it to clear from both saved and fixture stories and stay cleared after toggling off/on. A word marked known while fixtures are hidden affects only saved stories; an unknown fixture source reappears when enabled again.
9. Reseed, then add a disposable story containing an inflection such as `children`, a contraction such as `won’t`, and an unresolved token such as `zorblax`. Mark them unknown and reopen Vocabulary. Expect the inflected and contracted forms to use the same bundled classification rules as story analysis, while the unresolved token remains in **Unlisted**.
10. Reseed, then add a third source with the same definition as **The Window**:

   ```js
   const [first] = await (await fetch('/tests/fixtures/vocabulary-stories.json')).json()
   await editStories((stories) => stories.put({ ...first, id: 'vocabulary-cat-door', title: 'The Door', body: 'A cat stood by the door.' }))
   ```

   Expect **A small animal.** once above the sentences and links for **The Window** and **The Door**. **A pet that purrs.** remains a separate definition with **The Rug** as its source. Follow all three links and confirm their occurrence focus. Missing definitions still show their own unavailable group.

Automated checks: `npm run test:vocabulary`, `npm run test:cefr`, `npm run lint`, and `npm run build`.

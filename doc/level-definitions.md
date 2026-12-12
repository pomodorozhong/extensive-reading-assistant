# Definitions for the reader's level

How the meaning shown for a tapped word is chosen for the CEFR level in Settings, built for [#14](https://github.com/pomodorozhong/extensive-reading-assistant/issues/14) on 2026-12-11. It works offline, with no Gemini call or key.

## What the reader sees

Every definition has a level: the level of the hardest word it uses. For a reader at level L:

- A definition at L or below is shown as it is.
- A harder one gives way to a simpler definition built from WordNet, followed by the exact one: *poodle* at A2 is "A kind of dog. More exactly: an intelligent dog with a heavy curly solid-colored coat that is usually clipped". The simpler part alone can lose the meaning ("A kind of period" for *week*), so the exact definition always follows it.
- When no simpler definition is at L, the easiest one found is shown with a note, such as "(This uses words above A2.)". A harder definition is never shown as if it were at the reader's level.

**A1 readers get A2 definitions.** A1 words alone cannot explain most words: even "a person", "a place", and "something" need A2 words around them to define anything. So definitions are chosen for A2 when Settings is A1.

**Grammar words, learner meanings, and names** (`src/lib/grammar-words.ts`, `data/dictionary/learner-senses.json`, and "A name in this story.") are written with A1 and A2 words, so they are the same at every level. `npm run test:dictionary` checks that each one stays at A2 or below.

**Changing the level.** Each story records the level its saved explanations were looked up for (`explanationLevel`). When Story View or Vocabulary opens with another Settings level, the story's saved explanations are looked up again for the new one, each word as the part of speech it was saved with where the reader tapped it (`explanationParts`; a word saved before that was kept uses its first use in the story); word marks are not touched. This waits for an idle moment, and Vocabulary goes one story at a time, since a story with such older words is tagged first. A1 and A2 give the same definitions, so switching between them looks nothing up. Looking up one new word at the new level does not count as refreshing the story's older explanations: the story keeps its old level until they are all looked up again. A word the dictionary no longer has keeps its explanation, and if the dictionary cannot be loaded (offline before it is cached) everything is kept as it was and tried again next time. Words in Vocabulary whose stories were removed keep the definition they were saved with. A backup carries each story's `explanationLevel` and `explanationParts`; when an import adds definitions to a story that already has some, the story keeps its level only if both sides were looked up for the same definitions level, and otherwise loses it, so all its definitions are looked up again. The Exam tab's definition quiz uses the Settings level too.

## Sources and licences

No new dataset was added; the owner chose to write the app's own learner definitions instead (2026-12-11).

- **Definitions:** [Princeton WordNet 3.0](https://wordnet.princeton.edu/), bundled through the `wordnet` npm package as before. The [WordNet 3.0 licence](https://wordnet.princeton.edu/license-and-commercial-use) allows use and redistribution, including modified copies, provided Princeton's copyright notice and licence text are included. The npm package does not ship that text and the app does not show it yet; this gap predates #14 and is worth closing.
- **Learner definitions:** written for this app (#59 and this issue), in the repository's own licence.
- **Word levels:** the bundled CEFR-J Wordlist 1.5 (A1 to B2) and Octanove Vocabulary Profile C1/C2 1.0, with the attribution and terms in [data/cefr/README.md](../data/cefr/README.md). Only levels derived from them are stored in the dictionary files.

## How the build prepares them

`scripts/build-dictionary.mjs` rates every stored definition with `glossLevel` (`src/lib/definition-level.ts`), the hardest word it uses as classified by the same code as the vocabulary report (`src/lib/cefr.ts`). Grammar words, single letters, names (a capitalized word inside a sentence, not one that starts a sentence or a quotation), and WordNet's usage notes in parentheses ("(of persons)") are not counted, and a word in neither CEFR list counts as harder than C2.

For a definition above A2, the build looks for one simpler definition in the definition's WordNet synset:

- a synonym: "The same as “large”, or close to it.";
- for a noun, the broader word (its hypernym): "A kind of dog.";
- for a verb, the broader verb: "To travel in a certain way."

The easier word must be in the CEFR lists as that part of speech, so the verb *write* is never "pen", which learners know as a noun, and it must be read in that sense: the synset must be a synonym's first sense ("green" is not "park"; a village green is only its second) or a broader word's first or second. The easier word is never the word itself or a form it comes from, even with a spelling change (*accompanied* is never "the same as accompany"). When several synsets share a definition's text, the build uses the one with the entry's part of speech and, among those, the one that has the word (*arm* and *leg* are both "a human limb"). The easiest candidate wins, and a synonym wins a tie. Adjectives' "similar to" links are not used; they proved too loose ("happy" is similar to "bright").

The result is stored beside each entry as `word~`: the definition's level, then the simpler definition's level, form, and word, such as `6|0|n|dog` (levels count from A1 = 0; 6 is outside the lists). An entry with no `word~` uses words outside the lists and has no simpler version, the commonest case. This adds about 94,000 short entries: the dictionary files grow from 11 to 13 MB, the largest to 1.6 MB, still within the service worker's 3 MB precache limit, so they stay available offline as before.

## Coverage

Of about 165,000 definitions, 13,000 use nothing harder than A2 and about 104,000 use a word outside the CEFR lists, mostly technical terms. Over the 1,033 distinct words of the dictionary audit's ten texts and the exam mockup's five articles, looked up in their sentences as Story View does:

| Settings level | At the reader's level | Of which simpler | Above, with a note |
|---|---|---|---|
| A1 and A2 | 557 (54%) | 187 | 472 |
| B1 | 754 (73%) | 154 | 275 |
| B2 | 868 (84%) | 104 | 161 |
| C1 | 883 (85%) | 99 | 146 |

Before this, an A2 reader had a definition at their level for 350 of those words (34%). Four of the words have no entry at any level.

`node scripts/measure-level-coverage.mjs` measures this table (run `node scripts/build-dictionary.mjs` first). Since #14, giving the small word of a phrasal verb its ordinary meaning moved one word at B1 above the level: *up* in "stood up" is now "being or moving higher in position…", the right meaning, where it was the verb "raise". *forward* went from a simpler definition of the verb ("To ship in a certain way") to the adverb's own, "at or to or toward the front", and *fell* in "the leaves fell" from "cause to fall by delivering a blow" to a simpler definition of *fall*.

## Limitations

- **The levels are approximate.** The CEFR lists rate words, not senses, and a definition's level is only its hardest word: a short definition with one hard word counts the same as a long hard one.
- **Simpler definitions are general.** A broader word says what kind of thing a word is, not what makes it different ("A kind of period" for *week*); that is why the exact definition follows it.
- **Some definitions have no simpler version** at a beginner's level, so a third or more of what an A2 reader taps is still marked as above their level. Writing more learner meanings in `data/dictionary/learner-senses.json` is the way to improve it.
- **Per word, not per occurrence.** A story keeps one explanation per word, for the use the reader tapped first; explanations saved before parts of speech were kept are refreshed from the word's first use, which may not be the use the reader tapped.

# Learner meanings for the bundled dictionary

`learner-senses.json` corrects the meaning Story View shows for common words whose first WordNet sense is not the one a learner meets, such as *new* ("not of long duration"), *battery* (a group of guns), and *bank* (sloping land). It was written for [#59](https://github.com/pomodorozhong/extensive-reading-assistant/issues/59) after the [dictionary audit](../../doc/dictionary-audit.md), by reviewing the A1 and A2 words of the bundled CEFR-J list against their WordNet senses, and is the app's own data, not taken from another dataset.

Each key is a word as WordNet spells it (lowercase). Its value is a list of entries, each with a part of speech (`n` noun, `v` verb, `a` adjective, `r` adverb) and either:

- `sense`: the rank of a WordNet sense of that part of speech, counting from 1, as listed in WordNet's index files; or
- `gloss`: a short meaning written for learners, used when no WordNet sense is plain enough or the word is missing from WordNet (*café*, *jeans*).

`node scripts/build-dictionary.mjs` applies the first entry of each word to its ordinary dictionary entry, so it is the meaning shown for that word and its inflected forms. When that entry is not a verb, the word's verb meaning (an entry with `"pos": "v"`, or WordNet's first verb sense) is also stored, so past and *-ing* forms such as *named* still show the verb. A name's entry, such as *Banks* the botanist, is left as it is. The build fails if a `sense` does not exist.

After changing this file, run `npm run audit:dictionary` to see which glosses in the audit sample changed.

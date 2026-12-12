# Dictionary audit for learner lookups

An audit of the meanings Story View shows when a reader taps a word, done for [#59](https://github.com/pomodorozhong/extensive-reading-assistant/issues/59) on 2026-12-11 against `main` at f7acf97. It measures how often the shown gloss is wrong, unhelpful, or missing, lists concrete cases, and ranks fixes. Nothing in the app or its dictionary data was changed. The reviewed sample is in [dictionary-audit-sample.tsv](dictionary-audit-sample.tsv).

## Results after the fixes

Recommended fixes 1 to 5 were built on 2026-12-11 for #59 (fix 6, curated expressions, waits on the open question of how a reader selects one). The audit's sections below describe the dictionary before them.

**The reviewed sample.** `npm run audit:dictionary` looks the 200 tokens up again as Story View now does; every changed gloss was judged again by reading it against its sentence, and `dictionary-audit-sample.tsv` keeps both verdicts (`verdict` and `verdict after`). Bad lookups fell from 62 of 200 (31%) to 3 (1.5%):

| After | Bad of 200 | Share |
|---|---|---|
| The audit (main at f7acf97) | 62 | 31% |
| 1. Learner definitions for about 200 grammar words (`src/lib/grammar-words.ts`) | 25 | 13% |
| 2. Learner meanings for about 300 common words (`data/dictionary/learner-senses.json`) | 11 | 6% |
| 3. Past and *-ing* forms show the verb | 9 | 5% |
| *things* gets the meaning of *thing* | 8 | 4% |
| 4. The part of speech from the sentence | 4 | 2% |
| 5. Characters' names shown as names, and *Manchester* as the English city | 3 | 1.5% |

The three left: *today* in "Max is very busy today" shows the noun ("the present time or age"), because the tagger gives it no part of speech; *deep* in "deep down" is an expression (fix 6); and *alone* in "food production alone" means *only*, a sense the one meaning per word cannot give.

This share is optimistic. The learner meanings and rules were written while looking at this sample and the ten texts it comes from, so the sample no longer measures the dictionary independently.

**A held-out check.** To measure on text nobody had tuned for, 100 tokens were drawn (seeded, 20 per text) from the five articles in the exam workflow mockup (`design/exam-workflow-mockup/`, 853 words written by the designer, not used by the audit or the fixes), looked up as main does and as Story View does after fixes 1 to 5, and judged the same way. The result is in [dictionary-audit-holdout.tsv](dictionary-audit-holdout.tsv):

| | Bad of 100 |
|---|---|
| main at f7acf97 | 27 |
| After fixes 1 to 5 | 7 |

So about 3 in 10 taps were bad and about 1 in 14 are now, close to the audit's estimate of 6%. Of the 7, four were bad on main too (*clouds* as dust, *anyway*, *left* in "left messages", and *involved* in "the experiment involved raising", where the verb's own entry is not found), and three were made worse by the fixes: *Mrs.* was shown as a name, *cry* in "a faint cry" as the verb, and *fleeting* as the verb *fleet*. The first two were fixed afterwards (titles are no longer names, and the sentence can choose the noun *cry*); since that was found by looking at this sample, the 7 is the held-out figure.

**Known limits.** The tagger is sometimes wrong. Across the audit's ten texts, the part of speech gives about 60 words a better meaning and about 18 a worse one (*jumps* as a noun, "eats it fast" as a verb); words in the learner list only take a part of speech the list gives them, which guards the commonest. An *-ing* word with its own adjective entry shows the verb unless the CEFR lists give it as an adjective (*fleeting*). A word a story only capitalizes and uses before a verb can be taken for a name (*English is hard*). All verdicts, before and after, are one reviewer's.

## Summary

- **About 3 in 10 taps show a bad result.** In a random sample of 200 word tokens from the ten bundled texts, 62 (31%) showed a wrong meaning, a misleading part of speech, an unhelpful gloss, or no entry. Leaving out the 55 tokens answered by the hand-written function-word list (all fine), it is 62 of 145 (43%).
- **Common words are worse than hard ones.** Words the CEFR list puts at A1 were bad 46% of the time (46 of 101), words above A1 33% (15 of 45). The words a beginner taps most, such as *new*, *old*, *take*, *make*, *too*, *very*, *can*, and *me*, get the rarest-sounding glosses.
- **Grammar words are the largest single group.** Across all 1,688 tokens, 134 (8%) have no entry at all, nearly all of them pronouns, prepositions, and conjunctions (*my*, *for*, *that*, *with*, *than*, *when*), and another 75 (4%) are grammar words with an absurd gloss (*his* is "an expression of greeting", *can* and *could* are "preserve in a can or tin", *me* is "a state in New England").
- **One gloss per spelling ignores the part of speech.** 61 of 149 inflected verbs (41%) got a noun or adjective gloss, because `-ed` words often have their own WordNet adjective entry and `-s`/`-ing` words fall back to whichever of the noun or verb is more frequent overall. Some still convey the meaning (*watching*: "the act of observing"); many do not (*hides*: "the dressed skin of an animal", *barks*: "tough protective covering of the woody stems").
- **Names get unrelated entries.** In the starter stories, *Max* is "street names for gamma hydroxybutyrate", *Sam* "a guided missile fired from land or ship", *Bruno* "German pope from 1049 to 1054", *Leo* an astrology sign, and *Manchester*, in a letter from Manchester, England, is "largest city in New Hampshire".
- **Expressions are rare but real.** About 1 token in 140 starts a multi-word expression whose meaning the single words miss (*look forward to*, *deep down*, *pick up*, *look after*, *a little*). WordNet's own first sense for these units is often wrong too, so looking them up as a unit only helps with a curated list.

## Method

**Corpus.** The four reviewed starter stories (A1 to B2, generated by Gemini, `src/lib/starter-stories.ts`) and the six debugging fixture articles (A1 to C2, hand-written, `src/lib/debug-fixtures.ts`): 1,688 word tokens, 764 distinct words. These are the only story texts in the repository; no new stories were generated, so nothing here needed an API key. Generated stories at other topics will differ, but the causes found below are structural, not topic-specific.

**Lookup.** Every word token was looked up exactly as Story View does: `lookupDefinition(key, …, { mayBeName })` from `src/lib/dictionary.ts`, with `mayBeName` false when the story ever writes the word in lowercase, against the shards that `node scripts/build-dictionary.mjs` writes to `public/dictionary/`. The Exam tab's definition quiz uses the same function with `mayBeName: false`, so its questions and wrong answers inherit the same glosses.

**Context.** Each token was tagged with [compromise](https://github.com/spencermountain/compromise) (already a dependency) to get its part of speech in the sentence, and each shown gloss was traced back to the WordNet lemma, part of speech, and sense rank it came from.

**Sample.** 20 tokens drawn at random (seeded, so it can be redrawn) from each of the ten texts: 200 tokens, 40 at each of A1 to B2 and 20 at C1 and C2. Sampling tokens rather than distinct words weights common words by how often a reader meets them. Each token was judged by reading the gloss against its sentence:

| Verdict | Meaning | Count |
|---|---|---|
| OK | The gloss explains the word as used here, even if worded for another part of speech (*red*: "red color or pigment") | 138 |
| W, wrong meaning | A real sense of the word, but not this one (*new*: "not of long duration") | 25 |
| P, wrong part of speech | The other part of speech, and the meaning does not carry over (*hides*: "the dressed skin of an animal") | 10 |
| U, unhelpful | Technically right but tells a learner nothing (*is*: "have the quality of being") | 9 |
| M, missing | "No dictionary entry for this word." | 17 |
| E, expression | The word is part of an expression whose meaning differs (*deep* in "deep down") | 1 |

The judgements are one reviewer's; borderline cases were marked OK, so the rates are, if anything, low. Corpus-wide counts (missing entries, grammar-word glosses, part-of-speech mismatches, expressions) are exact counts over all 1,688 tokens, not estimates from the sample.

### Rates by group

| Group | Tokens | Bad | Share |
|---|---|---|---|
| All sampled tokens | 200 | 62 | 31% |
| Not answered by the function-word list | 145 | 62 | 43% |
| Content words in context (noun, verb, adjective, adverb) | 120 | 36 | 30% |
| Grammar words and other tokens | 80 | 26 | 33% |
| CEFR A1 words (excluding the function-word list) | 101 | 46 | 46% |
| Words above A1 | 45 | 15 | 33% |
| A1 texts | 40 | 10 | 25% |
| A2 texts | 40 | 15 | 38% |
| B1 texts | 40 | 13 | 33% |
| B2 texts | 40 | 12 | 30% |
| C1 and C2 texts | 40 | 12 | 30% |

## Problems found

Ranked by how many taps they affect.

### 1. Grammar words: missing or absurd

The hand-written `FUNCTION_WORDS` list in `src/lib/dictionary.ts` covers 18 words (articles, *and*, *or*, *but*, *of*, *to*, *in*, *on*, *at*, and subject pronouns). WordNet has no prepositions, pronouns, determiners, or conjunctions, so every other grammar word either has no entry or reaches an unrelated noun or verb through the plural and lemma fallbacks. Of 98 common grammar words checked one by one, 33 have no entry and about 20 get a wrong one:

| Word | Shown gloss | Why |
|---|---|---|
| *his* | an expression of greeting | `-s` stripped to *hi* |
| *can*, *could* | preserve in a can or tin | verb *can* |
| *will*, *would* | the capability of conscious choice and decision and intention | noun *will* |
| *may* | thorny Eurasian shrub of small tree having dense clusters of white to scarlet flowers | hawthorn |
| *might* | physical strength | noun *might* |
| *must* | a necessary or essential thing | noun *must* |
| *me* | a state in New England | Maine's abbreviation |
| *us* | North American republic containing 50 states | the USA |
| *who* | a United Nations agency to coordinate international health activities | WHO |
| *by* | so as to pass a given point | adverb *by* |
| *about* | (of quantities) imprecise but fairly close to correct | adverb *about* |
| *while* | a period of indeterminate length | noun *while* |
| *very* | precisely as stated | adjective *very* ("the very man") |
| *please* | give pleasure to or be pleasing to | verb *please* |
| *out* | not allowed to continue to bat or run | cricket and baseball |
| *is*, *was*, *been*, *be* | have the quality of being | right but empty; "Have you ever been there?" means *visited* |
| *do*, *does* | engage in | right but empty |
| *its*, *it's* | A thing or animal already mentioned. | `-s` stripped to *it*; loses the possessive |

No entry: *my*, *your*, *her*, *our*, *their*, *him*, *them*, *this*, *that*, *these*, *those*, *with*, *for*, *from*, *into*, *than*, *if*, *what*, *which*, *when*, *where*, *how*, *because*, *during*, *without*, *toward*, *among*, *nor*, *should*, *shall*, and contractions such as *isn't*, *don't*, *can't*, *won't*, *I'm*.

In the corpus these account for 128 of the 134 missing tokens (the other six are *smartphone*, *app*, and the names *Elena* and *Marco*) and all 75 absurd grammar-word tokens: 12% of everything a reader can tap. A1 and A2 readers tap them most, since they are the words those readers are still learning.

### 2. Everyday words get a rare or technical sense

The build keeps, for each spelling, the first sense of whichever part of speech has the most tagged uses (`scripts/build-dictionary.mjs`). WordNet's first sense is usually the most frequent in its 1990s American corpus, which is often not the sense a learner meets. Examples from the sample, each in its sentence:

| Word | Sentence | Shown gloss | Wanted |
|---|---|---|---|
| *new* | Our town had a **new** place … | not of long duration | not existing before |
| *old* | I am seventeen years **old**. | having lived for a relatively long time | of a stated age |
| *made* | I **made** a delicious tomato sauce … | engage in | create, cook |
| *take* | We **take** water and some food. | carry out | carry with you |
| *too* | I am seventeen, **too**. | to a degree exceeding normal or proper limits | also |
| *now* | Max knows his name **now**. | in the historical present | at this time |
| *things* | many interesting **things** to see | any movable possession (especially articles of clothing) | objects, places, events |
| *heart* | his **heart** beating fast | the locus of feelings and intuitions | the organ |
| *battery* | its **battery** fading … | group of guns or missile launchers | a phone battery |
| *station* | a garden near the **station** | a facility equipped with special equipment and personnel | a train station |
| *local* | our **local** garden | relating to … the administration of a city or town | nearby |
| *miss* | I don't **miss** the glitches | fail to perceive or to catch | feel sad about not having |
| *justified* | the project **justified** the expense | having words so spaced that lines have straight even margins | showed to be reasonable |
| *labour* | distribution of **labour** | a social class comprising those who do manual labor | work |
| *There* | **There** is a garden near my home. | in or at that place | (existential *there*) |

Wrong meanings are 25 of the 200 sampled tokens (13%); 16 of them are content words like these, and the other 9 are grammar words from problem 1. Part-of-speech tagging fixes almost none of them: the wrong sense is the right part of speech.

### 3. Wrong part of speech

Across the corpus, 195 of 954 content-word tokens (20%) were shown a gloss from a different part of speech than the one compromise tagged in context (some of those are tagger errors, such as *garden* in "community garden"). By distinct word, 140 of 657 content words get the wrong part of speech most of the times they appear. The worst subgroup is inflected verbs: 61 of 149 (41%) got a noun or adjective gloss.

| Word | Sentence | Shown gloss |
|---|---|---|
| *hides* | He **hides** under the chair. | the dressed skin of an animal |
| *barks* | Max jumps and **barks**. | tough protective covering of the woody stems and roots of trees |
| *want* | What do you **want**? | a state of extreme poverty |
| *name* | His **name** is Max. | assign a specified (usually proper) proper name to |
| *project* | finishing his history **project** | communicate vividly |
| *plants* | water the **plants** in the evening | put or set (seeds, seedlings, or plants) into the ground |
| *break* | then had a **break** | terminate |
| *address* | your email **address** | speak to |
| *needs* | the committee therefore **needs** to examine | in such a manner as could not be otherwise |
| *slid* | Another book **slid** off the shelf | a small flat rectangular piece of glass on which specimens can be mounted |

Because Story View saves one explanation per word per story (`story.explanations[key]`), a word used as both noun and verb in one story can only ever show one gloss, whatever the fix.

### 4. Names

When a capitalized word is only ever capitalized in the story, `mayBeName` lets a name's entry win, and WordNet's names are encyclopedia entries. All six personal names in the starter stories got either a wrong entry (*Max*, *Sam*, *Bruno*, *Leo*) or none (*Elena*, *Marco*). Place names are mixed: *London*, *England*, and *Italy* are right, *Manchester* is the New Hampshire city. Twenty tokens in the corpus are names; few readers tap them, but a wrong one is jarring, and the Exam tab skips capitalized words, so only Story View shows them.

### 5. Multi-word expressions

Matching every two- and three-word WordNet entry against the corpus (first word lemmatized) found 43 hits. About 14 are expressions whose meaning the single words miss and a learner would want explained as a unit: *a little* ("a little scared"), *look forward (to)*, *stand up*, *pick up* (twice), *look after*, *deep down*, *come back*, *thank you*, *feel like*, *cling to*, *free time*, *pen pal*, *go for (a walk)*. The rest are coincidences (*take water*, *walk in*, *stand in*, *set in*, *to that*) or plain compositional phrases (*small town*, *tomato sauce*). That is roughly one real expression per 120 to 140 tokens, or two to four per starter story.

WordNet's first sense for the unit is often wrong too: *look at* is "take into consideration for exemplifying purposes", *come back* "be restored", *live in* "live in the house where one works", *pay for* "have as a guest", *go to* "be present at (meetings, church services, university)". Looking expressions up automatically from WordNet would replace one wrong gloss with another about half the time.

### 6. Missing modern words

*smartphone* and *app* have no entry (WordNet 3.0 is from 2006). Only 2 tokens here, but generated stories about modern life will hit more (*email* is present; *online*, *website*, and *selfie* are worth checking in the follow-up).

## Recommended fixes

Ranked by problems fixed per unit of work. Shares are of the 62 bad results in the sample.

1. **Write learner glosses for about 120 grammar words** (pronouns, possessives, determiners, prepositions, conjunctions, modals, *be*, *do*, *have*, and common contractions), extending `FUNCTION_WORDS`, and look them up before any plural or lemma fallback so *his* never becomes *hi*. Fixes all 17 missing, 9 wrong, and 8 unhelpful results (34 of 62, 55%), and 12% of all corpus tokens. Small, offline, no new data license.
2. **Add a curated override list of learner senses for the most common content words**: the A1 and A2 words of the bundled CEFR list whose WordNet first sense is not the everyday one, starting with the words in problem 2. Store the override as a small JSON file applied by `scripts/build-dictionary.mjs`, each entry choosing a WordNet sense (by part of speech and rank) or giving a short custom gloss. Fixes about 13 of the 16 wrong-meaning results that are not grammar words (about 20% of the 62). The work is reviewing roughly 1,500 A1 and A2 words, which can be narrowed to those with more than one sense and a non-everyday first gloss.
3. **Stop `-ed` and `-ing` forms from reaching adjective and noun entries when the base verb exists**, for example by trying the base verb's entry first when the surface form's only entry is a participial adjective or a gerund noun. Fixes many of the 61 inflected-verb cases without tagging; it can be checked against the existing `test:dictionary` cases.
4. **Pick the part of speech from the sentence.** compromise is already bundled for the vocabulary report, so tagging the tapped token is cheap; the shards would store one gloss per part of speech instead of one per word (roughly doubling their 10 MB). Fixes about 7 of the 10 wrong-part-of-speech results and some of the 61 above. It changes what a saved explanation means, because Story View and Vocabulary key explanations by word: see the open question below.
5. **Treat names as names.** When compromise tags a capitalized token as a person, or a capitalized-only word's sole entry is a name, show "A name." (or "A person's name in this story.") instead of WordNet's entry. Fixes the six personal names and *Manchester*; small.
6. **Look up a short curated list of expressions as a unit**, about 100 common phrasal verbs and fixed phrases, each with a written gloss, matched when the reader taps any of its words, rather than every WordNet multi-word entry. Fixes the 14 expression cases and the *a little* type of wrong result. It needs a UI decision: how the reader sees and selects an expression.
7. **Context-aware online explanations** (a Gemini call with the sentence) would fix nearly everything above but needs a key and the network; per #59, decide on it only after 1 to 6, as an option.

Fixes 1, 2, 3, and 5 together would remove an estimated 50 of the 62 bad results (from 31% of sampled taps to roughly 6%), all offline. The reviewed sample (`dictionary-audit-sample.tsv`) can become the `test:dictionary` fixture #59 asks for, so the before and after share is measured on the same set.

## Open questions

- **Explanations per word or per occurrence?** Story View saves one explanation per word per story, and Vocabulary groups sources by word. Fix 4 (and any context-aware lookup) gives the same word different glosses in different sentences. Options: (a) keep one per word, chosen from the first occurrence the reader taps (simplest, no storage change); (b) save the explanation per token position, like `tokenIndex` in Vocabulary sources (accurate, but a storage change best done with the IndexedDB move in #60). Recommendation: (a) now, (b) with #60.
- **How does a reader select an expression?** Options: (a) tapping any word of a known expression shows the expression's gloss with the expression underlined, and the word's own gloss below it; (b) a long-press or drag to select several words. Recommendation: (a), since it needs no new gesture and works with the curated list.
- **Who writes the learner glosses?** Fixes 1, 2, and 6 need short, reviewed English glosses. They could be drafted with Gemini and reviewed by the owner, or taken from a dataset with a suitable license, which is the same choice #14 needs.

## Reproducing

The numbers come from a throwaway script that imports `src/lib/dictionary.ts`, `src/lib/tokenize.ts`, the starter stories, and the fixtures, looks up every token, tags it with compromise, and traces each gloss to its WordNet sense in `node_modules/wordnet/db`. The sample uses a seeded random draw (seed 59, mulberry32), 20 tokens per text. The script was not committed; the follow-up PR for #59 can add a version of it as `scripts/audit-dictionary.mjs` to report the before and after share.

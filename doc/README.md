# Project documentation

- [MVP specification](mvp-spec-v0.2.md): scope, user stories, generation behavior, and current routes.
- [Features](features.md): detailed behavior of reading, lookup, Vocabulary, story choices, the level check, Settings, and offline use.
- [Development](development.md): running locally, tests, the loopback-only Gemini fixture, Content Security Policy, and GitHub Pages deployment.
- [Generation choices](features.md#choose-a-story): defaults, supported model, advisory word targets, and responsive layout.
- [Generation verification](development.md#verify-generation-without-a-live-api): mocked tests and the loopback-only browser fixture.
- [CEFR vocabulary validation](cefr-vocabulary-validation.md): implementation, flowcharts, and coverage audit.
- [Vocabulary verification](vocabulary-verification.md): disposable fixtures and persistence checks.
- [Definitions for the reader's level](level-definitions.md): how definitions are chosen for the Settings CEFR level, the simpler definitions built from WordNet, sources, coverage, and limitations (#14, 2026-12).
- [Dictionary audit](dictionary-audit.md): how often lookups show a wrong, unhelpful, or missing meaning, with examples, ranked fixes, and the results of fixes 1 to 5 (#59, 2026-12).
- [Bundled CEFR vocabulary](../data/cefr/README.md): source attribution, calculation, and limitations.

## Design mockups

Proposed designs that are not implemented yet.

- [Exam workflow](design/exam-workflow-mockup/README.md): interactive prototype of reading comprehension and vocabulary exams, from the designer 啟平, 2026-10. Ignore its Vocabulary screen, the Dictionary page.
- [美幸's mockups](design/miyuki-mockups/README.md): interactive prototypes from the designer 美幸. The 2026-12 one is the reference for the app's look on every screen but New Story, with a Quiz card beside the story; the 2026-11 one, which Story View was built from, is kept for reference.

## Archive

Superseded material kept for reference only; it does not describe the current app.

- [UI design references](archive/ui-design-reference/README.md): 2025-03-02 desktop mockups, superseded by later designs.

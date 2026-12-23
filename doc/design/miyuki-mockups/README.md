# Mockups from 美幸

Interactive prototypes from the designer, 美幸. The newest one is the design reference; the older one is kept because Story View was built from it.

To try one, download its file and open it in a browser. Neither needs a Gemini key: story generation and the API key setup are simulated, every story shows the same sample text, and saved stories, history, and words are kept in `localStorage` under `tw-` keys. Both share those keys, so try them in separate browser profiles or clear the site's storage between them.

## 2026-12: current reference

[`2026-12-prototype.html`](2026-12-prototype.html), received on 2026-12-14. It replaces the 2026-11 mockup as the reference for the app's look. The app has its look (colours, fonts, rounded panels and tags, the header, and the highlighter mark on saved words); the page layouts and new features below are not implemented yet.

### Ignore: New Story

Ignore the **New Story** home screen (the topic search bar, the level, length, text type, and format menus, the topic cards, and **How it works**). The app's current home screen stays as it is.

### Main design references

- **The look.** A calm green and grey palette: the page background `#F9FAF9`, borders `#E1E5E3`, text `#1A201E`, and a green accent `#1E6A57` for main buttons and the current page. Headings and story text use the serif Literata, everything else Instrument Sans. Panels are white with rounded corners, and story settings show as rounded tags (the level tag is light green).
- **The header.** **Extensive Reading** on the left; **New Story**, **My Stories**, **Vocabulary**, and **Settings** on the right, with a green line under the current page. On phones the links move into a menu behind a ☰ button.
- **Story View.** A thin reading progress line at the top; the reading toolbar (**A−**, **A+**, a font menu, **Save story**); tags for the level, text type, reading time, and word count; and a large serif title. A tapped word gets a light green highlighter mark instead of a dotted underline. After the story, a **Next story** card offers **Read another story** with the same settings, or **Change settings** to pick a new topic, level, length, type, and format as rows of pill buttons, marking each one changed.
- **The Vocabulary and Quiz cards beside the story.** The **Vocabulary** card keeps the Reading and Review mode switch. Below it, a **Quiz** card quizzes the reader on the words tapped in this story: "What does *word* mean?" with three meanings to choose from, then a score and **Try again**. The quiz uses the dictionary's meanings, so it needs no Gemini call.
- **The Vocabulary page.** Saved words as cards in two columns, each with its meaning and an **Unsave** button, and a **Quiz my words (N)** button that runs the same quiz over every saved word.
- **My Stories.** Saved stories in a grid of cards showing their tags, and a **History** row below with every story generated recently, including ones never saved, in one horizontal scroll area.
- **Settings.** One white card with the AI provider (Google Gemini), the API key, and **Save and continue**, under a **← Back to New Story** link.

### Differences from the current app

- The app's Story View has an **Exam** button in the Vocabulary card and the bottom bar, which opens fill-in-the-blank questions on the story's words; the prototype has the Quiz card instead, which asks for meanings.
- The app has an **Exam** tab in the header that quizzes word meanings from past stories or Vocabulary; the prototype has no Exam tab, and its Vocabulary page has **Quiz my words** instead.
- My Stories, Vocabulary, and Settings have the mockup's colours and fonts but keep the app's earlier layouts.
- The app has no **Next story** card; the prototype's **Save story** button is not part of the app.
- My Stories lists only saved stories; generated stories that were never saved are not kept.
- The prototype's level check asks six multiple-choice questions about short passages, as in the 2026-11 mockup; the app's check asks which words the reader knows.

## Earlier: 2026-11

[`2026-11-prototype.html`](2026-11-prototype.html), received on 2026-11-13. Replaced by the 2026-12 mockup. Story View follows its reader page: the reading toolbar, tapping to save words, Reading and Review modes, and its look.

### Stale: New Story

Ignore the **New Story** home screen and its **Advanced options** dialog. The team has already iterated on New Story over several rounds in the design meeting of the week of 2026-11-09, so the app's current home screen supersedes this one.

### Main design references

- **Story View reading tools.** The toolbar above the story: **A−** and **A+** to change the text size, a font menu (Serif, Sans, Monospace), and **Save story**. Beside the story, the **Vocabulary** panel has two modes, switched by a toggle: **Reading mode** keeps the meanings of the collected words hidden, and **Review mode** shows them. On phones, a bar at the bottom shows reading progress and a **Review words** button that switches the mode.
- **The "Which level should I choose?" dialog.** Opened from **How can I choose?** next to the vocabulary level. Use its layout for the level introductions: the six levels A1–C2 in a two-column list, each with a one-line description, followed by a tip ("If you keep stopping to look up words, try a lower level") and the entry to the level check.
- **The story list in My Stories.** Saved stories sit in a grid, and a **History** row below lists every story generated recently, including ones never saved, in one horizontal scroll area with cards that snap into place.

### Differences from the current app

- The app's Story View adds an **Exam** button to the Vocabulary card and the bottom bar, and in Review mode a tap also shows the word's meaning. The prototype's **Save story** button is not part of the app.
- Only Story View follows the prototype's layout. The app's colours and fonts come from the 2026-12 mockup.
- My Stories lists only saved stories; generated stories that were never saved are not kept.
- The app's reading level check asks which words the reader knows. The prototype's check asks six multiple-choice questions about short passages instead.

# Extensive Reading Assistant

Read stories written at your level, and look up only the words you need.

Extensive reading means reading lots of easy, enjoyable text. This web app helps with that. Pick your level (A1–C2 on the CEFR scale), and it writes a story for you with Google's Gemini. If you meet an unfamiliar word, tap it to see a short definition right below the line, then keep reading.

## What you can do

- **Generate a story at your level.** Type a topic or pick a ready-made idea, then generate. Chips under the topic bar set the level, the reading length (2, 5, 10, or 15 minutes, starting at 2), and the text type (a fable, a diary, a news report, an opinion essay, and more); **Options** holds a tone, a point of view, and the model.
- **Go straight to the next one.** The bar at the end of each story makes a different story on the same topic and settings in one click, or changes them first.
- **Read without a key.** Four reviewed starter stories, one per level from A1 to B2, wait in My Stories, so you can try the reader before adding a Gemini key.
- **Look up words as you read.** Tap a word to see its meaning. Definitions come from [Princeton WordNet](https://wordnet.princeton.edu/), which is bundled with the app, so they are not made up by the AI.
- **Keep track of new words.** Tap a word to save it; switch on **Review mode** beside the story to see the meanings of the words you saved. The **Vocabulary** page collects these words from all your stories, grouped by level, with the sentence where you met each one. Mark a word as known once you've learned it.
- **Check what you understood.** When you finish a story, fill in the blanks in a few sentences from it, with no API key needed, or skip it. With a Gemini key you can also answer questions about the story. The **Exam** tab quizzes you on word meanings from your stories or your Vocabulary, with no API key needed.
- **Find your level.** Not sure where to start? The reading level check asks which words you know and suggests a level.
- **Read offline.** Install the app on your phone or computer, and saved stories work without an internet connection.

## Get started

1. Open the app. On New Story, **How it works** opens a short guide.
2. Get a free [Gemini API key](https://aistudio.google.com/apikey) from Google AI Studio and paste it in **Settings**.
3. Go to **New Story**, type a topic or pick an idea, and select **Generate Story**. Change your level with the level chip under the topic bar.

You need an internet connection to generate a story, but not to read one.

## Your data stays on your device

There is no account and no server. Your stories, word lists, and settings are saved in your browser only. They don't sync between devices, and clearing your browser data deletes them. To keep a copy or move them to another browser, device, or the installed app, use **Export backup** and **Import backup** in Settings; the file never includes your API key.

Your API key is sent only to Google's Gemini API, and only when you generate a story. Use a key made just for this app, and set a spending limit in Google Cloud to be safe. If you'd rather not store the key, turn off **Remember key on this device** in Settings.

## Learn more

- [Features](doc/features.md): how every part of the app works, in detail.
- [Development](doc/development.md): run the app locally, run the tests, and deploy to GitHub Pages.
- [Documentation index](doc/README.md): the product spec, implementation notes, and verification guides.

## License

The code is under the [MIT License](LICENSE). The bundled CEFR vocabulary data has its own terms, including CC BY-SA 4.0. See [data/cefr/README.md](data/cefr/README.md).

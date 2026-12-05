# Skola's principles

Skola rethinks flashcards around one idea: **most forgetting is bad card design, not bad memory.** Other apps perfect the scheduler and leave the card to the learner. Skola treats the card as the thing to get right, and helps at the moment it matters: while writing, while recalling, and above all when failing.

The north star is Piotr Wozniak's [Twenty rules of formulating knowledge](https://www.supermemo.com/en/blog/twenty-rules-of-formulating-knowledge).

## Humble

Skola enforces good practice without preaching.

- **It nudges and never blocks.** A suggestion is one quiet line of plain text with one action. It can always be ignored.
- **It speaks when it has a reason.** That means a long answer, a list, a third miss, or two cards that look alike. It stays silent otherwise.
- **It makes the right thing the easy thing.** Splitting a card takes one keystroke. Explaining why to split takes nothing.
- **It has no streaks, points or confetti.** Good learning is its own reward.
- **It cites no rules in the UI.** "Long answers are hard to keep" is enough. "Rule 4" is not needed.

## The rules, and where Skola stands

| #   | Rule                                   | Already in Skola                                | Where Skola could nudge                                                                                               |
| --- | -------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| 1   | Do not learn what you don't understand | —                                               | A card missed several times may not be understood. Offer to rewrite it, add an example, or retire it.                 |
| 2   | Learn before you memorize              | Follow-up cards (`parentId`)                    | Capture from a source text (a paragraph, a chapter). Cards are cut from it and linked back.                           |
| 3   | Build upon the basics                  | Follow-up cards grow from a parent              | Show new cards after the cards they extend, never before.                                                             |
| 4   | Minimum information                    | **Split**; one typed answer                     | While writing: "Long answers are hard to keep. Split?"                                                                |
| 5   | Cloze deletion                         | —                                               | Select words and press one key to hide them; that makes one card per deletion.                                        |
| 6   | Use imagery                            | Images in Markdown                              | —                                                                                                                     |
| 7   | Mnemonics                              | **Mistake notes** (a place to record a hook)    | After a repeated miss, prompt for a hook in that same note.                                                           |
| 8   | Graphic deletion                       | —                                               | Mask regions on an image; each mask becomes a card. Later.                                                            |
| 9   | Avoid sets                             | —                                               | Detect list answers: "Lists are hard to remember. One card per item?"                                                 |
| 10  | Avoid enumerations                     | —                                               | Offer overlapping clozes for ordered lists.                                                                           |
| 11  | Combat interference                    | **Similarity** (`similarity.ts`), mistake notes | While writing, show the closest existing card. When a wrong answer matches another card, offer to sharpen both.       |
| 12  | Optimize wording                       | Edit the prompt during review                   | — (rules 4 and 1 cover it)                                                                                            |
| 13  | Refer to other memories                | Follow-up links                                 | —                                                                                                                     |
| 14  | Personalize, give examples             | —                                               | Part of the reformulation offer under rule 1                                                                          |
| 15  | Emotional states                       | —                                               | —                                                                                                                     |
| 16  | Context cues                           | Tags                                            | **Show the card's tags above the prompt during review.** Today they are hidden there.                                 |
| 17  | Redundancy is fine                     | Follow-up cards                                 | Offer a reverse card for definitions and vocabulary                                                                   |
| 18  | Provide sources                        | —                                               | An optional source on each card, kept apart from the answer                                                           |
| 19  | Date stamping                          | Every event is timestamped                      | Show "written in March 2024" on old cards about volatile facts                                                        |
| 20  | Prioritize                             | Retire; pinned tags                             | When more is due than can be done, show the most important cards first, and suggest retiring cards that keep failing. |

## Next steps, in order

1. ~~**Failure turns into reformulation (rules 1, 11, 14, 20).**~~ Done: a card missed on 3 study days since it was last reworded gets an offer to reword, split or retire it, right after the mistake note (`isStruggling` in `core/project.ts`).
2. ~~**Writing hints (rules 4, 9, 11).**~~ Done, off by default (Settings → Review): under the capture form, one hint at a time for a close existing card, two questions in one prompt, a list, or a long answer (`src/lib/hints.ts`). No one-key actions yet.
3. **Context on the review card (rule 16).** Show the card's tags above the prompt.
4. **Cloze (rules 5, 10).** Select words and hide them with one key.
5. **Source and date (rules 18, 19).** Add an optional source line, and show how old a card is.

## A model that judges and never writes

Gemini, asked through the sync server (`src/lib/server/model.ts`, `src/lib/model.ts`), judges four things, each answered in one quiet line or not at all:

- **Does the typed answer mean the same?** After revealing, a line says "Same meaning, in other words.", names what is missing, or says "Not what the card says." Code tests the model's verdict against the text and words a doubtful one as a doubt. It never grades; you still do. This replaced the word-by-word diff.
- **What may trouble the card being written?** A yes-or-no prompt, or a definition worth a card the other way round (rule 17), after the hints that can be told for certain. Whether other answers would fit a prompt is left to the misses: judged while writing, the model flagged nearly every card.
- **Why does a struggling card keep slipping?** Mixed up with another card, a prompt your answers also fit, only part of it each time, or not understood yet (rules 1, 4, 11).
- **Which of your tags fit a card?** In the background, cards are looked at in batches against the tags you already use. It never makes up a tag, and it never tags a card by itself: what it finds waits as one line above the cards, "Add `biologie/zelle` to 14 cards", which you add (all, or with some cards unticked) or dismiss. Suggestions and dismissals travel in the event log, so a dismissal on one device holds on every device (`src/lib/autotag.ts`). Auto-applying the sure ones may come later.

It also marks old cards whose answer is a figure that dates, with the month they were written (rule 19).

Without a sync server that has a Gemini key (`GEMINI_API_KEY`), Skola says nothing extra. Apple's on-device language model was tried first and removed: it refused many harmless medical cards (antidotes, doses, overdoses) and judged too poorly. Embeddings from macOS (`src-tauri/swift/Embedding.swift`), which only find similar cards, stay.

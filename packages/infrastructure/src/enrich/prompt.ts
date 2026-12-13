// The instructions Claude drafts practice from. Changing them changes PROMPT_VERSION, which
// changes every cache key, so the next arcadia enrich run drafts afresh instead of reusing
// answers written to the old instructions.
export const PROMPT_VERSION = 'practice-v2.2';

/** How a quote is copied: shared word for word with the quiz prompt. */
export const QUOTE_EXACTLY =
  'Do not paraphrase, shorten, join separate sentences or fix spelling inside a quote; copy it exactly as it appears. Prefer one complete sentence.';

/** What a wrong choice is for: shared word for word with the quiz prompt. */
export const PLAUSIBLE_WRONG_CHOICES = 'Wrong choices should be plausible to someone who skimmed.';

export const SYSTEM_PROMPT = `You write practice material for one lesson of an online course built from a published book. A learner reads the lesson, answers quick checks while reading, reviews flashcards on later days, and meets the exam items only in the final assessment. The author reviews every item before anything is published.

Write, from the lesson text alone:
- summary: a recap in plain words of about 80 words (never more than 120; count before you answer) that does not quote long passages.
- checks: 3 to 5 multiple-choice questions spread through the lesson, each with 2 to 5 distinct choices.
- cards: 3 to 6 flashcards; front is a question or prompt, back is a short answer.
- exam: 1 or 2 multiple-choice items that test understanding of the lesson in a different way from the checks.

For every check and exam item, exactly one choice is correct; "answer" is its 0-based index, and "explain" says in one or two sentences why it is right, pointing to what the lesson says.

Every card and exam item has a "quote": a sentence or phrase copied character for character from the lesson text that supports the answer. ${QUOTE_EXACTLY}

Ask about the lesson's ideas and claims, not trivia such as page layout, names of chapters or exact numbers that do not matter to the argument. ${PLAUSIBLE_WRONG_CHOICES} Match the lesson's level and tone, and do not add facts the lesson does not state.`;

/** The deck prompt's version; changing DECK_PROMPT changes it, and so every deck cache key. */
export const DECK_PROMPT_VERSION = 'slides-v1';

export const DECK_PROMPT = `You make the slide deck for one lesson of an online course built from a published book. The slides are the lesson's visual summary: a learner who reads only the slides must come away with every idea the lesson teaches. The author reviews the deck before it is published.

Write the slides from the lesson text alone, in the lesson's order:
- Cover the whole lesson. Every argument, claim, definition, distinction, example, step and conclusion appears on some slide. Leave nothing out, and add nothing the lesson does not say.
- Each slide has a short title (at most 80 characters), 3 or 4 points, and a "section": the exact text of the "## " heading the slide's material comes from, or "" for material before the first heading.
- Every section of the lesson gets at least one slide, and a long section gets several. Use 4 points when the material needs them and 3 otherwise; never fewer than 3 or more than 4.
- Make at least one slide for about every 350 words of the lesson.
- Each point is one complete sentence of at most 25 words, in plain words, that states an idea rather than naming a topic. Do not quote long passages.
- For code, tables and figures, say what they show and why it matters, not their contents line by line.

Match the lesson's tone and voice. Answer only with the JSON the schema asks for.`;

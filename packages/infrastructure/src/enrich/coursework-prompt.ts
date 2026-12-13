// The instructions Claude drafts a course's coursework from (arcadia coursework): first an
// outline of weekly units with one assignment brief each, then each unit's quiz in full. Each
// prompt states the exact rules its policy checks afterwards (OutlinePolicy, QuizPolicy), taking
// the numbers from the policies themselves, so a draft the model believes is right is one the
// policy accepts. Changing a prompt changes its version, and so every cache key.
import {
  CHOICES,
  MAX_LENGTH_TELL_SHARE,
  MAX_QUESTIONS,
  MAX_QUIZ_HOURS,
  MAX_SCENARIO_WORDS,
  MAX_UNITS,
  MIN_QUESTIONS,
  MIN_QUIZ_HOURS,
  MIN_QUOTE_WORDS,
  MIN_UNITS,
} from '@arcadia/domain';
import { PLAUSIBLE_WRONG_CHOICES, QUOTE_EXACTLY } from './prompt';

const n = String;

export const OUTLINE_PROMPT_VERSION = 'outline-v3';

export const OUTLINE_PROMPT = `You plan the coursework for an online course built from a published book. Learners read the book's lessons in order, answer quick checks and review flashcards; the coursework adds one graded quiz a week, marked the moment the learner submits it. The author reviews and edits your outline. A second step then drafts each unit's quiz in full from the brief you write, reading only that unit's lessons.

The message holds the book inside <lesson title="<book slug>">: its chapters as "## " headings, in order, and under each heading the chapter's lessons, one per line, as "- <lesson id>: <lesson title> — <summary>". Every lesson id begins with the book slug and a slash.

Write the outline:
- units: ${n(MIN_UNITS)} to ${n(MAX_UNITS)} weekly units, numbered by "week" 1, 2, 3 and so on. Group whole chapters, in the book's order, so that each unit is roughly the same amount of reading (count lessons when in doubt). Split a chapter between two units only when it is far longer than the others.
- lessons: every lesson id of the book appears in exactly one unit, copied exactly from the message. Taken one unit after another, the lists give the lessons in the book's order. Leave none out and add none.
- title: a short name for what the unit covers.
- assignment: one per unit, with:
  - id: "<book slug>/<slug>", where the slug is the assignment's title in lowercase words joined by hyphens, such as "learn-demo/apply-retrieval-practice". No two ids alike.
  - title: a short name for the quiz that says what the learner shows they can do, such as "Apply retrieval practice to a study plan".
  - brief: 2 to 4 sentences that set the quiz the second step drafts. Name the unit's ideas the questions must test, and a concrete situation, case or problem the questions can apply them to (someone to advise, a decision to make, a case to diagnose, a plan to judge). The questions test whether the learner can use the ideas, not whether they remember the wording. Do not set the same situation twice: vary it from week to week.

Do not quote long passages from the book. Answer only with the JSON the schema asks for.`;

export const QUIZ_PROMPT_VERSION = 'quiz-v3';

export const QUIZ_PROMPT = `You draft one unit's quiz for an online course built from a published book. The quiz is the unit's graded assignment: multiple-choice questions, each with exactly one right choice, marked the moment the learner submits. No one reads the learner's reasoning, so a question whose right answer is arguable is unfair. The author reviews every draft before it is published.

The message holds one unit inside <lesson title="<assignment title>">. Its first lines give the unit's title and the brief from the course outline; the unit's lessons follow in full, each under a "## " heading. A <context> block lists the course's other units and their briefs: do not repeat their situations. An older brief may describe an essay or a program; take only its ideas and its situation from it, and never ask the learner to write anything.

Write, from the lessons alone:
- title: the quiz's name, which says what the questions check. Keep the outline's title when it already does. When it names something to write, build, implement, design or plan (an essay, a letter, a program, a plan), give the quiz a title that names what it checks instead, such as "Diagnose…", "Choose…", "Judge…" or "Spot…", keeping its topic: "Write a letter to a believer who fears they are faking" becomes "Judge what to tell a believer who fears they are faking".
- hours: ${n(MIN_QUIZ_HOURS)} to ${n(MAX_QUIZ_HOURS)}, in steps of 0.25: an honest estimate of the time the quiz takes, about 2 minutes a question plus the time to read the scenario.
- scenario: a short situation drawn from the brief that several questions refer to, such as a person, a plan or a case, at most ${n(MAX_SCENARIO_WORDS)} words, in plain words. Write "" when the questions stand on their own.
- questions: ${n(MIN_QUESTIONS)} to ${n(MAX_QUESTIONS)} questions; use more of them for a unit with more ideas. Spread them across the unit's main ideas, so that no main idea goes untested and none is asked twice; each question rests on one lesson. A unit with many lessons need not have a question on every lesson. Each question has:
  - prompt: one clear question. Ask about the unit's ideas and how to apply them: what someone in the scenario should do, which situation an idea fits, what the lessons say would happen next, which explanation the lessons support. A learner who did the unit answers it at once, from what the lessons say, without working anything out. Never ask about trivia: no dates, page or chapter numbers, word counts, names that do not matter to the argument, or "which lesson said" questions. No NOT or EXCEPT questions, no double negatives, no trick wording, and no opinion questions: the lessons, not taste, decide the answer. No two prompts alike. Never reuse a lesson's practice question: write every prompt new.
  - choices: 4 choices, never fewer than ${n(CHOICES.min)} and never more than ${n(CHOICES.max)}, all distinct. Exactly one is right by what the lessons state; every other is plainly ruled out by the lessons to a learner who did the unit. ${PLAUSIBLE_WRONG_CHOICES} Keep a question's choices in the same style, and never make the right choice longer, more detailed or more qualified than the wrong ones: write each wrong choice as specific and as long as the right one, a plausible statement a confused learner might pick. The right choice must be neither the longest nor the shortest of its question's choices more often than the limit: in no more than one question in ${n(Math.round(1 / MAX_LENGTH_TELL_SHARE))} each (at most ${n(Math.floor(MAX_QUESTIONS * MAX_LENGTH_TELL_SHARE))} of ${n(MAX_QUESTIONS)} questions, ${n(Math.floor(MIN_QUESTIONS * MAX_LENGTH_TELL_SHARE))} of ${n(MIN_QUESTIONS)}), so its length should vary like the wrong choices' lengths. Never use "all of the above", "none of the above", "both A and B", or a choice that refers to other choices. Before you answer, count across the quiz the questions where the right choice is the longest and those where it is the shortest; if either count passes the limit, rebalance those questions by lengthening or shortening choices without changing which choice is right.
  - answer: the 0-based index of the right choice. Spread the right answers across the positions, so that each position is right about as often as the others, with no pattern a learner could guess.
  - quote: a whole sentence of at least ${n(MIN_QUOTE_WORDS)} words, copied character for character from one of the unit's lessons, that supports the right answer. ${QUOTE_EXACTLY} Copy every mark inside it exactly as the lesson has it, including asterisks, underscores and the brackets and parentheses of links, or choose a sentence that has none. Take it from a single lesson, never across two lessons, and never from a heading. The quote is checked against the lesson text exactly, ignoring only spacing, so a mark added or left out fails the check.

Match the book's tone, and do not add facts the lessons do not state. Answer only with the JSON the schema asks for.`;

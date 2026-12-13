---
id: getting-started/practice-review-and-grades/practice-inside-a-lesson
title: "Practice inside a lesson"
chapter: "Practice, review and grades"
words: 383
minutes: 2
---

# Practice inside a lesson

A reviewed lesson ends with a short summary and a few multiple-choice checks. Each check
explains its answer after a learner picks one, right or wrong, because seeing the right answer
after a mistake is still useful practice. Answering correctly on the first try earns a little
experience, and finishing the lesson earns more.

The answers never ship with the page. The page asks the server to grade each choice, and the
server keeps the answer key, so reading the page's source gives nothing away.

## Daily review and streaks

The important ideas in each reviewed lesson become flashcards. Once a learner finishes the
lesson, its cards join their daily review, and a scheduler decides when each card comes back:
soon after a slip, later after an easy recall. A day's review holds at most twenty cards that
are due and five new ones, so it stays short enough to do every day.

Finishing a lesson on a day keeps a learner's streak alive. A missed day spends a streak freeze
instead of ending the streak; a learner starts with one and earns another for every seven
days in a row, holding at most two. The streak is worked out from the days a learner was active
each time it is shown, so there is no stored counter to get out of step.

## Quizzes, grades and certificates

A course becomes a graded course when its `course.yaml` divides it into units, each with a
reviewed quiz. A quiz has between six and twelve questions, and every right answer carries a
quotation found word for word in that unit's lessons, so no question tests something the
course never taught. A learner gets one scored attempt a day, and their best score counts.

Each week a challenge draws questions from lessons the learner finished recently. After every
lesson is done and three weekly challenges are behind them, the final assessment opens.

The course grade weighs quizzes at 45 percent, the final at 30, the weekly challenges at 15 and
the lesson checks at 10. Seventy percent with nothing missing is a pass, and a passing learner
can claim a certificate with the name they want printed on it. Every certificate has a public
page, so anyone can confirm it is real by following its link.

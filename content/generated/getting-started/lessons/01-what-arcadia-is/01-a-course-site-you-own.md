---
id: getting-started/what-arcadia-is/a-course-site-you-own
title: "A course site you own"
chapter: "What Arcadia is"
words: 421
minutes: 2
---

# A course site you own

Arcadia is a website for teaching: you write courses, and learners read them, practise what
they read, and come back tomorrow. It is open source under the MIT licence, so the code is
yours to run, change and share. It is named after Arcadia Planitia, a smooth plain on Mars
where a lander could set down safely, because the aim is the same: a calm, level place to
start.

A course on Arcadia is made of chapters, and each chapter of lessons short enough to read in
five to ten minutes. Under a lesson a learner finds a few questions to check what stuck, and
the important ideas become flashcards that come back on a schedule. Finish a course's lessons,
quizzes and final assessment with a passing grade and you can claim a certificate that anyone
can verify by its link.

You do not have to use all of that. A course can be nothing but lessons. Practice, quizzes,
audio and payments each switch on when you add them, and the site works without any of them.

## How it stays free to run

Arcadia runs on Cloudflare's free plan: Workers to answer requests, D1 for the database, and
optionally R2 for files learners pay for. The free plan is generous but strict, and Arcadia is
built around its limits rather than against them.

Every page is prerendered when you build the site, so a request mostly hands back a finished
file instead of doing work. Lessons are compiled from Markdown on your machine, never on the
server. Sign-in uses passkeys, email links or a provider such as GitHub, so the server never
spends its few milliseconds of CPU hashing passwords. Heavy code, such as the in-browser
Python runner, loads only on the page that needs it.

The site also watches its own meters. With an analytics token set, an hourly job reads the
account's usage and emails you when a free-plan limit is 70 percent used, long before anything
stops working.

## What you will do in this course

This course walks you through your own Arcadia site from an empty folder to a live address.
You will deploy it, give it your name and colours, write and import a course of your own, and
see how practice, review and grades fit together. The last chapter covers the optional
services: payments, email and audio.

The commands assume a terminal, Node.js 22 or later, and a free Cloudflare account. Nothing in
it costs money unless you decide to sell your courses.

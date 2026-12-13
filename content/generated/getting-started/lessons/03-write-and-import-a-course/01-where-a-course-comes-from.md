---
id: getting-started/write-and-import-a-course/where-a-course-comes-from
title: "Where a course comes from"
chapter: "Write and import a course"
words: 496
minutes: 3
---

# Where a course comes from

A course starts as a manuscript: Markdown files, or documents that pandoc can read, such as
Word, EPUB, LaTeX, OpenDocument or HTML. Each file is a chapter, and its second-level headings
divide it into lessons. Aim for a lesson a learner can finish in a sitting; the importer warns
when a lesson runs long.

The importer reads only the folders you list in `content/sources/catalog.yaml`, and nothing
else on your computer. Each entry names a root and a path inside it. The root called `repo`
always means the repository itself, which is where this course lives. Other roots are names you
map to real folders on your machine in `content/sources/roots.local.yaml`, a file that is never
committed, so no absolute path from your computer ever reaches the repository.

A privacy guard checks every path before anything is copied. It refuses folders named like
personal, legal, medical or financial ones, and anything that looks like a résumé, and you can
add your own folder names to the list in `arcadia.config.ts`.

## Describe the course

Next to the catalog, each course has a folder named after its slug with a `book.yaml` in it.
That file gives the course's title and its category, says whether it is listed on the home
page, and says which chapters are free. Free means the first chapter by default; `access`
can open every chapter instead.

If your course is drawn from a book you publish elsewhere, `rights` lets you publish an excerpt
rather than the whole text. While a book's text is an excerpt, the importer publishes at most
the share of its words that your configuration allows, ten percent unless you change it.

## Import and build

Check everything with `npm run arcadia -- check`. Then bring the files in with
`npm run arcadia -- stage <course>` and turn them into lessons with
`npm run arcadia -- import <course>`. The import writes one Markdown file per lesson, and a
manifest, into `content/generated/<course>`. Commit those files: they are what the site is
built from, and a change to them shows up in review like any other change.

The next build compiles every lesson into the pages learners see. Free lessons are published
with the site. Paid lessons are kept out of the public files entirely and uploaded to a private
bucket instead, from which the server hands a lesson only to someone whose plan includes it.

## Let a model draft the practice

Writing good practice questions takes time, so Arcadia can draft them with Claude. The
command `npm run arcadia -- enrich <course>` prints an estimate of what the drafting would cost
and spends nothing until you add `--yes`. A spending cap stops any run that could pass it.

Drafts are never published on their own. Each lands marked as not yet reviewed, and
`npm run arcadia -- review <course>` opens a page on your machine with each lesson beside its
draft, where you approve, edit or drop it. Only reviewed practice reaches learners.

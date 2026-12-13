import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FsGroupGuideWriter } from '../src/content/fs-group-guide-writer';
import { StudyGuideReader } from '../src/content/study-guide-reader';
import { tempDir } from './helpers';

const GUIDE = `# Discussion Guide

## How to Use This Guide

Read first.

## Session One: What You Are Working With
**Chapters 1-5:** Autism, Executive Function

**Overview.** The ground floor.

**Questions.**

1. First question?

2. Second question?

**This week.** Write one thing down.

**Go deeper.** Milton (2012).

## Session Two: Bare
No labels here.
`;

describe('StudyGuideReader', () => {
  it('reads each session and skips sections that are not sessions', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'guide.md'), GUIDE);
    expect(await new StudyGuideReader().read(join(dir, 'guide.md'))).toEqual([
      {
        title: 'What You Are Working With',
        chapters: 'Chapters 1-5',
        overview: 'The ground floor.',
        questions: ['First question?', 'Second question?'],
        thisWeek: 'Write one thing down.',
        goDeeper: 'Milton (2012).',
      },
      { title: 'Bare', chapters: '', overview: '', questions: [], thisWeek: '', goDeeper: '' },
    ]);
  });
});

// The other way the manuscripts write a guide: the readings in a subheading, chapter
// numbers in words, and each label on its own line above its paragraph.
const HEADED_GUIDE = `# Discussion Guide: Six Sessions for Groups

## How to Use This Guide

1. Not a question.

## Session One: The Terrain

### *Chapters One and Two: How Manipulation Is Built*

**Session Overview**

The book opens with a threat assessment.
It continues here.

**Discussion Questions**

1. First?

2. Second?

**This Week and Beyond**

Audit yourself.

**Go Deeper**

Read Cialdini.

## Session Two: Unfinished

**Go Deeper**
`;

describe('StudyGuideReader, headed guides', () => {
  it('reads readings from a subheading and labels set above their paragraph', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'guide.md'), HEADED_GUIDE);
    expect(await new StudyGuideReader().read(join(dir, 'guide.md'))).toEqual([
      {
        title: 'The Terrain',
        chapters: 'Chapters One and Two',
        overview: 'The book opens with a threat assessment. It continues here.',
        questions: ['First?', 'Second?'],
        thisWeek: 'Audit yourself.',
        goDeeper: 'Read Cialdini.',
      },
      {
        title: 'Unfinished',
        chapters: '',
        overview: '',
        questions: [],
        thisWeek: '',
        goDeeper: '',
      },
    ]);
  });
});

describe('FsGroupGuideWriter', () => {
  it('writes group.json beside the manifest', async () => {
    const out = await tempDir();
    await new FsGroupGuideWriter(out).write({
      contract: 'arcadia.group-guide/v1',
      bookSlug: 'b',
      generatedOn: '2026-12-09',
      textIncluded: false,
      sessions: [],
    });
    const json = JSON.parse(await readFile(join(out, 'b/group.json'), 'utf8')) as unknown;
    expect(json).toMatchObject({ bookSlug: 'b', sessions: [] });
  });

  it('keeps the earlier date when nothing but the date changed', async () => {
    const out = await tempDir();
    const writer = new FsGroupGuideWriter(out);
    const guide = {
      contract: 'arcadia.group-guide/v1' as const,
      bookSlug: 'b',
      generatedOn: '2026-12-09',
      textIncluded: false,
      sessions: [],
    };
    const dated = async () =>
      (JSON.parse(await readFile(join(out, 'b/group.json'), 'utf8')) as { generatedOn: string })
        .generatedOn;
    await writer.write(guide);
    await writer.write({ ...guide, generatedOn: '2026-12-12' });
    expect(await dated()).toBe('2026-12-09');
    await writer.write({ ...guide, textIncluded: true, generatedOn: '2026-12-12' });
    expect(await dated()).toBe('2026-12-12');
  });
});

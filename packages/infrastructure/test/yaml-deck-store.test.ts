import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LessonDeck } from '@arcadia/domain';
import { YamlDeckStore } from '../src/catalog/yaml-deck-store';
import { FsEnrichCache } from '../src/catalog/fs-enrich-cache';
import { DeckDraftSchema } from '../src/catalog/yaml-deck-store';
import { tempDir } from './helpers';

const deck = (lessonId: string, reviewed = false): LessonDeck => ({
  lessonId,
  reviewed,
  slides: [{ title: 'T', section: '', points: ['One.', 'Two.', 'Three.'] }],
});

const setup = async () => {
  const root = await tempDir();
  await mkdir(join(root, 'b'), { recursive: true });
  return { root, file: join(root, 'b/slides.yaml') };
};

describe('YamlDeckStore', () => {
  it('creates the file, adds decks, and approves one flag at a time', async () => {
    const { root, file } = await setup();
    const store = new YamlDeckStore(root);
    expect(await store.load('b')).toEqual([]);
    await store.addDrafts('b', [deck('b/c/one'), deck('b/c/two')]);
    const before = await readFile(file, 'utf8');
    expect(before).toMatch(/^# .*arcadia -- slides/m);
    await store.setReviewed('b', 'b/c/two', true);
    const after = await readFile(file, 'utf8');
    expect(after).toBe(before.replace(/(b\/c\/two:\n\s+reviewed: )false/, '$1true'));
    expect(await store.load('b')).toEqual([deck('b/c/one'), deck('b/c/two', true)]);
    await expect(store.setReviewed('b', 'b/c/none', true)).rejects.toThrow(
      'no slide deck for b/c/none',
    );
    await expect(new YamlDeckStore(root).setReviewed('x', 'x/a/b', true)).rejects.toThrow(
      'no slide deck for x/a/b',
    );
  });

  it('formats what it writes, and refuses a deck that breaks the file', async () => {
    const { root, file } = await setup();
    const formatted = new YamlDeckStore(root, {
      format: (text) => Promise.resolve(`${text}# formatted\n`),
    });
    await formatted.addDrafts('b', [deck('b/c/one')]);
    expect(await readFile(file, 'utf8')).toMatch(/# formatted\n$/);
    let calls = 0;
    const flaky = new YamlDeckStore(root, {
      format: (text) => Promise.resolve(calls++ === 0 ? 'lessons: 3\n' : text),
    });
    await expect(flaky.addDrafts('b', [deck('b/c/two')])).rejects.toThrow();
    expect((await formatted.load('b')).map((d) => d.lessonId)).toEqual(['b/c/one']);
    await flaky.addDrafts('b', [deck('b/c/two')]);
    expect((await flaky.load('b')).map((d) => d.lessonId)).toEqual(['b/c/one', 'b/c/two']);
  });

  it('surfaces a read error other than a missing file', async () => {
    const { root } = await setup();
    await mkdir(join(root, 'b/slides.yaml'));
    await expect(new YamlDeckStore(root).load('b')).rejects.toThrow(/EISDIR/);
  });
});

describe('FsEnrichCache for decks', () => {
  it('keeps deck drafts in their own file', async () => {
    const { root } = await setup();
    const cache = new FsEnrichCache(root, 'slides-cache.json', DeckDraftSchema);
    const draft = { slides: deck('x').slides.map((s) => ({ ...s, points: [...s.points] })) };
    await cache.put('b', 'b/c/one', 'k', draft);
    expect(await cache.get('b', 'b/c/one', 'k')).toEqual(draft);
    expect(JSON.parse(await readFile(join(root, 'b/slides-cache.json'), 'utf8'))).toMatchObject({
      contract: 'arcadia.enrich-cache/v1',
    });
  });
});

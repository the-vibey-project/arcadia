import { describe, expect, it } from 'vitest';
import { BundledObjects, bucketLoaders } from '../src/content/bundled-objects';

const file = (text: string) => () => Promise.resolve(text);

describe('BundledObjects', () => {
  const objects = new BundledObjects({ 'keys/a.json': file('{"answer":1}') });

  it('answers get() as R2 would, from the bundled file', async () => {
    const object = await objects.get('keys/a.json');
    expect(await object?.text()).toBe('{"answer":1}');
    expect(object?.size).toBe(12);
    expect(object?.httpEtag).toMatch(/^"[0-9a-f]{8}"$/);
    expect(await new Response(object?.body).text()).toBe('{"answer":1}');
    expect(objects.size).toBe(1);
  });

  it('has nothing for an unknown key, an inherited name included', async () => {
    expect(await objects.get('keys/b.json')).toBeNull();
    expect(await objects.get('constructor')).toBeNull();
  });

  it('gives a different ETag when the file changes', async () => {
    const a = await new BundledObjects({ k: file('one') }).get('k');
    const b = await new BundledObjects({ k: file('two') }).get('k');
    expect(a?.httpEtag).not.toBe(b?.httpEtag);
  });
});

describe('bucketLoaders', () => {
  it('keys each file the way the publish script uploads it, and skips the rest', () => {
    const loaders = bucketLoaders(
      {
        '/c/keys/book/ch/lesson.json': file('k'),
        '/c/cards/book.json': file('c'),
        '/c/keys/notes.txt': file('x'),
        '/c/other/thing.json': file('o'),
      },
      [
        { dir: '/c/keys', keyOf: (id) => `practice/${id}.json` },
        { dir: '/c/cards', keyOf: (id) => `cards/${id}.json` },
      ],
    );
    expect(Object.keys(loaders).sort()).toEqual([
      'cards/book.json',
      'practice/book/ch/lesson.json',
    ]);
  });
});

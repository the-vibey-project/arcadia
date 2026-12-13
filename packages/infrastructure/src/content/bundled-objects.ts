// The private bucket's stand-in for a site that has no R2 (Cloudflare asks for a card before it
// turns R2 on, even on the free plan). The build's private files (answer keys, flashcard and
// exam banks, quizzes, premium lessons) are compiled into the Worker as lazy chunks instead:
// still server-side only, never in the public assets, and loaded only when a route asks for one.
// It answers the same `get(key)` the R2 adapters call, so nothing above it changes. Audio needs
// real range requests and stays an R2-only feature.
import type { BundledObject, ObjectLoaders } from './interfaces/bundled-objects.interface';

/** A cheap, stable 32-bit FNV-1a hash, for an ETag that changes with the file. */
const fnv1a = (text: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
};

export class BundledObjects {
  constructor(private readonly loaders: ObjectLoaders) {}

  /** The object stored under `key`, as R2's get() would return it; null when there is none. */
  async get(key: string): Promise<BundledObject | null> {
    const load = Object.hasOwn(this.loaders, key) ? this.loaders[key] : undefined;
    if (load === undefined) return null;
    const text = await load();
    const bytes = new TextEncoder().encode(text);
    return {
      text: () => Promise.resolve(text),
      body: new Response(bytes).body as ReadableStream,
      size: bytes.byteLength,
      httpEtag: `"${fnv1a(text)}"`,
    };
  }

  /** How many objects the build bundled. */
  get size(): number {
    return Object.keys(this.loaders).length;
  }
}

/**
 * Bucket keys for the files a glob found: `files` maps each file's path to its loader, and
 * `folders` names the build folder each kind of file sits in and how its id becomes a key (the
 * same mapping scripts/publish-premium.ts uploads with).
 */
export function bucketLoaders(
  files: ObjectLoaders,
  folders: readonly { readonly dir: string; readonly keyOf: (id: string) => string }[],
): ObjectLoaders {
  const loaders: Record<string, () => Promise<string>> = {};
  for (const [path, load] of Object.entries(files)) {
    const folder = folders.find((f) => path.startsWith(`${f.dir}/`));
    if (folder === undefined || !path.endsWith('.json')) continue;
    const id = path.slice(folder.dir.length + 1, -'.json'.length);
    loaders[folder.keyOf(id)] = load;
  }
  return loaders;
}

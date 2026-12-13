// The Pro podcast feed's wiring: PodcastAccess over D1 (link versions), the site's access store
// (preview's allowlist and complimentary Pro included) and ACTION_TOKEN_SECRET. Without the
// secret there are no links and every feed URL answers 404.
import { env } from 'cloudflare:workers';
import { PodcastAccess } from '@arcadia/application';
import { D1PodcastVersions } from '@arcadia/infrastructure/edge';
import compiled from '../.content/podcast.json';
import { accessStore, clock } from './billing';
import { ActionPodcastTokens, type PodcastFile } from './podcast';

// Asserted: a JSON import types `contract` as a plain string, not the literal PodcastFile names.
export const podcastFile: PodcastFile = compiled as PodcastFile;

export function podcastAccess(): PodcastAccess | undefined {
  const secret = env.ACTION_TOKEN_SECRET as string | undefined;
  if (!secret) return undefined;
  return new PodcastAccess(
    new ActionPodcastTokens(secret, () => Math.floor(Date.now() / 1000)),
    new D1PodcastVersions(env.DB),
    accessStore(),
    clock,
  );
}

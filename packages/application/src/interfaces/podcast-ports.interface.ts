// Ports for the Pro podcast feed (M6, docs/superpowers/specs/2026-12-12-podcast-feed-design.md).
import type { Entitlement } from '@arcadia/domain';

/** Signs and reads a member's feed token: who they are and which link version it carries. */
export interface PodcastTokensInterface {
  issue(userId: string, version: number): Promise<string>;
  /** null for a token that does not verify or is not a podcast token. */
  read(token: string): Promise<{ userId: string; version: number } | null>;
}

/** A member's current link version: a reset moves it on, and every older link stops working. */
export interface PodcastVersionsInterface {
  version(userId: string): Promise<number>;
  bump(userId: string): Promise<void>;
}

export interface PodcastEntitlementsInterface {
  entitlement(userId: string): Promise<Entitlement | null>;
}

export type PodcastCheck =
  | { readonly status: 'ok'; readonly userId: string; readonly entitlement: Entitlement }
  | { readonly status: 'not_found' }
  | { readonly status: 'forbidden' };

export interface PodcastAccessInterface {
  check(token: string): Promise<PodcastCheck>;
  link(userId: string): Promise<{ pro: boolean; token: string | null }>;
  reset(userId: string): Promise<void>;
}

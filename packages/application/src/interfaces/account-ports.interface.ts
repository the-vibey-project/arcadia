import type { IsoDate, Completion, CompletionClaim, Instant } from '@arcadia/domain';

/** Where a signed-in learner's finished lessons are kept (D1's `lesson_progress`). */
export interface ProgressStoreInterface {
  list(userId: string): Promise<Completion[]>;
  /** Adds completions; a lesson already stored keeps its first record. Returns the new ids. */
  add(userId: string, completions: readonly Completion[]): Promise<readonly string[]>;
}

/** The current moment, as a UTC instant. */
export interface InstantClockInterface {
  now(): Instant;
}

export interface SyncProgressInterface {
  list(userId: string): Promise<Completion[]>;
  /**
   * Stores what the browser claims (a lesson finished just now, or a guest's whole record on
   * first sign-in) and answers with the account's full record, so every device converges.
   */
  record(
    userId: string,
    claims: readonly CompletionClaim[],
  ): Promise<{ record: Completion[]; added: number }>;
}

export interface EmailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  /** Where a reply goes, when not to the sender: a contact message replies to the visitor. */
  readonly replyTo?: string;
  /** Extra headers, such as List-Unsubscribe on the daily email. */
  readonly headers?: Readonly<Record<string, string>>;
}

export interface EmailSenderInterface {
  send(message: EmailMessage): Promise<void>;
}

export interface SignInLinkRequest {
  readonly email: string;
  /** The single-use link Better Auth minted; it expires in minutes. */
  readonly url: string;
  /** The requester's network address, when known: rations links per network. */
  readonly network?: string;
}

/** One counter to raise for a day, and where it stops. */
export interface QuotaKey {
  readonly key: string;
  readonly limit: number;
}

export interface SignInLinkQuotaInterface {
  /**
   * Counts one link against every key for `day`. False when any key is at its limit; a key
   * under its limit may still have been counted (a refused attempt is still an attempt).
   */
  take(day: IsoDate, keys: readonly QuotaKey[]): Promise<boolean>;
}

export interface SendSignInLinkInterface {
  run(request: SignInLinkRequest): Promise<void>;
}

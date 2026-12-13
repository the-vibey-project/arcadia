/** Seconds since the Unix epoch. Injected so tests and the domain never read a wall clock. */
export type Clock = () => number;

export type TokenValue =
  string | number | boolean | null | TokenValue[] | { [key: string]: TokenValue };

export interface TokenBody {
  readonly exp: number;
  readonly act: string;
  readonly [key: string]: unknown;
}

/** HMAC-SHA256 action tokens, wire-compatible with Python `vibey_bootstrap.tokens`. */
export interface ActionTokenSignerInterface {
  issue(
    action: string,
    options?: { ttlSeconds?: number; payload?: Record<string, TokenValue> },
  ): Promise<string>;
  /** Throws `InvalidActionToken` when malformed, mis-signed, expired or for another action. */
  verify(token: string, expectedAction: string): Promise<TokenBody>;
}

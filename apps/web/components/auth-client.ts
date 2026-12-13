'use client';
// The Better Auth browser client. Only ever loaded with import() (see account.ts), so its
// code reaches a browser when someone opens the sign-in sheet or is already signed in,
// never while a guest reads a free chapter.
import { createAuthClient } from 'better-auth/client';
import { lastLoginMethodClient, magicLinkClient } from 'better-auth/client/plugins';
import { passkeyClient } from '@better-auth/passkey/client';

export const authClient = createAuthClient({
  plugins: [magicLinkClient(), passkeyClient(), lastLoginMethodClient()],
});

export type AuthClient = typeof authClient;

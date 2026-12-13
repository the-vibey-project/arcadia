// Reads the contact form's JSON body: exactly the five string fields the use case needs, so
// nothing else a caller sends (an `ip`, say) can reach it. Checking what the strings say is
// SendContactMessage's job.
import type { ContactInput } from '@arcadia/application';

const FIELDS = ['name', 'email', 'topic', 'message', 'token'] as const;

export function contactRequestFrom(body: unknown): Omit<ContactInput, 'ip'> | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined;
  const record = body as Record<string, unknown>;
  const values = FIELDS.map((field) => record[field]);
  if (!values.every((value): value is string => typeof value === 'string')) return undefined;
  const [name, email, topic, message, token] = values as [string, string, string, string, string];
  return { name, email, topic, message, token };
}

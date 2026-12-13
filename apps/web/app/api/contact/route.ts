// The contact form. GET tells the prerendered page whether contact is open here and which
// Turnstile site key to show (it differs between production, preview and local, and the page is
// built once). POST checks the message, asks Cloudflare whether a person sent it, and emails it
// to the site's inbox with reply-to set to the visitor.
import { contactRequestFrom } from '../../../lib/contact-request';
import { openContact } from '../../../lib/contact-config';

export const dynamic = 'force-dynamic';

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'private, no-store' } });

export function GET(): Response {
  const open = openContact();
  return json({ open: open !== undefined, siteKey: open?.siteKey ?? null });
}

export async function POST(request: Request): Promise<Response> {
  // The request's own origin, not AUTH_URL: `wrangler dev` rewrites both to the route's host.
  if (request.headers.get('origin') !== new URL(request.url).origin) {
    return json({ error: 'cross-site request' }, 403);
  }
  const open = openContact();
  if (!open) return json({ error: 'The contact form is not open yet.' }, 503);
  const fields = contactRequestFrom(await request.json().catch(() => undefined));
  if (!fields) return json({ error: 'expected { name, email, topic, message, token }' }, 400);
  const result = await open.contact.run({
    ...fields,
    ip: request.headers.get('cf-connecting-ip'),
  });
  switch (result.status) {
    case 'sent':
      return json({ sent: true });
    case 'invalid':
      return json({ error: result.problem }, 400);
    case 'bot':
      return json(
        { error: 'The check that you are not a robot did not pass. Please try again.' },
        400,
      );
    case 'full':
      return json(
        { error: 'We have had a lot of messages today. Please try again tomorrow.' },
        429,
      );
    case 'unavailable':
      return json(
        { error: 'Your message could not be sent just now. Please try again in a few minutes.' },
        503,
      );
  }
}

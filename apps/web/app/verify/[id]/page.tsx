// /verify/<id>: a certificate anyone can check. The page reads nothing on the server; the
// certificate arrives in the browser from /api/verify/<id> (one D1 read, cached five minutes).
import type { Metadata } from 'next';
import { VerifyCertificate } from '../../../components/verify-certificate';
import { NOINDEX } from '../../../lib/seo';

interface Params {
  readonly params: Promise<{ id: string }>;
}

export const metadata: Metadata = { title: 'Verify a certificate', ...NOINDEX };

export default async function VerifyPage({ params }: Params) {
  const { id } = await params;
  return (
    <section className="mx-auto max-w-2xl px-6 pb-24 pt-10">
      <h1 className="rise mb-8 font-display text-4xl">Certificate</h1>
      <VerifyCertificate id={id} />
    </section>
  );
}

// A page's structured data (lib/seo.ts) as one JSON-LD script, prerendered with the page. The
// JSON is escaped by SearchText.jsonLd, so no title can close the script tag.
import { SearchText } from '@arcadia/domain';

const text = new SearchText();

export function JsonLd({ data }: { readonly data: readonly object[] }) {
  if (data.length === 0) return null;
  return (
    <script
      type="application/ld+json"
      // Safe: built from the catalog at build time and escaped by SearchText.jsonLd.
      dangerouslySetInnerHTML={{ __html: text.jsonLd(data.length === 1 ? data[0] : data) }}
    />
  );
}

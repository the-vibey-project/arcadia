'use client';
import { lazy, Suspense } from 'react';

const CodeRunner = lazy(() => import('../../components/runner/code-runner'));

const JS = `// Count each word, then show the most common.
const text = 'in the beginning was the word and the word was with God';
const counts = {};
for (const word of text.split(' ')) counts[word] = (counts[word] ?? 0) + 1;
const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3);
console.log(top);`;

const PY = `# The same count in Python, with the standard library.
from collections import Counter

text = "in the beginning was the word and the word was with God"
print(Counter(text.split()).most_common(3))`;

export function Playground() {
  return (
    <div className="mt-6">
      {[
        { language: 'javascript' as const, code: JS },
        { language: 'python' as const, code: PY },
      ].map((r) => (
        <Suspense
          key={r.language}
          fallback={<pre className="my-8 rounded-2xl border border-line p-4">{r.code}</pre>}
        >
          <CodeRunner language={r.language} code={r.code} />
        </Suspense>
      ))}
    </div>
  );
}

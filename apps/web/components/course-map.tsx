'use client';
// The "world map": a trail that winds down the page, one node per chapter. Free chapters
// glow, finished ones fill in, locked ones shimmer. The trail is decoration (aria-hidden);
// the chapter list beside it is the real, keyboard-navigable structure.
import Link from 'next/link';
import { useProgress } from './progress';

export interface MapChapter {
  readonly slug: string;
  readonly title: string;
  readonly free: boolean;
  readonly href: string;
  readonly lessonIds: readonly string[];
  readonly minutes: number;
  readonly hasAudio: boolean;
}

const ROW = 92;
const nodeX = (i: number) => 44 + Math.sin(i * 1.15) * 22;
const nodeY = (i: number) => i * ROW + ROW / 2;

function trail(count: number, upTo: number): string {
  let d = `M ${String(nodeX(0))} ${String(nodeY(0))}`;
  for (let i = 1; i <= Math.min(upTo, count - 1); i++) {
    const midY = (nodeY(i - 1) + nodeY(i)) / 2;
    d += ` C ${String(nodeX(i - 1))} ${String(midY)}, ${String(nodeX(i))} ${String(midY)}, ${String(nodeX(i))} ${String(nodeY(i))}`;
  }
  return d;
}

/** What the map calls a chapter and a lesson: "Chapter"/"lesson", or "Theme"/"essay". */
export interface MapUnits {
  readonly chapter: string;
  readonly lesson: string;
}

export function CourseMap({
  chapters,
  units = { chapter: 'Chapter', lesson: 'lesson' },
}: {
  readonly chapters: readonly MapChapter[];
  readonly units?: MapUnits;
}) {
  const { done } = useProgress();
  const finished = chapters.map(
    (c) => c.lessonIds.length > 0 && c.lessonIds.every((id) => done.has(id)),
  );
  const reached = finished.lastIndexOf(true) + 1;
  const height = chapters.length * ROW;

  return (
    <div className="relative grid grid-cols-[88px_1fr] gap-x-4">
      <svg
        aria-hidden="true"
        width="88"
        height={height}
        viewBox={`0 0 88 ${String(height)}`}
        className="row-span-full"
      >
        <defs>
          <linearGradient id="trail-lit" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--accent-1)" />
            <stop offset="1" stopColor="var(--accent-3)" />
          </linearGradient>
        </defs>
        <path
          d={trail(chapters.length, chapters.length)}
          fill="none"
          stroke="var(--line)"
          strokeWidth="3"
          strokeDasharray="2 9"
          strokeLinecap="round"
        />
        {reached > 0 && (
          <path
            d={trail(chapters.length, reached)}
            fill="none"
            stroke="url(#trail-lit)"
            strokeWidth="4"
            strokeLinecap="round"
          />
        )}
        {chapters.map((c, i) => {
          const state = finished[i] ? 'done' : c.free ? 'open' : 'locked';
          return (
            <g
              key={c.slug}
              transform={`translate(${String(nodeX(i))} ${String(nodeY(i))})`}
              className={state === 'locked' ? 'node-locked' : ''}
            >
              {state !== 'locked' && (
                <circle
                  r="24"
                  fill={state === 'done' ? 'var(--accent-1)' : 'var(--accent-3)'}
                  opacity="0.18"
                />
              )}
              <circle
                r="15"
                fill={
                  state === 'done'
                    ? 'var(--accent-1)'
                    : state === 'open'
                      ? 'var(--surface-2)'
                      : 'var(--surface)'
                }
                stroke={
                  state === 'locked'
                    ? 'var(--line)'
                    : state === 'done'
                      ? 'var(--accent-1)'
                      : 'var(--accent-3)'
                }
                strokeWidth="2.5"
              />
              {state === 'done' ? (
                <path
                  d="M -6 0 L -2 4 L 6 -5"
                  fill="none"
                  stroke="var(--on-accent)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : state === 'locked' ? (
                <path
                  d="M -4 -1 v -3 a 4 4 0 0 1 8 0 v 3 M -6 -1 h 12 v 8 h -12 z"
                  fill="none"
                  stroke="var(--faint)"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              ) : (
                <text textAnchor="middle" dy="4.5" fontSize="12" fontWeight="600" fill="var(--ink)">
                  {i + 1}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <ol className="col-start-2 row-start-1" style={{ height }}>
        {chapters.map((c, i) => (
          <li key={c.slug} className="flex items-center" style={{ height: ROW }}>
            <Link
              href={c.href}
              className={`group block w-full rounded-2xl border px-4 py-3 transition hover:-translate-y-0.5 ${
                c.free
                  ? 'border-line bg-surface hover:border-accent-3'
                  : 'border-transparent hover:border-line hover:bg-surface'
              }`}
            >
              <span className="block truncate font-display text-lg leading-snug">{c.title}</span>
              <span className="mt-0.5 block text-xs text-faint">
                {units.chapter} {i + 1} · {c.lessonIds.length} {units.lesson}
                {c.lessonIds.length === 1 ? '' : 's'}
                {` · ${String(c.minutes)} min`}
                {c.hasAudio ? ' · narrated' : ''}
                {finished[i] ? ' · done' : c.free ? ' · free' : ' · Pro'}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

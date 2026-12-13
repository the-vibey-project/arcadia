import { describe, expect, it } from 'vitest';
import { coursesStarted } from '../lib/courses-started';

const courses = [
  { slug: 'a', lessonIds: ['a/c/1', 'a/c/2'] },
  { slug: 'b', lessonIds: ['b/c/1'] },
  { slug: 'c', lessonIds: ['c/c/1'] },
];

describe('coursesStarted', () => {
  it('lists the course books with a finished lesson, in catalog order', () => {
    expect(coursesStarted(new Set(['c/c/1', 'a/c/2']), courses)).toEqual(['a', 'c']);
  });

  it('is empty when nothing is finished, and ignores books without a course', () => {
    expect(coursesStarted(new Set(), courses)).toEqual([]);
    expect(coursesStarted(new Set(['z/c/1']), courses)).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { assignmentHref } from '../lib/assignment-view';

describe('assignment view helpers', () => {
  it('links an assignment id to its page', () => {
    expect(assignmentHref('demo/explain')).toBe('/courses/demo/assignments/explain');
  });
});

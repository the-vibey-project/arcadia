import type { GlobMatcherInterface } from './interfaces/markdown-sections.interface';

/** File-name globs, matched whole and case-sensitively. `/` never matches a wildcard. */
export class GlobMatcher implements GlobMatcherInterface {
  matches(name: string, pattern: string): boolean {
    let source = '';
    for (let i = 0; i < pattern.length; i++) {
      const c = pattern[i] as string;
      if (c === '*') source += '[^/]*';
      else if (c === '?') source += '[^/]';
      else if (c === '[') {
        const end = pattern.indexOf(']', i + 1);
        if (end === -1) {
          source += '\\[';
          continue;
        }
        const set = pattern
          .slice(i + 1, end)
          .replace(/^!/, '^')
          .replace(/\\/g, '\\\\');
        source += `[${set}]`;
        i = end;
      } else source += c.replace(/[.+^${}()|\\\]]/g, '\\$&');
    }
    // eslint-disable-next-line security/detect-non-literal-regexp -- every character is escaped or a glob class.
    return new RegExp(`^${source}$`).test(name);
  }
}

// The privacy page says what a certificate shows and to whom (M5 Plan 6 copy).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const page = readFileSync(new URL('../app/privacy/page.tsx', import.meta.url), 'utf8').replace(
  /\s+/g,
  ' ',
);

describe('the privacy page', () => {
  it('explains certificates', () => {
    expect(page).toContain('<h2>Certificates</h2>');
    expect(page).toContain(
      'A certificate shows the name you give it when you claim it, with the course, its hours, your grade and the date. Anyone with the certificate’s link can see those, and nothing else about you. Deleting your account deletes your certificates.',
    );
  });

  it('says assignments are quizzes the site scores itself, with no AI grader', () => {
    expect(page).toContain('<h2>Assignments</h2>');
    expect(page).toContain(
      'Each assignment is a multiple-choice quiz, scored by the site itself the moment you send your answers.',
    );
    expect(page).toContain(
      'We keep your best score, how many times you have taken it and when you last took it, to work out your course grade; your answers go to no one else.',
    );
    expect(page).not.toContain('Workers AI');
    expect(page).not.toContain('appeal');
    expect(page).not.toContain('new grade');
  });

  it('says what Web Analytics counts, and that it sets no cookies (M6 copy)', () => {
    expect(page).toContain(
      'We do not sell your information or show advertising. We count visits with Cloudflare Web Analytics, which sets no cookies and does not identify you.',
    );
    expect(page).not.toContain('use analytics or tracking scripts');
    expect(page).toContain(
      'There are no advertising or analytics cookies, so there is nothing to opt out of.',
    );
  });

  it('names every kind of data an account keeps, from the habit loop to the podcast feed', () => {
    expect(page).toContain('<strong>Your habits</strong>');
    expect(page).toContain(
      'your time zone, the XP you earn and the review cards you do each day, so your streak and level can be worked out, and when each review card is next due',
    );
    expect(page).toContain('<h2>Challenges and final assessments</h2>');
    expect(page).toContain('<h2>The podcast feed</h2>');
    expect(page).toContain('Reset my podcast links');
    expect(page).toContain(
      'If you sent a written or code assignment before quizzes replaced them, we still keep what you sent and its grade with your account.',
    );
    expect(page).toContain('which achievements this device has already celebrated');
    expect(page).toContain('the answers you have chosen in a quiz until you send them');
  });

  it('deletes all of it with the account', () => {
    expect(page).toContain(
      'everything above is deleted with it: its progress, practice results, habits, quiz and assessment scores, certificates, podcast links, sign-in records and plan.',
    );
  });
});

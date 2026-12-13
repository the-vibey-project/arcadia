// The review screen: each unreviewed lesson beside its draft, and each unreviewed quiz beside
// its unit, as one self-contained HTML page. Every value from the book or the model is escaped
// (a lesson can contain markup, and a draft is model output); the only script is the page's
// own, allowed by its nonce.
import type { CourseworkReviewItem, ReviewItem } from '@arcadia/application';
import { courseworkToYaml, entryToYaml } from '@arcadia/infrastructure';

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c);

const STYLE = `
body { font: 15px/1.5 system-ui, sans-serif; margin: 0; background: #f5f5f4; color: #1c1917; }
header { padding: 1rem 1.5rem; background: #1c1917; color: #fafaf9; }
header p { margin: .25rem 0 0; color: #d6d3d1; }
section { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin: 1.5rem; padding: 1rem;
  background: #fff; border: 1px solid #e7e5e4; border-radius: 8px; }
section h2 { grid-column: 1 / -1; margin: 0; font-size: 1.1rem; }
.lesson { white-space: pre-wrap; max-height: 70vh; overflow: auto; margin: 0; font: inherit; }
textarea { width: 100%; min-height: 60vh; font: 13px/1.4 ui-monospace, monospace; box-sizing: border-box; }
.actions { display: flex; gap: .5rem; margin-top: .5rem; }
button { padding: .4rem .9rem; border-radius: 6px; border: 1px solid #a8a29e; background: #fafaf9; cursor: pointer; }
button[data-action=approve] { background: #166534; color: #fff; border-color: #166534; }
button[data-action=drop] { color: #991b1b; }
.brief, .unit { margin: 0 0 .5rem; }
.question { margin: .5rem 0; }
.question li.right { font-weight: 600; color: #166534; }
.quote { margin: .25rem 0 0 1rem; padding-left: .5rem; border-left: 3px solid #d6d3d1; color: #57534e; }
.status { margin-top: .5rem; white-space: pre-wrap; }
.status.bad { color: #991b1b; }
.empty { margin: 2rem 1.5rem; }
`;

const SCRIPT = `
const token = document.querySelector('meta[name=review-token]').content;
document.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const section = button.closest('section');
  const status = section.querySelector('.status');
  const action = button.dataset.action;
  // A practice section carries data-lesson-id, an assignment section data-assignment.
  const assignment = section.dataset.assignment;
  const again = assignment === undefined ? 'The next arcadia enrich drafts this lesson afresh.' : 'The next arcadia coursework drafts it afresh.';
  if (action === 'drop' && !confirm('Drop this draft? ' + again)) return;
  const payload = assignment === undefined ? { lessonId: section.dataset.lessonId } : { id: assignment };
  // Approve sends what is on screen, so an unsaved edit is approved as shown, never lost.
  if (action !== 'drop') payload.yaml = section.querySelector('textarea').value;
  status.className = 'status';
  status.textContent = 'Saving…';
  const response = await fetch((assignment === undefined ? '/api/' : '/api/assignment/') + action, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-review-token': token },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({ ok: false, problems: ['HTTP ' + response.status] }));
  if (result.ok && action !== 'edit') { section.remove(); return; }
  status.className = result.ok ? 'status' : 'status bad';
  status.textContent = result.ok ? 'Saved. Approve it when it is right.' : result.problems.join('\\n');
});
`;

/** The scenario, then each question with its choices, the right one marked, and its quote. */
function quizDetail(draft: CourseworkReviewItem['draft']): string {
  const scenario =
    draft.scenario === undefined
      ? ''
      : `<p class="scenario"><em>Scenario:</em> ${escapeHtml(draft.scenario)}</p>`;
  const questions = draft.questions.map((q) => {
    const choices = q.choices
      .map((c, i) =>
        i === q.answer ? `<li class="right">✓ ${escapeHtml(c)}</li>` : `<li>${escapeHtml(c)}</li>`,
      )
      .join('');
    return `<li class="question">${escapeHtml(q.prompt)}<ol type="A">${choices}</ol>
<blockquote class="quote">${escapeHtml(q.quote)}</blockquote></li>`;
  });
  return `${scenario}<ol>${questions.join('')}</ol>`;
}

function assignmentSection(item: CourseworkReviewItem): string {
  const { draft } = item;
  const lessons = item.lessonTitles.map((t) => `<li>${escapeHtml(t)}</li>`).join('');
  return `
<section data-assignment="${escapeHtml(item.id)}">
  <h2>${escapeHtml(draft.title)} <small>${escapeHtml(item.id)} (quiz)</small></h2>
  <div class="lesson">
    <p class="unit"><strong>${escapeHtml(item.unitTitle)}</strong></p>
    <p class="brief">${escapeHtml(item.brief)}</p>
    <ul>${lessons}</ul>
    ${quizDetail(draft)}
  </div>
  <div>
    <textarea spellcheck="false" aria-label="Draft for ${escapeHtml(draft.title)}">${escapeHtml(courseworkToYaml(draft))}</textarea>
    <div class="actions">
      <button data-action="approve">Approve</button>
      <button data-action="edit">Save edit</button>
      <button data-action="drop">Drop</button>
    </div>
    <div class="status" role="status"></div>
  </div>
</section>`;
}

export function renderReviewPage(
  bookSlug: string,
  items: readonly ReviewItem[],
  assignments: readonly CourseworkReviewItem[],
  token: string,
  nonce: string,
): string {
  const sections = items.map(
    ({ lesson, practice }) => `
<section data-lesson-id="${escapeHtml(lesson.lessonId)}">
  <h2>${escapeHtml(lesson.title)} <small>${escapeHtml(lesson.lessonId)}</small></h2>
  <pre class="lesson">${escapeHtml(lesson.body)}</pre>
  <div>
    <textarea spellcheck="false" aria-label="Draft for ${escapeHtml(lesson.title)}">${escapeHtml(entryToYaml(practice))}</textarea>
    <div class="actions">
      <button data-action="approve">Approve</button>
      <button data-action="edit">Save edit</button>
      <button data-action="drop">Drop</button>
    </div>
    <div class="status" role="status"></div>
  </div>
</section>`,
  );
  const waiting = items.length + assignments.length;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="review-token" content="${escapeHtml(token)}">
<title>Review: ${escapeHtml(bookSlug)}</title>
<style>${STYLE}</style>
</head>
<body>
<header><strong>Review: ${escapeHtml(bookSlug)}</strong>
<p>${String(waiting)} draft${waiting === 1 ? '' : 's'} waiting. Approve publishes on the next build; Save edit keeps a draft unreviewed.</p></header>
${[...sections, ...assignments.map(assignmentSection)].join('\n') || '<p class="empty">Nothing to review.</p>'}
<script nonce="${escapeHtml(nonce)}">${SCRIPT}</script>
</body>
</html>`;
}

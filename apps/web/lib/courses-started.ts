// The course books a learner has started (a finished lesson), in catalog order: the progress
// panel asks for a grade only for these, one request each.
export function coursesStarted(
  done: ReadonlySet<string>,
  courses: readonly { slug: string; lessonIds: readonly string[] }[],
): string[] {
  return courses.filter((c) => c.lessonIds.some((id) => done.has(id))).map((c) => c.slug);
}

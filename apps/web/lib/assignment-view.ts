// Pure helpers the course page and its tests share: no bindings, no React.

/** An assignment id (`<book>/<slug>`) to its page. */
export const assignmentHref = (id: string) => {
  const [book = '', slug = ''] = id.split('/');
  return `/courses/${book}/assignments/${slug}`;
};

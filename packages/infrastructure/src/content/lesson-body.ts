// The lesson text the build publishes and checks quotes against: the writer's lesson file
// is front matter, then `# Title`, then the body. Shared by the site build and arcadia enrich
// so a quote that passes one passes the other.
export const bodyOf = (file: string): string => file.replace(/^---\n[\s\S]*?\n---\n+# .*\n+/, '');

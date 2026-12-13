// Formats a file's text before it is written, so generated files match the repository's own
// style (the importer passes Prettier). The default leaves the text as it is.
export interface TextFormatterInterface {
  format(text: string, path: string): Promise<string>;
}

// Formats files the importer writes with the repository's Prettier settings, so a drafted
// practice.yaml passes `prettier --check` (a quality gate) without a manual format step.
// Prettier is idempotent on text it already formatted, so only the newly written entry changes.
import { format, resolveConfig } from 'prettier';
import type { TextFormatterInterface } from '@arcadia/infrastructure';

export class PrettierFormatter implements TextFormatterInterface {
  async format(text: string, path: string): Promise<string> {
    const options = await resolveConfig(path);
    return format(text, { ...options, filepath: path });
  }
}

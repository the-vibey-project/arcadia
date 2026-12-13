// execFile, not exec: arguments go to the binary as a list, so a book title or path with
// quotes or semicolons can never be read as shell syntax.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { CommandRunnerInterface } from './interfaces/command-runner.interface';

const run = promisify(execFile);
/** A whole book converted to Markdown fits comfortably; the default 1 MiB does not. */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

export class NodeCommandRunner implements CommandRunnerInterface {
  async run(command: string, args: readonly string[]): Promise<string> {
    const { stdout } = await run(command, [...args], {
      encoding: 'utf8',
      maxBuffer: MAX_OUTPUT_BYTES,
    });
    return stdout;
  }
}

// One run of the `claude` command (Claude Code), so tests can stand in for the real program.
export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface ClaudeCliInterface {
  run(args: readonly string[], stdin: string): Promise<CliResult>;
}

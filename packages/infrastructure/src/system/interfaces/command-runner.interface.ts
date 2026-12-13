/** Runs a local binary (pandoc) with an argument list, never through a shell. */
export interface CommandRunnerInterface {
  run(command: string, args: readonly string[]): Promise<string>;
}

import { execFile } from 'node:child_process';

/** What a command printed, and whether it succeeded. */
export interface ExecResult {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs `gh` or `git` in the workspace root; `input` goes to its stdin. Never rejects. */
export type Exec = (
  command: 'gh' | 'git',
  args: readonly string[],
  input?: string,
) => Promise<ExecResult>;

// On globalThis, so a test's stand-in reaches the built collection's copy of this module too.
const OVERRIDE = Symbol.for('@cpdevtools/git-flow-schematics/exec');

type WithOverride = typeof globalThis & { [OVERRIDE]?: Exec };

/** Runs `gh` or `git` in the current folder, the workspace root, or the stand-in a test set. */
export const exec: Exec = (command, args, input) =>
  ((globalThis as WithOverride)[OVERRIDE] ?? run)(command, args, input);

/** For tests: a stand-in for `gh` and `git`, or `undefined` to run them again. */
export function useExec(stub: Exec | undefined): void {
  (globalThis as WithOverride)[OVERRIDE] = stub;
}

const run: Exec = (command, args, input) =>
  new Promise((resolve) => {
    const child = execFile(
      command,
      [...args],
      { cwd: process.cwd(), maxBuffer: 16 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const missing = (error as NodeJS.ErrnoException | null)?.code === 'ENOENT';
        resolve({
          ok: !error,
          stdout: String(stdout),
          stderr: missing ? `${command} is not installed.` : String(stderr || error?.message || ''),
        });
      },
    );
    if (input !== undefined) child.stdin?.end(input);
  });

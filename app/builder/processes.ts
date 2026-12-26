export const codeOf = (error: unknown): string | undefined =>
  (error as NodeJS.ErrnoException).code;

export function isRunning(pid: number): boolean {
  try {
    // Signal 0 asks whether the process is there and sends nothing.
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return codeOf(error) === "EPERM";
  }
}

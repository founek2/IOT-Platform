import { execFile } from "node:child_process";

/**
 * Runs an executable with arguments (no shell involved, so arguments need no quoting).
 * Rejects when the process exits with a non-zero code.
 */
export function runCommand(command: string, args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
        execFile(command, args, (error, stdout, stderr) => {
            if (error) {
                const code = typeof error.code === "number" ? error.code : error.message;
                reject(new Error(`${command} exited with code ${code}: ${String(stderr).trim()}`));
                return;
            }
            resolve(String(stdout));
        });
    });
}

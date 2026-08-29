import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { redactCredentials } from "@preview-platform/github-integration";

/**
 * As with DockerService, every git call uses an argv array and no shell — the
 * clone URL is attacker-influenced and will carry an access token once private
 * repositories are supported.
 *
 * Callers pass an explicit target directory. Deriving it from the URL's last
 * path segment (as this used to) makes two concurrent builds of the same
 * repository clobber each other's working tree.
 */
export class GitService {
  private run(args: string[], cwd?: string): string {
    try {
      return execFileSync("git", args, {
        cwd,
        stdio: "pipe",
        timeout: 120_000,
        shell: false,
        encoding: "utf-8",
      }).trim();
    } catch (error) {
      // A failing git command echoes the remote it was given, and for a
      // private repository that URL carries a live installation token. The
      // error travels into logs and into the PR comment, so it is rebuilt
      // here with the credentials stripped out.
      throw new Error(redactCredentials(describe(error)));
    }
  }

  clone(repoUrl: string, ref: string, targetDir: string): void {
    this.prepare(targetDir);
    this.run(["clone", "--depth", "1", "--branch", ref, repoUrl, targetDir]);
  }

  cloneCommit(repoUrl: string, commitSha: string, targetDir: string): void {
    this.prepare(targetDir);

    // Shallow-fetch just the commit under test rather than the whole history.
    this.run(["init", "--quiet", targetDir]);
    this.run(["-C", targetDir, "remote", "add", "origin", repoUrl]);
    this.run(["-C", targetDir, "fetch", "--depth", "1", "origin", commitSha]);
    this.run(["-C", targetDir, "checkout", "--quiet", "FETCH_HEAD"]);
  }

  removeClone(targetDir: string): void {
    if (existsSync(targetDir)) {
      rmSync(targetDir, { recursive: true, force: true });
    }
  }

  private prepare(targetDir: string): void {
    this.removeClone(targetDir);
    mkdirSync(dirname(targetDir), { recursive: true });
  }
}

/** execFileSync puts the useful half of a git failure on stderr, not message. */
function describe(error: unknown): string {
  if (error && typeof error === "object") {
    const failure = error as { message?: string; stderr?: Buffer | string };
    const stderr = failure.stderr?.toString().trim();
    return [failure.message, stderr].filter(Boolean).join("\n");
  }
  return String(error);
}

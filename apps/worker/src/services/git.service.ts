import { execSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

export class GitService {
  clone(repoUrl: string, ref: string, workDir: string): void {
    const repoName = repoUrl.split("/").pop()?.replace(".git", "") ?? "repo";

    // Clean up if directory exists from a previous run
    const cloneDir = join(workDir, repoName);
    if (existsSync(cloneDir)) {
      rmSync(cloneDir, { recursive: true, force: true });
    }

    mkdirSync(workDir, { recursive: true });

    execSync(`git clone --depth 1 --branch ${ref} ${repoUrl} ${repoName}`, {
      cwd: workDir,
      stdio: "pipe",
      timeout: 120_000,
    });
  }

  cloneCommit(repoUrl: string, commitSha: string, workDir: string): void {
    const repoName = repoUrl.split("/").pop()?.replace(".git", "") ?? "repo";

    const cloneDir = join(workDir, repoName);
    if (existsSync(cloneDir)) {
      rmSync(cloneDir, { recursive: true, force: true });
    }

    mkdirSync(workDir, { recursive: true });

    // Shallow clone then checkout specific commit
    execSync(
      `git init ${repoName} && cd ${repoName} && git remote add origin ${repoUrl} && git fetch --depth 1 origin ${commitSha} && git checkout ${commitSha}`,
      { cwd: workDir, stdio: "pipe", timeout: 120_000 },
    );
  }

  getCloneDir(repoUrl: string, workDir: string): string {
    const repoName = repoUrl.split("/").pop()?.replace(".git", "") ?? "repo";
    return join(workDir, repoName);
  }

  removeClone(repoUrl: string, workDir: string): void {
    const cloneDir = this.getCloneDir(repoUrl, workDir);
    if (existsSync(cloneDir)) {
      rmSync(cloneDir, { recursive: true, force: true });
    }
  }
}

import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withInstallationToken } from "@preview-platform/github-integration";
import { GitService } from "./git.service.js";

const TOKEN = "ghs_notARealInstallationToken";
// Refused immediately: no DNS lookup, no network round trip, no test flake.
const UNREACHABLE = "https://127.0.0.1:1/acme/web.git";

const scratch = mkdtempSync(join(tmpdir(), "preview-git-"));

afterEach(() => {
  rmSync(scratch, { recursive: true, force: true });
});

describe("GitService", () => {
  it("keeps the installation token out of a failed clone's error", () => {
    const git = new GitService();
    const cloneUrl = withInstallationToken(UNREACHABLE, TOKEN);

    expect(cloneUrl).toContain(TOKEN);

    let message = "";
    try {
      git.cloneCommit(cloneUrl, "0".repeat(40), join(scratch, "clone"));
      throw new Error("clone unexpectedly succeeded");
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).not.toBe("");
    expect(message).not.toContain(TOKEN);
    expect(message).not.toContain("x-access-token");
  });
});

import { describe, expect, it, vi } from "vitest";
import { PreviewReporter } from "./preview-reporter.js";
import { COMMIT_STATUS_CONTEXT } from "./commit-status.service.js";
import type { GitHubAppClient } from "./app-client.js";
import type { GitHubRestClient } from "./types.js";

const silent = { warn: vi.fn(), error: vi.fn() };

function harness(overrides: Partial<Record<"listComments" | "createComment" | "updateComment" | "createCommitStatus", () => Promise<unknown>>> = {}) {
  const calls = {
    listComments: vi.fn(overrides.listComments ?? (async () => ({ data: [] }))),
    createComment: vi.fn(overrides.createComment ?? (async () => ({ data: { id: 1 } }))),
    updateComment: vi.fn(overrides.updateComment ?? (async () => ({ data: { id: 1 } }))),
    createCommitStatus: vi.fn(overrides.createCommitStatus ?? (async () => ({}))),
  };

  const client = {
    rest: {
      issues: {
        listComments: calls.listComments,
        createComment: calls.createComment,
        updateComment: calls.updateComment,
      },
      repos: { createCommitStatus: calls.createCommitStatus },
    },
  } as unknown as GitHubRestClient;

  const app = {
    getInstallationClient: vi.fn(async () => client),
  } as unknown as GitHubAppClient;

  return { app, calls };
}

const base = {
  installationId: 123,
  owner: "acme",
  repo: "web",
  pullNumber: 7,
  commitSha: "0123456789abcdef",
};

describe("PreviewReporter", () => {
  it("posts a comment and a pending status when a build is queued", async () => {
    const { app, calls } = harness();

    await new PreviewReporter(app, silent).report({ ...base, state: "queued" });

    expect(calls.createComment).toHaveBeenCalledOnce();
    expect(calls.createCommitStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        state: "pending",
        sha: base.commitSha,
        context: COMMIT_STATUS_CONTEXT,
      }),
    );
  });

  it("points the success status at the preview URL", async () => {
    const { app, calls } = harness();

    await new PreviewReporter(app, silent).report({
      ...base,
      state: "ready",
      previewUrl: "http://pr-7.web.preview.localhost",
    });

    expect(calls.createCommitStatus).toHaveBeenCalledWith(
      expect.objectContaining({
        state: "success",
        target_url: "http://pr-7.web.preview.localhost",
      }),
    );
  });

  it("leaves the commit status alone when a preview is destroyed", async () => {
    const { app, calls } = harness();

    await new PreviewReporter(app, silent).report({ ...base, state: "destroyed" });

    expect(calls.createComment).toHaveBeenCalledOnce();
    expect(calls.createCommitStatus).not.toHaveBeenCalled();
  });

  it("still sets the status when commenting fails", async () => {
    const { app, calls } = harness({
      createComment: async () => {
        throw new Error("403 Resource not accessible by integration");
      },
    });

    await expect(
      new PreviewReporter(app, silent).report({ ...base, state: "failed" }),
    ).resolves.toBeUndefined();

    expect(calls.createCommitStatus).toHaveBeenCalledWith(
      expect.objectContaining({ state: "failure" }),
    );
  });

  it("swallows a GitHub outage rather than failing the caller", async () => {
    const { app } = harness({
      createComment: async () => {
        throw new Error("502");
      },
      createCommitStatus: async () => {
        throw new Error("502");
      },
    });

    await expect(
      new PreviewReporter(app, silent).report({ ...base, state: "ready" }),
    ).resolves.toBeUndefined();
  });

  it("does nothing without an installation id", async () => {
    const { app, calls } = harness();

    await new PreviewReporter(app, silent).report({
      ...base,
      installationId: 0,
      state: "ready",
    });

    expect(calls.createComment).not.toHaveBeenCalled();
    expect(calls.createCommitStatus).not.toHaveBeenCalled();
  });

  it("is a no-op when the app is not configured", async () => {
    const reporter = new PreviewReporter(null, silent);

    expect(reporter.enabled).toBe(false);
    await expect(reporter.report({ ...base, state: "ready" })).resolves.toBeUndefined();
  });
});

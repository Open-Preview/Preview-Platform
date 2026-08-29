import { describe, expect, it, vi } from "vitest";
import { PreviewCommentService } from "./preview-comment.service.js";
import { PREVIEW_COMMENT_MARKER, renderPreviewComment } from "./comment-body.js";
import type { GitHubRestClient, IssueComment } from "./types.js";

const target = { owner: "acme", repo: "web", pullNumber: 7 };

/** Stub client backed by an in-memory list of comments. */
function stubClient(pages: IssueComment[][]) {
  const listComments = vi.fn(async ({ page = 1 }: { page?: number }) => ({
    data: pages[page - 1] ?? [],
  }));
  const createComment = vi.fn(async () => ({ data: { id: 999 } }));
  const updateComment = vi.fn(async () => ({ data: { id: 0 } }));

  const client = {
    rest: { issues: { listComments, createComment, updateComment }, repos: {} },
  } as unknown as GitHubRestClient;

  return { client, listComments, createComment, updateComment };
}

describe("PreviewCommentService", () => {
  it("creates a comment when the PR has none of ours", async () => {
    const { client, createComment, updateComment } = stubClient([
      [{ id: 1, body: "unrelated review comment" }],
    ]);

    const id = await new PreviewCommentService().upsert(client, target, "hello");

    expect(createComment).toHaveBeenCalledOnce();
    expect(updateComment).not.toHaveBeenCalled();
    expect(id).toBe(999);
  });

  it("edits the existing comment instead of adding another", async () => {
    const { client, createComment, updateComment } = stubClient([
      [
        { id: 1, body: "unrelated" },
        { id: 42, body: `${PREVIEW_COMMENT_MARKER}\nold body` },
      ],
    ]);

    const service = new PreviewCommentService();
    await service.upsert(client, target, "first update");
    await service.upsert(client, target, "second update");
    await service.upsert(client, target, "third update");

    expect(createComment).not.toHaveBeenCalled();
    expect(updateComment).toHaveBeenCalledTimes(3);
    expect(updateComment).toHaveBeenLastCalledWith(
      expect.objectContaining({ comment_id: 42, body: "third update" }),
    );
  });

  it("finds a comment that has been pushed onto a later page", async () => {
    const firstPage = Array.from({ length: 100 }, (_, i) => ({
      id: i + 1,
      body: "chatter",
    }));
    const { client, updateComment } = stubClient([
      firstPage,
      [{ id: 500, body: `${PREVIEW_COMMENT_MARKER}\nbody` }],
    ]);

    await new PreviewCommentService().upsert(client, target, "update");

    expect(updateComment).toHaveBeenCalledWith(
      expect.objectContaining({ comment_id: 500 }),
    );
  });

  it("recognises a body it rendered itself", async () => {
    const body = renderPreviewComment({ state: "ready", commitSha: "abc1234def" });
    const { client, updateComment } = stubClient([[{ id: 3, body }]]);

    await new PreviewCommentService().upsert(client, target, "next");

    expect(updateComment).toHaveBeenCalledWith(
      expect.objectContaining({ comment_id: 3 }),
    );
  });
});

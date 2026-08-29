import { PREVIEW_COMMENT_MARKER } from "./comment-body.js";
import type { GitHubRestClient, IssueComment } from "./types.js";

/** Cap on how far back to look for our comment; 10 pages of 100 is plenty. */
const MAX_PAGES = 10;
const PER_PAGE = 100;

export interface CommentTarget {
  owner: string;
  repo: string;
  pullNumber: number;
}

/**
 * Maintains the single preview comment on a pull request.
 *
 * Located by {@link PREVIEW_COMMENT_MARKER} rather than a stored comment id:
 * no schema column to keep in sync, and a comment deleted by a human is simply
 * recreated on the next update.
 */
export class PreviewCommentService {
  async upsert(
    client: GitHubRestClient,
    target: CommentTarget,
    body: string,
  ): Promise<number> {
    const existing = await this.find(client, target);

    if (existing) {
      await client.rest.issues.updateComment({
        owner: target.owner,
        repo: target.repo,
        comment_id: existing.id,
        body,
      });
      return existing.id;
    }

    const created = await client.rest.issues.createComment({
      owner: target.owner,
      repo: target.repo,
      issue_number: target.pullNumber,
      body,
    });
    return created.data.id;
  }

  private async find(
    client: GitHubRestClient,
    target: CommentTarget,
  ): Promise<IssueComment | null> {
    // A busy PR can push our comment off the first page, so walk until the
    // listing runs short rather than trusting page one.
    for (let page = 1; page <= MAX_PAGES; page++) {
      const { data } = await client.rest.issues.listComments({
        owner: target.owner,
        repo: target.repo,
        issue_number: target.pullNumber,
        per_page: PER_PAGE,
        page,
      });

      const match = data.find((comment) =>
        comment.body?.includes(PREVIEW_COMMENT_MARKER),
      );
      if (match) return match;

      if (data.length < PER_PAGE) return null;
    }

    return null;
  }
}

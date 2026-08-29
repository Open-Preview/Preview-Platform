import type { CommitStatusState, GitHubRestClient } from "./types.js";

/** The check name shown on the PR. Changing it orphans existing statuses. */
export const COMMIT_STATUS_CONTEXT = "preview-platform";

/** GitHub rejects descriptions longer than this. */
const MAX_DESCRIPTION = 140;

export interface CommitStatusInput {
  owner: string;
  repo: string;
  sha: string;
  state: CommitStatusState;
  targetUrl?: string | null;
  description?: string | null;
}

export class CommitStatusService {
  async set(client: GitHubRestClient, input: CommitStatusInput): Promise<void> {
    await client.rest.repos.createCommitStatus({
      owner: input.owner,
      repo: input.repo,
      sha: input.sha,
      state: input.state,
      context: COMMIT_STATUS_CONTEXT,
      ...(input.targetUrl ? { target_url: input.targetUrl } : {}),
      ...(input.description
        ? { description: input.description.slice(0, MAX_DESCRIPTION) }
        : {}),
    });
  }
}

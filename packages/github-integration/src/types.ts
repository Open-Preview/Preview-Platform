/**
 * The slice of the GitHub REST API this platform uses.
 *
 * Octokit's generated types are enormous and change shape between versions;
 * everything downstream is written against this interface instead, which keeps
 * the call sites readable and makes stubbing in tests a two-line object.
 */
export interface GitHubRestClient {
  rest: {
    issues: {
      listComments(params: {
        owner: string;
        repo: string;
        issue_number: number;
        per_page?: number;
        page?: number;
      }): Promise<{ data: IssueComment[] }>;

      createComment(params: {
        owner: string;
        repo: string;
        issue_number: number;
        body: string;
      }): Promise<{ data: IssueComment }>;

      updateComment(params: {
        owner: string;
        repo: string;
        comment_id: number;
        body: string;
      }): Promise<{ data: IssueComment }>;
    };

    repos: {
      createCommitStatus(params: {
        owner: string;
        repo: string;
        sha: string;
        state: CommitStatusState;
        target_url?: string;
        description?: string;
        context?: string;
      }): Promise<unknown>;
    };
  };
}

export interface IssueComment {
  id: number;
  body?: string | null;
}

export type CommitStatusState = "error" | "failure" | "pending" | "success";

import { GitHubAppClient } from "./app-client.js";
import { CommitStatusService } from "./commit-status.service.js";
import { PreviewCommentService } from "./preview-comment.service.js";
import { renderPreviewComment, type PreviewCommentState } from "./comment-body.js";
import type { CommitStatusState } from "./types.js";

export interface PreviewReport {
  installationId: number;
  owner: string;
  repo: string;
  pullNumber: number;
  commitSha: string;
  state: PreviewCommentState;
  previewUrl?: string | null;
  expiresAt?: Date | null;
  dashboardUrl?: string | null;
  detail?: string | null;
}

export interface ReporterLogger {
  warn(message: string): void;
  error(message: string): void;
}

const STATUS: Record<
  PreviewCommentState,
  { state: CommitStatusState; description: string } | null
> = {
  queued: { state: "pending", description: "Preview queued" },
  building: { state: "pending", description: "Building preview environment" },
  ready: { state: "success", description: "Preview environment is ready" },
  failed: { state: "failure", description: "Preview build failed" },
  // A destroyed preview leaves the last real outcome standing: commit statuses
  // cannot be withdrawn, and overwriting it would erase the build's result.
  destroyed: null,
};

/**
 * What both the API and the worker actually call: one method that brings the
 * PR comment and the commit status in line with a deployment's state.
 *
 * Nothing here throws. A preview that works but failed to report is a degraded
 * success, and a preview that failed must still record why — neither is
 * improved by taking the caller down with it.
 */
export class PreviewReporter {
  private readonly comments = new PreviewCommentService();
  private readonly statuses = new CommitStatusService();

  constructor(
    private readonly app: GitHubAppClient | null,
    private readonly logger: ReporterLogger = console,
  ) {}

  get enabled(): boolean {
    return this.app !== null;
  }

  async report(report: PreviewReport): Promise<void> {
    if (!this.app) return;
    if (!report.installationId) {
      // Deployments created outside a webhook (the smoke script, seed data)
      // have no installation to authenticate as.
      return;
    }

    let client;
    try {
      client = await this.app.getInstallationClient(report.installationId);
    } catch (error) {
      this.logger.error(
        `GitHub auth failed for installation ${report.installationId}: ${describe(error)}`,
      );
      return;
    }

    const body = renderPreviewComment({
      state: report.state,
      commitSha: report.commitSha,
      previewUrl: report.previewUrl,
      expiresAt: report.expiresAt,
      dashboardUrl: report.dashboardUrl,
      detail: report.detail,
    });

    // Independently guarded: a comment failure should not cost us the status.
    try {
      await this.comments.upsert(
        client,
        { owner: report.owner, repo: report.repo, pullNumber: report.pullNumber },
        body,
      );
    } catch (error) {
      this.logger.warn(
        `Could not update preview comment on ${report.owner}/${report.repo}#${report.pullNumber}: ${describe(error)}`,
      );
    }

    const status = STATUS[report.state];
    if (!status) return;

    try {
      await this.statuses.set(client, {
        owner: report.owner,
        repo: report.repo,
        sha: report.commitSha,
        state: status.state,
        targetUrl: report.previewUrl ?? report.dashboardUrl,
        description: status.description,
      });
    } catch (error) {
      this.logger.warn(
        `Could not set commit status on ${report.owner}/${report.repo}@${report.commitSha.slice(0, 7)}: ${describe(error)}`,
      );
    }
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

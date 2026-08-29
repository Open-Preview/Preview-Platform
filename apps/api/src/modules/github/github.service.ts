import { Injectable, Logger } from "@nestjs/common";
import { PreviewReporter } from "@preview-platform/github-integration";
import { RepositoriesService } from "../repositories/repositories.service.js";
import { PullRequestsService } from "../pull-requests/pull-requests.service.js";
import { DeploymentsService } from "../deployments/deployments.service.js";
import { BuildsService } from "../builds/builds.service.js";
import { BuildQueueService } from "../builds/build-queue.service.js";
import { ConfigService } from "../../config/config.service.js";
import { PrismaService } from "../../database/prisma.service.js";
import type { BuildPreviewJob, CleanupPreviewJob } from "@preview-platform/shared";

interface PullRequestPayload {
  action: string;
  repository: {
    id: number;
    owner: { login: string };
    name: string;
    default_branch: string;
    clone_url: string;
  };
  installation?: { id: number };
  pull_request: {
    number: number;
    head: { sha: string; ref: string };
    base: { sha: string; ref: string };
    state?: string;
  };
}

const ACTIVE_STATUSES = [
  "queued",
  "cloning",
  "building",
  "starting",
  "health_checking",
  "ready",
] as const;

@Injectable()
export class GithubService {
  private readonly logger = new Logger(GithubService.name);

  constructor(
    private readonly repositoriesService: RepositoriesService,
    private readonly pullRequestsService: PullRequestsService,
    private readonly deploymentsService: DeploymentsService,
    private readonly buildsService: BuildsService,
    private readonly buildQueue: BuildQueueService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly reporter: PreviewReporter,
  ) {}

  async handlePullRequestEvent(payload: PullRequestPayload) {
    const { action } = payload;

    switch (action) {
      case "opened":
      case "reopened":
        return this.startDeployment(payload, { cancelPrevious: false });
      case "synchronize":
        return this.startDeployment(payload, { cancelPrevious: true });
      case "closed":
        return this.handlePrClosed(payload);
      default:
        return { message: `Unhandled action: ${action}` };
    }
  }

  /**
   * Opened, reopened and synchronize all mean the same thing: build this head
   * commit. Only synchronize supersedes what was already running.
   */
  private async startDeployment(
    payload: PullRequestPayload,
    options: { cancelPrevious: boolean },
  ) {
    const repo = payload.repository;
    const pr = payload.pull_request;
    const installationId = payload.installation?.id;

    const repository = await this.repositoriesService.upsert(
      repo.id,
      repo.owner.login,
      repo.name,
      { installationId, defaultBranch: repo.default_branch },
    );

    const pullRequest = await this.pullRequestsService.upsert(repository.id, pr.number, {
      headSha: pr.head.sha,
      headBranch: pr.head.ref,
      baseBranch: pr.base.ref,
      state: "open",
    });

    const deployment = await this.deploymentsService.create(pullRequest.id, pr.head.sha);

    if (options.cancelPrevious) {
      await this.deploymentsService.cancelPreviousDeployments(pullRequest.id, deployment.id);
    }

    const build = await this.buildsService.create(deployment.id);

    const job: BuildPreviewJob = {
      deploymentId: deployment.id,
      repository: {
        cloneUrl: repo.clone_url,
        owner: repo.owner.login,
        name: repo.name,
        defaultBranch: repo.default_branch,
      },
      pullRequest: {
        number: pr.number,
        headSha: pr.head.sha,
        headBranch: pr.head.ref,
        baseBranch: pr.base.ref,
      },
      config: {
        build: { context: ".", dockerfile: "Dockerfile" },
        runtime: { port: 3000, healthcheck: "/", timeoutMinutes: 30 },
        preview: { ttlHours: 72 },
      },
      github: {
        installationId: installationId ?? 0,
      },
    };

    const queuedJob = await this.buildQueue.enqueueBuild(job);
    await this.buildsService.setQueueJobId(build.id, queuedJob.id ?? "");

    // Acknowledge on the PR straight away, so the author sees something within
    // seconds of pushing rather than whenever the queue gets to them.
    await this.reporter.report({
      installationId: installationId ?? 0,
      owner: repo.owner.login,
      repo: repo.name,
      pullNumber: pr.number,
      commitSha: pr.head.sha,
      state: "queued",
      dashboardUrl: this.deploymentUrl(deployment.id),
    });

    return {
      repository: repository.id,
      pullRequest: pullRequest.id,
      deployment: deployment.id,
      build: build.id,
    };
  }

  private async handlePrClosed(payload: PullRequestPayload) {
    const repo = payload.repository;
    const pr = payload.pull_request;

    const repository = await this.repositoriesService.upsert(
      repo.id,
      repo.owner.login,
      repo.name,
      { installationId: payload.installation?.id, defaultBranch: repo.default_branch },
    );

    const pullRequest = await this.pullRequestsService.findByRepoAndNumber(
      repository.id,
      pr.number,
    );

    if (!pullRequest) return { message: "Pull request not found" };

    await this.pullRequestsService.markClosed(pullRequest.id);

    const activeDeployments = await this.prisma.deployment.findMany({
      where: {
        pullRequestId: pullRequest.id,
        status: { in: [...ACTIVE_STATUSES] },
      },
    });

    for (const deployment of activeDeployments) {
      const cleanupJob: CleanupPreviewJob = {
        deploymentId: deployment.id,
        containerId: deployment.containerId,
        imageTag: deployment.imageTag ?? "unknown",
      };
      await this.buildQueue.enqueueCleanup(cleanupJob);
    }

    return {
      repository: repository.id,
      pullRequest: pullRequest.id,
      message: `Pull request closed. ${activeDeployments.length} deployment(s) queued for cleanup.`,
    };
  }

  private deploymentUrl(deploymentId: string): string {
    return `${this.config.dashboardUrl}/deployments/${deploymentId}`;
  }
}

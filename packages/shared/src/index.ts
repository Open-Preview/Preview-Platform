export type DeploymentStatus =
  | "queued"
  | "cloning"
  | "building"
  | "starting"
  | "health_checking"
  | "ready"
  | "failed"
  | "cancelled"
  | "destroying"
  | "destroyed";

export type PullRequestState = "open" | "closed";

export type BuildStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface DeploymentResponse {
  id: string;
  pullRequestId: string;
  commitSha: string;
  status: DeploymentStatus;
  previewUrl: string | null;
  containerId: string | null;
  imageTag: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  expiresAt: string | null;
  destroyedAt: string | null;
}

export interface RepositoryResponse {
  id: string;
  owner: string;
  name: string;
  defaultBranch: string;
  configuration: Record<string, unknown> | null;
  createdAt: string;
}

export interface PullRequestResponse {
  id: string;
  repositoryId: string;
  githubPullRequestNumber: number;
  headSha: string;
  headBranch: string;
  baseBranch: string;
  state: PullRequestState;
  createdAt: string;
  closedAt: string | null;
}

export interface BuildResponse {
  id: string;
  deploymentId: string;
  status: BuildStatus;
  queueJobId: string | null;
  startedAt: string | null;
  completedAt: string | null;
  exitCode: number | null;
  logLocation: string | null;
}

export interface BuildPreviewJob {
  deploymentId: string;
  repository: {
    cloneUrl: string;
    owner: string;
    name: string;
    defaultBranch: string;
  };
  pullRequest: {
    number: number;
    headSha: string;
    headBranch: string;
    baseBranch: string;
  };
  config: {
    build: { context: string; dockerfile: string };
    runtime: { port: number; healthcheck: string; timeoutMinutes: number };
    preview: { ttlHours: number };
  };
  github: {
    installationId: number;
  };
}

export interface CleanupPreviewJob {
  deploymentId: string;
  containerId: string | null;
  imageTag: string;
}

import {
  createGitHubAppClient,
  PreviewReporter,
  withInstallationToken,
} from "@preview-platform/github-integration";
import { prisma } from "./prisma.service.js";

const DASHBOARD_URL = (process.env.DASHBOARD_URL ?? "http://localhost:5173").replace(
  /\/+$/,
  "",
);

// PEM keys carry newlines that most env-var transports do not, so accept both a
// literal PEM and one with the newlines escaped as \n.
const appClient = createGitHubAppClient({
  appId: process.env.GITHUB_APP_ID,
  privateKey: process.env.GITHUB_PRIVATE_KEY?.replace(/\\n/g, "\n"),
});

/** No-op when the GitHub App is unconfigured, which keeps local runs working. */
export const previewReporter = new PreviewReporter(appClient, console);

export function deploymentUrl(deploymentId: string): string {
  return `${DASHBOARD_URL}/deployments/${deploymentId}`;
}

/**
 * Adds an installation token to an HTTPS clone URL so private repositories can
 * be cloned. The returned string is a live credential: pass it to git and
 * nothing else, and never log it.
 *
 * A failure here is not fatal — public repositories clone fine without a token,
 * and a private one fails at `git fetch` with a message that says so.
 */
export async function authenticatedCloneUrl(
  cloneUrl: string,
  installationId: number,
): Promise<string> {
  if (!appClient || !installationId) return cloneUrl;

  try {
    const token = await appClient.getInstallationToken(installationId);
    return withInstallationToken(cloneUrl, token);
  } catch (error) {
    console.warn(
      `Could not mint an installation token for ${installationId}: ` +
        `${error instanceof Error ? error.message : String(error)}`,
    );
    return cloneUrl;
  }
}

export interface DeploymentGithubContext {
  installationId: number;
  owner: string;
  repo: string;
  pullNumber: number;
  commitSha: string;
}

/**
 * Recovers the pull request a deployment belongs to.
 *
 * Cleanup jobs carry only a deployment id — they are enqueued by the TTL
 * cleaner and the dashboard as well as by webhooks — so the GitHub coordinates
 * have to come back out of the database.
 */
export async function deploymentGithubContext(
  deploymentId: string,
): Promise<DeploymentGithubContext | null> {
  const deployment = await prisma.deployment.findUnique({
    where: { id: deploymentId },
    include: { pullRequest: { include: { repository: true } } },
  });

  const pullRequest = deployment?.pullRequest;
  const installationId = pullRequest?.repository.githubInstallationId;
  if (!pullRequest || !installationId) return null;

  return {
    installationId,
    owner: pullRequest.repository.owner,
    repo: pullRequest.repository.name,
    pullNumber: pullRequest.githubPullRequestNumber,
    commitSha: deployment.commitSha,
  };
}

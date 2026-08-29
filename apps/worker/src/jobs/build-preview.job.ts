import { Job } from "bullmq";
import { GitService } from "../services/git.service.js";
import { DockerService } from "../services/docker.service.js";
import { HealthcheckService } from "../services/healthcheck.service.js";
import { ConfigReaderService } from "../services/config-reader.service.js";
import { PreviewRuntimeService } from "../services/preview-runtime.service.js";
import { prisma } from "../services/prisma.service.js";
import {
  authenticatedCloneUrl,
  deploymentUrl,
  previewReporter,
} from "../services/github.service.js";
import type { PreviewCommentState } from "@preview-platform/github-integration";
import type { BuildPreviewJob } from "@preview-platform/shared";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const WORKSPACE_DIR = process.env.PREVIEW_WORKSPACE_DIR ?? "./workspace";
const BASE_DOMAIN = process.env.PREVIEW_BASE_DOMAIN ?? "preview.localhost";
const NETWORK = process.env.PREVIEW_NETWORK ?? "preview-platform";
/**
 * Where Traefik's `web` entrypoint can be reached from the worker: the service
 * name inside compose, localhost when the worker runs on the host.
 */
const ROUTER_URL = process.env.PREVIEW_ROUTER_URL ?? "http://localhost";

const git = new GitService();
const docker = new DockerService();
const healthcheck = new HealthcheckService();
const configReader = new ConfigReaderService();
const runtime = new PreviewRuntimeService(BASE_DOMAIN);

export async function handleBuildPreview(job: Job<BuildPreviewJob>) {
  const { deploymentId, repository, pullRequest, config: defaultConfig } = job.data;
  const installationId = job.data.github.installationId;

  console.log(`[${deploymentId}] Starting build for PR #${pullRequest.number}`);

  /** Reports progress back to the pull request. Never throws. */
  const report = (
    state: PreviewCommentState,
    extra: { previewUrl?: string; expiresAt?: Date; detail?: string } = {},
  ) =>
    previewReporter.report({
      installationId,
      owner: repository.owner,
      repo: repository.name,
      pullNumber: pullRequest.number,
      commitSha: pullRequest.headSha,
      state,
      dashboardUrl: deploymentUrl(deploymentId),
      ...extra,
    });

  try {
    // Step 1: Mark as cloning
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "cloning", startedAt: new Date() },
    });

    // Step 2: Clone repo. One directory per deployment, so concurrent builds
    // of the same repository cannot clobber each other.
    const cloneDir = join(WORKSPACE_DIR, deploymentId);
    console.log(`[${deploymentId}] Cloning ${repository.name} at ${pullRequest.headSha}`);
    mkdirSync(WORKSPACE_DIR, { recursive: true });

    // Carries an installation token for private repositories — do not log it.
    const cloneUrl = await authenticatedCloneUrl(repository.cloneUrl, installationId);
    git.cloneCommit(cloneUrl, pullRequest.headSha, cloneDir);

    // Step 3: Read config
    const config = configReader.readConfig(cloneDir) ?? defaultConfig;
    const buildContext = config.build.context;
    const dockerfile = config.build.dockerfile;
    const port = config.runtime.port;
    const healthcheckPath = config.runtime.healthcheck;
    const timeoutMinutes = config.runtime.timeoutMinutes;
    const ttlHours = config.preview.ttlHours;

    // Step 4: Build Docker image
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "building" },
    });
    await report("building");

    const imageTag = `preview-${repository.name.toLowerCase()}-${pullRequest.headSha.slice(0, 7)}:latest`;
    console.log(`[${deploymentId}] Building image: ${imageTag}`);
    docker.buildImage({
      context: `${cloneDir}/${buildContext}`,
      dockerfile: `${cloneDir}/${buildContext}/${dockerfile}`,
      tag: imageTag,
    });

    // Step 5: Start container with Traefik labels
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "starting" },
    });

    const labels = runtime.getTraefikLabels(
      deploymentId.slice(0, 8),
      repository.name,
      pullRequest.number,
      port,
      NETWORK,
    );

    const containerName = runtime.containerName(
      repository.name,
      pullRequest.number,
      pullRequest.headSha,
    );

    console.log(`[${deploymentId}] Starting container ${containerName}`);
    const containerId = docker.startContainer({
      imageTag,
      containerName,
      labels,
      network: NETWORK,
    });

    // Record the container before health checking so a failed or superseded
    // deployment can still be cleaned up.
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "health_checking", containerId, imageTag },
    });

    // Step 6: Health check through Traefik, using the preview hostname as the
    // Host header so no wildcard DNS is required.
    const previewHost = runtime.previewHost(repository.name, pullRequest.number);
    const previewUrl = runtime.generatePreviewUrl(repository.name, pullRequest.number);

    console.log(`[${deploymentId}] Health check: ${ROUTER_URL}${healthcheckPath} (Host: ${previewHost})`);
    const healthy = await healthcheck.waitForHealth(
      `${ROUTER_URL}${healthcheckPath}`,
      timeoutMinutes * 60 * 1000,
      { hostHeader: previewHost },
    );

    if (!healthy) {
      throw new Error(`Health check failed after ${timeoutMinutes} minutes`);
    }

    // Step 7: Mark as ready
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + ttlHours);

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: {
        status: "ready",
        previewUrl,
        completedAt: new Date(),
        expiresAt,
      },
    });

    console.log(`[${deploymentId}] Preview ready: ${previewUrl}`);
    await report("ready", { previewUrl, expiresAt });

    return { previewUrl, containerId };
  } catch (error) {
    console.error(`[${deploymentId}] Build failed:`, error);

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "failed", completedAt: new Date() },
    });

    await report("failed", {
      detail: error instanceof Error ? error.message : String(error),
    });

    // Clean up clone directory on failure
    try {
      git.removeClone(join(WORKSPACE_DIR, deploymentId));
    } catch {
      // Ignore cleanup errors
    }

    throw error;
  }
}

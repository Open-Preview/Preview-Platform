import { Job } from "bullmq";
import { GitService } from "../services/git.service.js";
import { DockerService } from "../services/docker.service.js";
import { HealthcheckService } from "../services/healthcheck.service.js";
import { ConfigReaderService } from "../services/config-reader.service.js";
import { PreviewRuntimeService } from "../services/preview-runtime.service.js";
import { prisma } from "../services/prisma.service.js";
import type { BuildPreviewJob } from "@preview-platform/shared";
import { mkdirSync } from "node:fs";

const WORKSPACE_DIR = process.env.PREVIEW_WORKSPACE_DIR ?? "./workspace";
const BASE_DOMAIN = process.env.PREVIEW_BASE_DOMAIN ?? "preview.localhost";

const git = new GitService();
const docker = new DockerService();
const healthcheck = new HealthcheckService();
const configReader = new ConfigReaderService();
const runtime = new PreviewRuntimeService(BASE_DOMAIN);

export async function handleBuildPreview(job: Job<BuildPreviewJob>) {
  const { deploymentId, repository, pullRequest, config: defaultConfig } = job.data;

  console.log(`[${deploymentId}] Starting build for PR #${pullRequest.number}`);

  try {
    // Step 1: Mark as cloning
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "cloning", startedAt: new Date() },
    });

    // Step 2: Clone repo
    console.log(`[${deploymentId}] Cloning ${repository.cloneUrl} at ${pullRequest.headSha}`);
    mkdirSync(WORKSPACE_DIR, { recursive: true });
    git.cloneCommit(repository.cloneUrl, pullRequest.headSha, WORKSPACE_DIR);
    const cloneDir = git.getCloneDir(repository.cloneUrl, WORKSPACE_DIR);

    // Step 3: Read config
    const config = configReader.readConfig(cloneDir) ?? defaultConfig;
    const buildContext = config.build.context;
    const dockerfile = config.build.dockerfile;
    const port = config.runtime.port;
    const healthcheckUrl = config.runtime.healthcheck;
    const timeoutMinutes = config.runtime.timeoutMinutes;
    const ttlHours = config.preview.ttlHours;

    // Step 4: Build Docker image
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "building" },
    });

    const imageTag = `preview-${repository.name}-${pullRequest.headSha.slice(0, 7)}:latest`;
    console.log(`[${deploymentId}] Building image: ${imageTag}`);
    docker.buildImage({
      context: `${cloneDir}/${buildContext}`,
      dockerfile: `${cloneDir}/${dockerfile}`,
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
    );

    console.log(`[${deploymentId}] Starting container`);
    const containerId = docker.startContainer({
      imageTag,
      containerName: `preview-${repository.name}-pr-${pullRequest.number}`,
      labels,
      network: "preview-platform_default",
    });

    // Step 6: Health check
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "health_checking" },
    });

    const previewUrl = runtime.generatePreviewUrl(repository.name, pullRequest.number);
    const fullHealthUrl = `${previewUrl}${healthcheckUrl}`;

    console.log(`[${deploymentId}] Health check: ${fullHealthUrl}`);
    const healthy = await healthcheck.waitForHealth(
      fullHealthUrl,
      timeoutMinutes * 60 * 1000,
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
        containerId,
        imageTag,
        completedAt: new Date(),
        expiresAt,
      },
    });

    console.log(`[${deploymentId}] Preview ready: ${previewUrl}`);
    return { previewUrl, containerId };
  } catch (error) {
    console.error(`[${deploymentId}] Build failed:`, error);

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "failed", completedAt: new Date() },
    });

    // Clean up clone directory on failure
    try {
      git.removeClone(repository.cloneUrl, WORKSPACE_DIR);
    } catch {
      // Ignore cleanup errors
    }

    throw error;
  }
}

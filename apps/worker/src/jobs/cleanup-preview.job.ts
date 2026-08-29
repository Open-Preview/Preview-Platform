import { Job } from "bullmq";
import { DockerService } from "../services/docker.service.js";
import { prisma } from "../services/prisma.service.js";
import {
  deploymentGithubContext,
  deploymentUrl,
  previewReporter,
} from "../services/github.service.js";
import type { CleanupPreviewJob } from "@preview-platform/shared";

const docker = new DockerService();

export async function handleCleanupPreview(job: Job<CleanupPreviewJob>) {
  const { deploymentId, containerId, imageTag } = job.data;

  console.log(`[${deploymentId}] Starting cleanup`);

  try {
    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "destroying" },
    });

    if (containerId) {
      console.log(`[${deploymentId}] Stopping container: ${containerId}`);
      try {
        docker.stopContainer(containerId);
      } catch (e) {
        console.warn(`[${deploymentId}] Container stop warning:`, e);
      }
      // Containers are started without --rm so their logs survive a crash;
      // removing them here is what actually frees the name and the disk.
      docker.removeContainer(containerId);
    }

    if (imageTag && imageTag !== "unknown") {
      console.log(`[${deploymentId}] Removing image: ${imageTag}`);
      try {
        docker.removeImage(imageTag);
      } catch (e) {
        console.warn(`[${deploymentId}] Image remove warning:`, e);
      }
    }

    await prisma.deployment.update({
      where: { id: deploymentId },
      data: { status: "destroyed", destroyedAt: new Date() },
    });

    // The PR keeps its comment, now saying the environment is gone — otherwise
    // it goes on advertising a URL that 404s.
    const context = await deploymentGithubContext(deploymentId);
    if (context) {
      await previewReporter.report({
        ...context,
        state: "destroyed",
        dashboardUrl: deploymentUrl(deploymentId),
      });
    }

    console.log(`[${deploymentId}] Cleanup complete`);
  } catch (error) {
    console.error(`[${deploymentId}] Cleanup failed:`, error);
    throw error;
  }
}

import { Queue } from "bullmq";
import { prisma } from "../services/prisma.service.js";
import type { CleanupPreviewJob } from "@preview-platform/shared";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

export class TtlCleaner {
  private readonly cleanupQueue: Queue;
  private intervalId: ReturnType<typeof setInterval> | null = null;

  constructor() {
    this.cleanupQueue = new Queue("preview-cleanup", {
      connection: { url: REDIS_URL },
    });
  }

  start(intervalMs = 300_000) {
    console.log(`TTL cleaner started (interval: ${intervalMs}ms)`);
    this.intervalId = setInterval(() => this.run(), intervalMs);
  }

  stop() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  async run() {
    try {
      const expired = await prisma.deployment.findMany({
        where: {
          status: "ready",
          expiresAt: { lte: new Date() },
        },
      });

      for (const deployment of expired) {
        console.log(`TTL expired: ${deployment.id}, enqueuing cleanup`);
        const job: CleanupPreviewJob = {
          deploymentId: deployment.id,
          containerId: deployment.containerId,
          imageTag: deployment.imageTag ?? "unknown",
        };
        await this.cleanupQueue.add("cleanup-preview", job);
      }

      if (expired.length > 0) {
        console.log(`Enqueued cleanup for ${expired.length} expired deployment(s)`);
      }
    } catch (error) {
      console.error("TTL cleaner error:", error);
    }
  }

  async destroy() {
    this.stop();
    await this.cleanupQueue.close();
  }
}

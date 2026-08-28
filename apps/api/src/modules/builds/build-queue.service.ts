import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { Queue, type Job } from "bullmq";
import { ConfigService } from "../../config/config.service.js";
import type { BuildPreviewJob, CleanupPreviewJob } from "@preview-platform/shared";

@Injectable()
export class BuildQueueService implements OnModuleDestroy {
  private readonly buildQueue: Queue;
  private readonly cleanupQueue: Queue;

  constructor(private readonly config: ConfigService) {
    const connection = { url: config.redisUrl };
    this.buildQueue = new Queue("preview-builds", { connection });
    this.cleanupQueue = new Queue("preview-cleanup", { connection });
  }

  async enqueueBuild(job: BuildPreviewJob): Promise<Job> {
    return this.buildQueue.add("build-preview", job, {
      attempts: 3,
      backoff: { type: "exponential", delay: 5_000 },
    });
  }

  async enqueueCleanup(job: CleanupPreviewJob): Promise<Job> {
    return this.cleanupQueue.add("cleanup-preview", job, {
      attempts: 2,
      backoff: { type: "fixed", delay: 10_000 },
    });
  }

  async onModuleDestroy() {
    await this.buildQueue.close();
    await this.cleanupQueue.close();
  }

  async pingRedis(): Promise<boolean> {
    try {
      const client = await this.buildQueue.client;
      await (client as any).ping();
      return true;
    } catch {
      return false;
    }
  }
}

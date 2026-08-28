import { DockerService } from "../services/docker.service.js";
import { prisma } from "../services/prisma.service.js";

const docker = new DockerService();

export class OrphanCleaner {
  private intervalId: ReturnType<typeof setInterval> | null = null;

  start(intervalMs = 600_000) {
    console.log(`Orphan cleaner started (interval: ${intervalMs}ms)`);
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
      const managedContainers = docker.listManagedContainers();
      if (managedContainers.length === 0) return;

      // Get all active deployment container IDs
      const activeDeployments = await prisma.deployment.findMany({
        where: {
          containerId: { not: null },
          status: { in: ["ready", "health_checking", "starting", "building", "cloning", "queued"] },
        },
        select: { containerId: true },
      });

      const activeContainerIds = new Set(
        activeDeployments.map((d) => d.containerId).filter(Boolean),
      );

      for (const container of managedContainers) {
        if (!activeContainerIds.has(container.id)) {
          console.log(`Orphan found: ${container.name} (${container.id}), stopping...`);
          try {
            docker.stopContainer(container.id);
            docker.removeContainer(container.id);
          } catch (e) {
            console.warn(`Failed to stop orphan ${container.id}:`, e);
          }
        }
      }
    } catch (error) {
      console.error("Orphan cleaner error:", error);
    }
  }

  destroy() {
    this.stop();
  }
}

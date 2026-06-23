import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service.js";

@Injectable()
export class BuildsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(deploymentId: string) {
    return this.prisma.build.create({
      data: { deploymentId, status: "queued" },
    });
  }

  async findByDeployment(deploymentId: string) {
    return this.prisma.build.findMany({
      where: { deploymentId },
      orderBy: { createdAt: "desc" as const },
    });
  }

  async findBuildLogs(deploymentId: string, buildId: string) {
    const build = await this.prisma.build.findFirst({
      where: { id: buildId, deploymentId },
    });
    if (!build) return null;
    return { buildId, logs: "Build logs not yet implemented." };
  }

  async setQueueJobId(id: string, queueJobId: string) {
    return this.prisma.build.update({
      where: { id },
      data: { queueJobId },
    });
  }
}

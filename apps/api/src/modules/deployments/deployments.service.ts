import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service.js";
import { DeploymentStateMachine } from "./deployment-state-machine.js";

@Injectable()
export class DeploymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stateMachine: DeploymentStateMachine,
  ) {}

  async findAll() {
    return this.prisma.deployment.findMany({
      orderBy: { createdAt: "desc" as const },
      include: {
        pullRequest: {
          include: { repository: true },
        },
      },
    });
  }

  async findOne(id: string) {
    const deployment = await this.prisma.deployment.findUnique({
      where: { id },
      include: {
        pullRequest: {
          include: { repository: true },
        },
      },
    });
    if (!deployment) throw new NotFoundException("Deployment not found");
    return deployment;
  }

  async findBuilds(id: string) {
    await this.findOne(id);
    return this.prisma.build.findMany({
      where: { deploymentId: id },
      orderBy: { createdAt: "desc" as const },
    });
  }

  async create(pullRequestId: string, commitSha: string, ttlHours = 72) {
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + ttlHours);

    return this.prisma.deployment.create({
      data: {
        pullRequestId,
        commitSha,
        status: "queued",
        expiresAt,
      },
    });
  }

  async transitionStatus(id: string, newStatus: string) {
    const deployment = await this.prisma.deployment.findUnique({
      where: { id },
    });
    if (!deployment) throw new NotFoundException("Deployment not found");

    this.stateMachine.assertCanTransition(
      deployment.status as any,
      newStatus as any,
    );

    const updateData: Record<string, unknown> = { status: newStatus };

    if (newStatus === "cloning") updateData.startedAt = new Date();
    if (newStatus === "ready") updateData.completedAt = new Date();
    if (newStatus === "destroyed") updateData.destroyedAt = new Date();

    return this.prisma.deployment.update({
      where: { id },
      data: updateData as any,
    });
  }

  async updatePreviewUrl(id: string, previewUrl: string) {
    return this.prisma.deployment.update({
      where: { id },
      data: { previewUrl },
    });
  }

  async updateContainerInfo(
    id: string,
    containerId: string,
    imageTag: string,
  ) {
    return this.prisma.deployment.update({
      where: { id },
      data: { containerId, imageTag },
    });
  }

  async cancelPreviousDeployments(pullRequestId: string, excludeId: string) {
    return this.prisma.deployment.updateMany({
      where: {
        pullRequestId,
        id: { not: excludeId },
        status: { in: ["queued", "cloning", "building", "starting", "health_checking"] as any },
      },
      data: { status: "cancelled" },
    });
  }

  async markExpired() {
    return this.prisma.deployment.updateMany({
      where: {
        status: "ready" as any,
        expiresAt: { lte: new Date() },
      },
      data: { status: "destroying" },
    });
  }

  async redeploy(id: string) {
    await this.findOne(id);
    return this.prisma.deployment.update({
      where: { id },
      data: { status: "queued" as any, startedAt: null, completedAt: null },
    });
  }

  async destroy(id: string) {
    return this.transitionStatus(id, "destroying");
  }
}

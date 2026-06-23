import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service.js";

@Injectable()
export class PullRequestsService {
  constructor(private readonly prisma: PrismaService) {}

  async upsert(
    repositoryId: string,
    githubPullRequestNumber: number,
    data: {
      headSha: string;
      headBranch: string;
      baseBranch: string;
      state?: string;
    },
  ) {
    const existing = await this.prisma.pullRequest.findFirst({
      where: {
        repositoryId,
        githubPullRequestNumber,
      },
    });

    if (existing) {
      return this.prisma.pullRequest.update({
        where: { id: existing.id },
        data: {
          headSha: data.headSha,
          headBranch: data.headBranch,
          baseBranch: data.baseBranch,
          state: data.state ?? existing.state,
          closedAt: data.state === "closed" ? new Date() : existing.closedAt,
        },
      });
    }

    return this.prisma.pullRequest.create({
      data: {
        repositoryId,
        githubPullRequestNumber,
        headSha: data.headSha,
        headBranch: data.headBranch,
        baseBranch: data.baseBranch,
        state: data.state ?? "open",
      },
    });
  }

  async findById(id: string) {
    return this.prisma.pullRequest.findUnique({
      where: { id },
      include: { repository: true, deployments: true },
    });
  }

  async findByRepoAndNumber(repositoryId: string, prNumber: number) {
    return this.prisma.pullRequest.findFirst({
      where: { repositoryId, githubPullRequestNumber: prNumber },
      include: { repository: true, deployments: true },
    });
  }

  async markClosed(id: string) {
    return this.prisma.pullRequest.update({
      where: { id },
      data: { state: "closed", closedAt: new Date() },
    });
  }
}

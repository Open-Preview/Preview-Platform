import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../database/prisma.service.js";

@Injectable()
export class RepositoriesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll() {
    return this.prisma.repository.findMany({
      orderBy: { createdAt: "desc" },
    });
  }

  async findOne(id: string) {
    const repo = await this.prisma.repository.findUnique({
      where: { id },
    });
    if (!repo) throw new NotFoundException("Repository not found");
    return repo;
  }

  async findPullRequests(id: string) {
    const repo = await this.findOne(id);
    return this.prisma.pullRequest.findMany({
      where: { repositoryId: repo.id },
      orderBy: { createdAt: "desc" },
      include: {
        deployments: {
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    });
  }

  async upsert(githubRepositoryId: number, owner: string, name: string) {
    return this.prisma.repository.upsert({
      where: { githubRepositoryId },
      update: { owner, name },
      create: { githubRepositoryId, owner, name },
    });
  }
}

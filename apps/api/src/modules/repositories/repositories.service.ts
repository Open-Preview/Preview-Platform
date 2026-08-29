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

  /**
   * `installationId` is what lets anything outside a webhook handler talk to
   * GitHub about this repository: the TTL cleaner and the dashboard actions
   * have no payload to read it from.
   */
  async upsert(
    githubRepositoryId: number,
    owner: string,
    name: string,
    options: { installationId?: number; defaultBranch?: string } = {},
  ) {
    const { installationId, defaultBranch } = options;

    // Undefined keys are omitted by Prisma, so a payload without an
    // installation cannot blank out one already stored.
    const fields = {
      owner,
      name,
      githubInstallationId: installationId,
      defaultBranch,
    };

    return this.prisma.repository.upsert({
      where: { githubRepositoryId },
      update: fields,
      create: { githubRepositoryId, ...fields },
    });
  }
}

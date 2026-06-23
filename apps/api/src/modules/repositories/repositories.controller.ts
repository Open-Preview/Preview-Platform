import { Controller, Get, Param } from "@nestjs/common";
import { RepositoriesService } from "./repositories.service.js";

@Controller("api/repositories")
export class RepositoriesController {
  constructor(private readonly repositoriesService: RepositoriesService) {}

  @Get()
  async findAll() {
    return this.repositoriesService.findAll();
  }

  @Get(":id")
  async findOne(@Param("id") id: string) {
    return this.repositoriesService.findOne(id);
  }

  @Get(":id/pull-requests")
  async findPullRequests(@Param("id") id: string) {
    return this.repositoriesService.findPullRequests(id);
  }
}

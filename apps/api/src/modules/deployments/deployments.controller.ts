import { Controller, Get, Param, Post } from "@nestjs/common";
import { DeploymentsService } from "./deployments.service.js";

@Controller("api/deployments")
export class DeploymentsController {
  constructor(private readonly deploymentsService: DeploymentsService) {}

  @Get()
  async findAll() {
    return this.deploymentsService.findAll();
  }

  @Get(":id")
  async findOne(@Param("id") id: string) {
    return this.deploymentsService.findOne(id);
  }

  @Get(":id/builds")
  async findBuilds(@Param("id") id: string) {
    return this.deploymentsService.findBuilds(id);
  }

  @Post(":id/actions/redeploy")
  async redeploy(@Param("id") id: string) {
    return this.deploymentsService.redeploy(id);
  }

  @Post(":id/actions/destroy")
  async destroy(@Param("id") id: string) {
    return this.deploymentsService.destroy(id);
  }
}

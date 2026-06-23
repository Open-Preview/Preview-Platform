import { Module } from "@nestjs/common";
import { BuildsService } from "./builds.service.js";
import { BuildQueueService } from "./build-queue.service.js";

@Module({
  providers: [BuildsService, BuildQueueService],
  exports: [BuildsService, BuildQueueService],
})
export class BuildsModule {}

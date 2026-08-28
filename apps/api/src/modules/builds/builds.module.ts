import { Module } from "@nestjs/common";
import { AppConfigModule } from "../../config/config.module.js";
import { BuildsService } from "./builds.service.js";
import { BuildQueueService } from "./build-queue.service.js";

@Module({
  imports: [AppConfigModule],
  providers: [BuildsService, BuildQueueService],
  exports: [BuildsService, BuildQueueService],
})
export class BuildsModule {}

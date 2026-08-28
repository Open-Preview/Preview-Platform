import { Module } from "@nestjs/common";
import { HealthController } from "./health.controller.js";
import { BuildsModule } from "../builds/builds.module.js";

@Module({
  imports: [BuildsModule],
  controllers: [HealthController],
})
export class HealthModule {}

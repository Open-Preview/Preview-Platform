import { Module } from "@nestjs/common";
import { DeploymentsController } from "./deployments.controller.js";
import { DeploymentsService } from "./deployments.service.js";
import { DeploymentStateMachine } from "./deployment-state-machine.js";

@Module({
  controllers: [DeploymentsController],
  providers: [DeploymentsService, DeploymentStateMachine],
  exports: [DeploymentsService, DeploymentStateMachine],
})
export class DeploymentsModule {}

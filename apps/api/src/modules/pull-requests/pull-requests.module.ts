import { Module } from "@nestjs/common";
import { PullRequestsService } from "./pull-requests.service.js";

@Module({
  providers: [PullRequestsService],
  exports: [PullRequestsService],
})
export class PullRequestsModule {}

import { Module } from "@nestjs/common";
import { GithubController } from "./github.controller.js";
import { GithubService } from "./github.service.js";
import { GithubWebhookGuard } from "./github-webhook.guard.js";
import { AppConfigModule } from "../../config/config.module.js";
import { RepositoriesModule } from "../repositories/repositories.module.js";
import { PullRequestsModule } from "../pull-requests/pull-requests.module.js";
import { DeploymentsModule } from "../deployments/deployments.module.js";
import { BuildsModule } from "../builds/builds.module.js";
import { GithubReporterModule } from "./github-reporter.module.js";

@Module({
  imports: [
    AppConfigModule,
    RepositoriesModule,
    PullRequestsModule,
    DeploymentsModule,
    BuildsModule,
    GithubReporterModule,
  ],
  controllers: [GithubController],
  providers: [GithubService, GithubWebhookGuard],
})
export class GithubModule {}

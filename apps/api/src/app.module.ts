import { Module } from "@nestjs/common";
import { AppConfigModule } from "./config/config.module.js";
import { DatabaseModule } from "./database/database.module.js";
import { RepositoriesModule } from "./modules/repositories/repositories.module.js";
import { PullRequestsModule } from "./modules/pull-requests/pull-requests.module.js";
import { DeploymentsModule } from "./modules/deployments/deployments.module.js";
import { BuildsModule } from "./modules/builds/builds.module.js";
import { GithubModule } from "./modules/github/github.module.js";
import { HealthModule } from "./modules/health/health.module.js";

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    RepositoriesModule,
    PullRequestsModule,
    DeploymentsModule,
    BuildsModule,
    GithubModule,
    HealthModule,
  ],
})
export class AppModule {}

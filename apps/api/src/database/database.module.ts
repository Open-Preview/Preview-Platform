import { Global, Module } from "@nestjs/common";
import { PrismaService } from "./prisma.service.js";
import { AppConfigModule } from "../config/config.module.js";

@Global()
@Module({
  imports: [AppConfigModule],
  providers: [PrismaService],
  exports: [PrismaService],
})
export class DatabaseModule {}

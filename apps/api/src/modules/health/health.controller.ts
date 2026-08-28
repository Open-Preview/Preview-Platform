import { Controller, Get } from "@nestjs/common";
import { BuildQueueService } from "../builds/build-queue.service.js";

@Controller("health")
export class HealthController {
  constructor(private readonly buildQueue: BuildQueueService) {}

  @Get()
  async health() {
    const timestamp = new Date().toISOString();

    // Check Redis connectivity via BullMQ
    const redisConnected = await this.buildQueue.pingRedis();
    const redisStatus: "connected" | "disconnected" = redisConnected ? "connected" : "disconnected";

    return {
      status: redisStatus === "connected" ? "healthy" : "unhealthy",
      timestamp,
      services: {
        api: "up",
        redis: redisStatus,
      },
    };
  }
}

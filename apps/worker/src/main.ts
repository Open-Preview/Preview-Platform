import { Worker } from "bullmq";
import { handleBuildPreview } from "./jobs/build-preview.job.js";
import { handleCleanupPreview } from "./jobs/cleanup-preview.job.js";
import { TtlCleaner } from "./cleanup/ttl-cleaner.js";
import { OrphanCleaner } from "./cleanup/orphan-cleaner.js";
import { prisma } from "./services/prisma.service.js";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";

async function main() {
  console.log("Worker starting...");

  await prisma.$connect();
  console.log("Connected to database");

  const buildWorker = new Worker("preview-builds", handleBuildPreview, {
    connection: { url: REDIS_URL },
    concurrency: 2,
  });

  const cleanupWorker = new Worker("preview-cleanup", handleCleanupPreview, {
    connection: { url: REDIS_URL },
    concurrency: 2,
  });

  buildWorker.on("completed", (job) => {
    console.log(`Build job ${job.id} completed`);
  });

  buildWorker.on("failed", (job, err) => {
    console.error(`Build job ${job?.id} failed:`, err.message);
  });

  cleanupWorker.on("completed", (job) => {
    console.log(`Cleanup job ${job.id} completed`);
  });

  cleanupWorker.on("failed", (job, err) => {
    console.error(`Cleanup job ${job?.id} failed:`, err.message);
  });

  const ttlCleaner = new TtlCleaner();
  ttlCleaner.start();

  const orphanCleaner = new OrphanCleaner();
  orphanCleaner.start();

  console.log("Workers listening for jobs...");

  process.on("SIGINT", async () => {
    console.log("\nShutting down...");
    ttlCleaner.destroy();
    orphanCleaner.destroy();
    await buildWorker.close();
    await cleanupWorker.close();
    await prisma.$disconnect();
    process.exit(0);
  });

  process.on("SIGTERM", async () => {
    console.log("\nShutting down...");
    ttlCleaner.destroy();
    orphanCleaner.destroy();
    await buildWorker.close();
    await cleanupWorker.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("Worker failed to start:", err);
  process.exit(1);
});

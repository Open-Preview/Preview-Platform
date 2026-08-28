/**
 * Stage A end-to-end smoke test (task A8).
 *
 *   pnpm --filter @preview-platform/worker smoke
 *   pnpm --filter @preview-platform/worker smoke -- --cleanup <deploymentId>
 *
 * Packages examples/vite-react into a throwaway local git repository, creates
 * the Repository/PullRequest/Deployment/Build rows a webhook would have
 * created, and enqueues a real BuildPreviewJob. Requires the infra stack
 * (postgres, redis, traefik) and a running worker.
 */
import { Queue } from "bullmq";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PrismaClient } from "@prisma/client";
import type { BuildPreviewJob, CleanupPreviewJob } from "@preview-platform/shared";

const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6379";
const WORKSPACE_DIR = process.env.PREVIEW_WORKSPACE_DIR ?? "./workspace";
const EXAMPLE_DIR = resolve(import.meta.dirname, "../../../examples/vite-react");
const PR_NUMBER = 1;

const prisma = new PrismaClient();

function git(args: string[], cwd: string): string {
  return execFileSync("git", args, { cwd, stdio: "pipe", shell: false, encoding: "utf-8" }).trim();
}

/** Copies the example app into a scratch directory and commits it. */
function packageExampleRepo(): { cloneUrl: string; sha: string } {
  // Deliberately outside PREVIEW_WORKSPACE_DIR: the worker wipes its own clone
  // directory before fetching, and would otherwise delete the fixture it is
  // being asked to clone from.
  const srcDir = resolve(WORKSPACE_DIR, "..", ".smoke-fixture");
  rmSync(srcDir, { recursive: true, force: true });
  mkdirSync(srcDir, { recursive: true });

  cpSync(EXAMPLE_DIR, srcDir, {
    recursive: true,
    filter: (src) => !/node_modules|[\\/]dist([\\/]|$)|\.turbo/.test(src),
  });

  git(["init", "--quiet", "--initial-branch", "main"], srcDir);
  git(["config", "user.email", "smoke@preview-platform.local"], srcDir);
  git(["config", "user.name", "Preview Platform Smoke Test"], srcDir);
  // Serving a shallow fetch of a local repo requires uploadpack to allow it.
  git(["config", "uploadpack.allowAnySHA1InWant", "true"], srcDir);
  git(["add", "."], srcDir);
  git(["commit", "--quiet", "-m", "smoke test fixture"], srcDir);

  return {
    cloneUrl: pathToFileURL(srcDir).href,
    sha: git(["rev-parse", "HEAD"], srcDir),
  };
}

async function enqueueBuild() {
  const { cloneUrl, sha } = packageExampleRepo();
  console.log(`Packaged ${EXAMPLE_DIR} at ${sha.slice(0, 7)}`);

  const repository = await prisma.repository.upsert({
    where: { githubRepositoryId: 999_000 },
    update: {},
    create: {
      githubRepositoryId: 999_000,
      owner: "preview-platform",
      name: "vite-react",
      defaultBranch: "main",
    },
  });

  const existingPr = await prisma.pullRequest.findFirst({
    where: { repositoryId: repository.id, githubPullRequestNumber: PR_NUMBER },
  });

  const pullRequest = existingPr
    ? await prisma.pullRequest.update({
        where: { id: existingPr.id },
        data: { headSha: sha, state: "open", closedAt: null },
      })
    : await prisma.pullRequest.create({
        data: {
          repositoryId: repository.id,
          githubPullRequestNumber: PR_NUMBER,
          headSha: sha,
          headBranch: "feat/smoke",
          baseBranch: "main",
        },
      });

  const deployment = await prisma.deployment.create({
    data: { pullRequestId: pullRequest.id, commitSha: sha, status: "queued" },
  });
  await prisma.build.create({ data: { deploymentId: deployment.id, status: "queued" } });

  const job: BuildPreviewJob = {
    deploymentId: deployment.id,
    repository: {
      cloneUrl,
      owner: repository.owner,
      name: repository.name,
      defaultBranch: repository.defaultBranch,
    },
    pullRequest: {
      number: PR_NUMBER,
      headSha: sha,
      headBranch: "feat/smoke",
      baseBranch: "main",
    },
    config: {
      build: { context: ".", dockerfile: "Dockerfile" },
      runtime: { port: 80, healthcheck: "/", timeoutMinutes: 5 },
      preview: { ttlHours: 72 },
    },
    github: { installationId: 0 },
  };

  const queue = new Queue("preview-builds", { connection: { url: REDIS_URL } });
  await queue.add("build-preview", job);
  await queue.close();

  const host = `pr-${PR_NUMBER}.vite-react.${process.env.PREVIEW_BASE_DOMAIN ?? "preview.localhost"}`;
  console.log(`\nEnqueued build for deployment ${deployment.id}`);
  console.log(`Watch:   docker logs -f <worker>  (or the pnpm dev output)`);
  console.log(`Verify:  curl -H "Host: ${host}" http://localhost/`);
  console.log(`Destroy: pnpm --filter @preview-platform/worker smoke -- --cleanup ${deployment.id}`);
}

async function enqueueCleanup(deploymentId: string) {
  const deployment = await prisma.deployment.findUnique({ where: { id: deploymentId } });
  if (!deployment) throw new Error(`No deployment ${deploymentId}`);

  const job: CleanupPreviewJob = {
    deploymentId: deployment.id,
    containerId: deployment.containerId,
    imageTag: deployment.imageTag ?? "unknown",
  };

  const queue = new Queue("preview-cleanup", { connection: { url: REDIS_URL } });
  await queue.add("cleanup-preview", job);
  await queue.close();
  console.log(`Enqueued cleanup for ${deployment.id}`);
}

const cleanupIndex = process.argv.indexOf("--cleanup");
const run = cleanupIndex === -1 ? enqueueBuild() : enqueueCleanup(process.argv[cleanupIndex + 1]);

run
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

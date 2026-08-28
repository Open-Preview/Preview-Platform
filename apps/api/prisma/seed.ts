import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/**
 * Seeds one repository, one open pull request and a handful of deployments in
 * different states, so the dashboard has something to render without a live
 * GitHub App installation.
 */
async function main() {
  const repository = await prisma.repository.upsert({
    where: { githubRepositoryId: 1 },
    update: {},
    create: {
      githubRepositoryId: 1,
      githubInstallationId: 1,
      owner: "preview-platform",
      name: "vite-react",
      defaultBranch: "main",
    },
  });

  const existingPr = await prisma.pullRequest.findFirst({
    where: { repositoryId: repository.id, githubPullRequestNumber: 1 },
  });

  const pullRequest =
    existingPr ??
    (await prisma.pullRequest.create({
      data: {
        repositoryId: repository.id,
        githubPullRequestNumber: 1,
        headSha: "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678",
        headBranch: "feat/example",
        baseBranch: "main",
        state: "open",
      },
    }));

  // Wipe and recreate this PR's deployments so re-seeding stays idempotent.
  await prisma.build.deleteMany({
    where: { deployment: { pullRequestId: pullRequest.id } },
  });
  await prisma.deployment.deleteMany({ where: { pullRequestId: pullRequest.id } });

  const now = Date.now();
  const hours = (n: number) => new Date(now + n * 3_600_000);

  const ready = await prisma.deployment.create({
    data: {
      pullRequestId: pullRequest.id,
      commitSha: pullRequest.headSha,
      status: "ready",
      previewUrl: "http://pr-1.vite-react.preview.localhost",
      containerId: "seedcontainer01",
      imageTag: "preview-vite-react-a1b2c3d:latest",
      startedAt: hours(-1),
      completedAt: hours(-1),
      expiresAt: hours(71),
    },
  });

  const failed = await prisma.deployment.create({
    data: {
      pullRequestId: pullRequest.id,
      commitSha: "0f1e2d3c4b5a69788796a5b4c3d2e1f098765432",
      status: "failed",
      startedAt: hours(-4),
      completedAt: hours(-4),
    },
  });

  const building = await prisma.deployment.create({
    data: {
      pullRequestId: pullRequest.id,
      commitSha: "1122334455667788990011223344556677889900",
      status: "building",
      startedAt: new Date(),
    },
  });

  await prisma.build.createMany({
    data: [
      { deploymentId: ready.id, status: "completed", exitCode: 0, startedAt: hours(-1), completedAt: hours(-1) },
      { deploymentId: failed.id, status: "failed", exitCode: 1, startedAt: hours(-4), completedAt: hours(-4) },
      { deploymentId: building.id, status: "running", startedAt: new Date() },
    ],
  });

  console.log(
    `Seeded ${repository.owner}/${repository.name} PR #${pullRequest.githubPullRequestNumber} with 3 deployments`,
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

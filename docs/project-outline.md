# Project Organization and Tech Stack Plan

## Overview

This project is a server application that connects to a CI/CD workflow and creates temporary UI preview environments for pull requests. The goal is to let nontechnical team members view frontend changes without needing to build the application locally and without requiring the project to be deployed to a permanent staging or production environment.

The application acts as a middle ground between local development and full deployment.

A typical workflow would be:

1. A developer opens or updates a pull request.
2. The preview platform receives a GitHub webhook event.
3. The platform queues a build job.
4. A worker checks out the pull request commit.
5. The worker builds and runs the UI application.
6. The platform creates a temporary preview URL.
7. The platform attaches that preview URL to the pull request.
8. Reviewers can open the preview URL and inspect the UI changes.
9. When the pull request is closed or merged, the preview environment is destroyed.

---

## Repository Strategy

### Recommended Starting Point: Monorepo

Although this project could eventually be divided into multiple repositories, the best starting point is a **monorepo**.

The project will likely have several tightly connected pieces:

* Backend API
* Worker service
* Dashboard frontend
* Shared TypeScript types
* GitHub integration logic
* Preview configuration schema
* Infrastructure files
* Documentation
* Example applications

Keeping these pieces in one repository makes early development much easier. The architecture will likely change frequently at the beginning, and a monorepo allows easier refactoring across services and packages.

### Why Not Start With Multiple Repositories?

Multiple repositories can be useful later, but they create overhead early:

* Separate CI pipelines
* Separate dependency management
* Harder local development
* Harder shared type management
* More coordination between services
* More complicated issue tracking
* More complex versioning

Since the project will initially be developed by one person or a small team, a monorepo provides the best balance between organization and development speed.

### When to Split Into Multiple Repositories

Splitting into multiple repositories may make sense later if:

* Different teams own different parts of the system.
* The API and worker have independent release cycles.
* The marketing site is maintained separately.
* A CLI or SDK becomes useful outside the main app.
* Public and private boundaries become important.
* Infrastructure code becomes sensitive.
* The project grows into multiple independent products.

Possible future repositories:

```text
preview-platform
preview-platform-infra
preview-platform-docs
preview-platform-examples
preview-platform-cli
```

However, the API, worker, dashboard, and shared packages should probably remain together for a long time.

---

## Recommended Initial Monorepo Structure

```text
preview-platform/
  apps/
    api/
    worker/
    dashboard/

  packages/
    shared/
    config-schema/

  infra/
    docker-compose/

  examples/
    vite-react/

  docs/
    architecture.md
    preview-yaml.md
    local-development.md

  package.json
  pnpm-workspace.yaml
  turbo.json
  README.md
```

This structure keeps the project simple while still separating the major responsibilities.

---

## Long-Term Monorepo Structure

As the project grows, the repository could expand into the following structure:

```text
preview-platform/
  apps/
    api/
    worker/
    dashboard/
    marketing/
    cli/

  packages/
    shared/
    config-schema/
    github/
    logger/
    ui/

  infra/
    docker-compose/
    terraform/
    traefik/

  docs/
    architecture/
    setup/
    security/

  examples/
    react-vite-app/
    nextjs-app/
    dockerized-spa/

  scripts/
    dev/
    deploy/
    cleanup/

  README.md
  package.json
  pnpm-workspace.yaml
  turbo.json
```

This gives the project clear internal boundaries without forcing early multi-repository complexity.

---

# Major Project Components

## 1. Backend API

The backend API is the control plane of the system.

Directory:

```text
apps/api/
```

### Responsibilities

The backend API should be responsible for:

* Receiving GitHub webhooks
* Verifying webhook signatures
* Managing repositories
* Managing pull requests
* Creating deployment records
* Queueing build jobs
* Exposing dashboard APIs
* Storing deployment state
* Updating GitHub comments and statuses
* Handling authentication later

The backend should not directly perform long-running build work. It should receive events, validate them, update the database, and enqueue jobs for the worker.

### Suggested Stack

```text
TypeScript
NestJS or Fastify
PostgreSQL
Prisma
Redis
BullMQ
Octokit
```

### NestJS vs Fastify

NestJS is a good choice if the goal is to build a structured, professional application. This project naturally fits into modules such as:

```text
GitHubModule
RepositoryModule
PullRequestModule
DeploymentModule
BuildQueueModule
AuthModule
LogsModule
```

Fastify is a good choice if the goal is to keep the backend lightweight with fewer framework abstractions.

For this project, **NestJS is a very reasonable choice** because the system will involve several domains, background jobs, authentication, integrations, and a dashboard API.

---

## 2. Worker Service

The worker should be separate from the API, even if it lives in the same repository.

Directory:

```text
apps/worker/
```

### Responsibilities

The worker should be responsible for:

* Pulling jobs from the queue
* Cloning repositories
* Checking out the target commit
* Building Docker images
* Starting preview containers
* Registering routes with the reverse proxy
* Running health checks
* Saving or streaming build logs
* Cleaning up old environments

The worker owns the operationally messy parts of the system.

### Why Separate the Worker From the API?

Builds can be:

* Slow
* Resource-intensive
* Failure-prone
* Cancellable
* Retried
* Dependent on Docker or other runtime tools

The API should remain responsive. It should not block on build work.

A good separation is:

```text
API:    "A deployment should exist."
Worker: "I made the deployment exist."
```

---

## 3. Dashboard Frontend

The dashboard is the internal product UI.

Directory:

```text
apps/dashboard/
```

### Initial Dashboard Pages

The dashboard could include:

* Repositories
* Pull requests
* Deployments
* Build logs
* Active previews
* Failed builds
* Settings
* Manual redeploy
* Manual destroy

### Suggested Stack

```text
React
Vite
TanStack Query
Tailwind CSS
shadcn/ui
```

### Vite vs Next.js

A Vite React app is a good fit because the dashboard will mostly be an authenticated client-side application that talks to the backend API.

Next.js may be useful if the dashboard and marketing site are combined, or if server-rendered pages are needed. However, for the initial dashboard, Vite is simpler.

The dashboard should communicate only with the backend API. It should not talk directly to GitHub, Docker, Traefik, or the database.

---

## 4. Marketing Site

The marketing site is optional at the beginning.

Directory:

```text
apps/marketing/
```

### Possible Pages

The marketing site could include:

* Home
* How it works
* Security
* Documentation
* Quickstart
* GitHub installation guide
* Preview configuration guide
* Roadmap

### Suggested Stack

```text
Astro
```

Astro is a good choice for a marketing site because it is simple, fast, and content-oriented.

However, the marketing site should probably be deferred until the core preview system works. The first priority should be building the API, worker, dashboard, and example app.

---

## 5. Shared Package

The shared package contains reusable types and utilities.

Directory:

```text
packages/shared/
```

### Responsibilities

The shared package could contain:

* TypeScript types
* API response types
* Deployment status enums
* Error codes
* Utility functions

Example:

```ts
export type DeploymentStatus =
  | "queued"
  | "cloning"
  | "building"
  | "starting"
  | "health_checking"
  | "ready"
  | "failed"
  | "destroying"
  | "destroyed";
```

Both the backend and dashboard can import the same deployment status definitions.

This is one of the strongest reasons to use a monorepo.

---

## 6. Config Schema Package

The config schema package defines the structure of the preview configuration file that lives inside user repositories.

Directory:

```text
packages/config-schema/
```

The project may use a file like:

```text
preview.yaml
```

Example:

```yaml
version: 1

build:
  context: .
  dockerfile: Dockerfile

runtime:
  port: 3000
  healthcheck: /
  timeoutMinutes: 30

preview:
  ttlHours: 72
```

### Responsibilities

The config schema package should define:

* Expected config format
* Validation rules
* Default values
* Error messages
* Versioning behavior

### Suggested Library

```text
Zod
```

Example schema:

```ts
import { z } from "zod";

export const PreviewConfigSchema = z.object({
  version: z.literal(1),
  build: z.object({
    context: z.string().default("."),
    dockerfile: z.string().default("Dockerfile"),
  }),
  runtime: z.object({
    port: z.number(),
    healthcheck: z.string().default("/"),
    timeoutMinutes: z.number().default(30),
  }),
  preview: z.object({
    ttlHours: z.number().default(72),
  }),
});
```

This package could eventually be used by:

* API
* Worker
* CLI
* Documentation examples
* Future GitHub Action

---

## 7. GitHub Integration Package

A GitHub integration package can wrap GitHub-specific behavior.

Directory:

```text
packages/github/
```

### Responsibilities

This package could handle:

* Verifying webhook payloads
* Parsing pull request events
* Creating or updating PR comments
* Creating check runs
* Creating deployments
* Updating deployment statuses
* Fetching repository metadata

This keeps GitHub-specific logic from spreading throughout the API and worker.

Later, if the project supports other providers, the system could add:

```text
packages/gitlab/
packages/bitbucket/
```

Or a more generic package:

```text
packages/scm/
```

With provider-specific implementations.

---

## 8. UI Component Package

The UI package is optional at first.

Directory:

```text
packages/ui/
```

This package becomes useful if the dashboard and marketing site share components.

Possible components:

* Button
* Card
* Badge
* Status pill
* Layout shell
* Code block
* Deployment status indicator

This should not be created too early unless there is real duplication between frontend apps.

---

## 9. Infrastructure Folder

Infrastructure files should live under:

```text
infra/
```

### Initial Infrastructure

At first, this might contain:

```text
infra/docker-compose/
  docker-compose.yml
  traefik.yml
```

The local development stack may include:

```text
API
Worker
PostgreSQL
Redis
Traefik
Docker runtime
```

### Future Infrastructure

Later, the infrastructure folder could include:

```text
infra/terraform/
  aws/
  digitalocean/
  fly/
  hetzner/
```

And:

```text
infra/traefik/
  dynamic-config.yml
  certs/
```

For the MVP, Docker Compose is enough.

---

## 10. Example Applications

Example applications are very important for this project.

Directory:

```text
examples/
```

Possible examples:

```text
examples/react-vite-app/
examples/nextjs-app/
examples/static-html-app/
examples/dockerized-spa/
```

Each example should include:

```text
Dockerfile
preview.yaml
README.md
```

These examples serve three purposes:

1. They act as test fixtures.
2. They make demos easier.
3. They help users understand how to configure their own projects.

A good demo flow would be:

```text
Open a PR against the example app.
The preview platform builds the PR.
The platform comments a preview URL.
The reviewer opens the preview URL.
```

---

# Recommended Tech Stack

## Monorepo Tooling

```text
pnpm workspaces
Turborepo
TypeScript project references
ESLint
Prettier
Vitest
Docker Compose
```

Root `package.json` example:

```json
{
  "scripts": {
    "dev": "turbo dev",
    "build": "turbo build",
    "test": "turbo test",
    "lint": "turbo lint",
    "format": "prettier --write ."
  }
}
```

`pnpm-workspace.yaml` example:

```yaml
packages:
  - "apps/*"
  - "packages/*"
```

---

## Backend

```text
TypeScript
NestJS
Prisma
PostgreSQL
Redis
BullMQ
Octokit
```

### Why PostgreSQL?

PostgreSQL is a good fit because the system will have many relational entities:

* Repositories
* Pull requests
* Deployments
* Builds
* Users
* Organizations
* GitHub installations
* Webhook deliveries
* Audit events
* Log metadata

### Why Redis?

Redis should be used for queues and ephemeral coordination.

It should not be the primary source of truth.

```text
PostgreSQL = durable state
Redis = queue and ephemeral coordination
```

---

## Worker

```text
TypeScript
BullMQ
Docker Engine API or shell commands initially
simple-git or raw git CLI
```

The worker can initially use shell commands for Docker and Git. This is simple and transparent.

Later, Docker interaction can be moved to a more structured Docker API wrapper if needed.

---

## Dashboard

```text
React
Vite
TanStack Query
Tailwind CSS
shadcn/ui
```

---

## Marketing Site

```text
Astro
```

The marketing site should be deferred until the core system works.

---

## Reverse Proxy

```text
Traefik
```

Traefik is useful because it can dynamically route traffic to containers using Docker labels.

A possible preview URL format:

```text
https://pr-184.my-app.preview.example.com
```

The request flow would be:

```text
Browser
  -> Traefik
  -> Preview container
```

---

## Local Orchestration

```text
Docker Compose
```

Docker Compose should be used for local development and the initial MVP deployment.

A local stack could include:

```text
api
worker
postgres
redis
traefik
```

---

## Config Validation

```text
Zod
```

Zod can validate `preview.yaml` after it is parsed.

---

## Testing

```text
Vitest
Supertest
Testcontainers, later
```

Recommended testing layers:

* Unit tests for config validation
* Unit tests for deployment state transitions
* Unit tests for GitHub event parsing
* API integration tests
* Worker integration tests
* End-to-end test with an example application

---

# Backend Organization

Inside `apps/api`, organize by domain:

```text
apps/api/src/
  main.ts
  app.module.ts

  modules/
    github/
      github.controller.ts
      github.service.ts
      github-webhook.guard.ts
      github.types.ts

    repositories/
      repositories.controller.ts
      repositories.service.ts

    pull-requests/
      pull-requests.service.ts

    deployments/
      deployments.controller.ts
      deployments.service.ts
      deployment-state-machine.ts

    builds/
      builds.service.ts
      build-queue.service.ts

    logs/
      logs.controller.ts
      logs.service.ts

    auth/
      auth.module.ts
      auth.service.ts

  database/
    prisma.service.ts

  common/
    errors/
    guards/
    config/
    logger/
```

The API should mostly manage records and enqueue jobs. It should not run Docker directly.

---

# Worker Organization

Inside `apps/worker`:

```text
apps/worker/src/
  main.ts

  jobs/
    build-preview.job.ts
    cleanup-preview.job.ts
    redeploy-preview.job.ts

  services/
    git.service.ts
    docker.service.ts
    preview-runtime.service.ts
    healthcheck.service.ts
    log-stream.service.ts
    github-status.service.ts

  runners/
    docker-runner.ts

  cleanup/
    ttl-cleaner.ts
    orphan-cleaner.ts
```

The worker is responsible for turning desired deployment state into actual running infrastructure.

---

# Dashboard Organization

Inside `apps/dashboard`:

```text
apps/dashboard/src/
  app/
    routes/
      repositories/
      deployments/
      settings/

  components/
    deployments/
      DeploymentStatusBadge.tsx
      DeploymentLogs.tsx
      PreviewLinkCard.tsx

    repositories/
      RepositoryList.tsx
      RepositorySettingsForm.tsx

    layout/
      AppShell.tsx
      Sidebar.tsx

  lib/
    api-client.ts
    auth.ts

  hooks/
    useDeployments.ts
    useRepository.ts

  types/
```

The dashboard should be a clean client for the backend API.

---

# Marketing Site Organization

Inside `apps/marketing`:

```text
apps/marketing/src/
  pages/
    index.astro
    docs.astro
    security.astro
    how-it-works.astro

  components/
    Hero.astro
    FeatureGrid.astro
    ArchitectureDiagram.astro
```

Early pages could include:

```text
/
 /how-it-works
 /security
 /docs
 /docs/quickstart
 /docs/preview-yaml
```

Documentation is especially important because developers need to understand how to configure their repositories for previews.

---

# Data Model

The initial system could include the following core entities.

## Repository

```text
id
githubInstallationId
githubRepositoryId
owner
name
defaultBranch
configuration
createdAt
```

## Pull Request

```text
id
repositoryId
githubPullRequestNumber
headSha
headBranch
baseBranch
state
createdAt
closedAt
```

## Deployment

```text
id
pullRequestId
commitSha
status
previewUrl
containerId
imageTag
createdAt
startedAt
completedAt
expiresAt
destroyedAt
```

## Build

```text
id
deploymentId
status
queueJobId
startedAt
completedAt
exitCode
logLocation
```

---

# Deployment State Machine

A deployment should move through clear states:

```text
QUEUED
  -> CLONING
  -> BUILDING
  -> STARTING
  -> HEALTH_CHECKING
  -> READY

Any active state
  -> FAILED

READY
  -> DESTROYING
  -> DESTROYED
```

Newer commits should supersede older deployments.

Example:

```text
Commit A build starts.
Commit B is pushed.
Commit A is cancelled or marked obsolete.
Commit B becomes the desired deployment.
```

This prevents stale previews from being treated as the current preview for a pull request.

---

# CI/CD for This Project

The project should eventually dogfood its own preview system, but the initial project still needs standard CI.

On pull request:

```text
install dependencies
lint
typecheck
test
build
```

Later:

```text
build dashboard preview
build marketing preview
build API Docker image
run integration tests
```

Eventually, the platform can preview itself, which would make for a strong demo.

---

# Suggested Implementation Phases

## Phase 1: Local Proof of Concept

Build a command-line workflow that:

1. Accepts a Git repository URL and commit SHA.
2. Clones the repository.
3. Builds its Dockerfile.
4. Starts the container.
5. Routes traffic through Traefik.
6. Prints a preview URL.
7. Destroys the preview on command.

This validates the core infrastructure before adding GitHub integration.

---

## Phase 2: GitHub MVP

Add:

* GitHub App installation
* Signed webhook processing
* Pull request opened event
* Pull request synchronized event
* Pull request closed event
* Queue-based builds
* PR status update
* Persistent PR comment
* Cleanup on PR closure
* TTL expiration
* Build logs

---

## Phase 3: Usable Internal Product

Add:

* Dashboard
* Authentication
* Manual redeployment
* Manual destroy
* Concurrency controls
* Resource quotas
* Better failure messages
* Repository-specific configuration
* Basic metrics
* Audit logs

---

## Phase 4: Differentiated Product

Add one or two focused differentiators:

* Visual UI annotation
* Screenshot comparison
* Monorepo-aware builds
* Full-stack environment templates
* Kubernetes or ECS execution
* Organization-level access control

---

# Suggested Starting Stack

For the first serious version:

```text
Monorepo:
  pnpm workspaces
  Turborepo

Backend:
  TypeScript
  NestJS
  Prisma
  PostgreSQL
  Redis
  BullMQ
  Octokit

Worker:
  TypeScript
  BullMQ
  Docker Engine API or shell commands initially
  simple-git or raw git CLI

Dashboard:
  React
  Vite
  TanStack Query
  Tailwind CSS
  shadcn/ui

Marketing:
  Astro, later
  or skip initially

Proxy:
  Traefik

Local orchestration:
  Docker Compose

Config validation:
  Zod

Testing:
  Vitest
  Supertest
  Testcontainers later
```

---

# Recommended First Version Structure

The first version should start with:

```text
preview-platform/
  apps/
    api/
    worker/
    dashboard/

  packages/
    shared/
    config-schema/

  infra/
    docker-compose/

  examples/
    vite-react/

  docs/
    architecture.md
    preview-yaml.md
    local-development.md

  package.json
  pnpm-workspace.yaml
  turbo.json
  README.md
```

Skip the marketing site at first unless product/design work is especially motivating. The first priority should be making the preview platform actually work.

---

# Main Design Principle

Do not start with many repositories.

Start with:

```text
One monorepo containing multiple deployable apps.
```

This gives the project the best of both worlds:

```text
One repository for easy development.
Multiple apps for clean architecture.
Shared packages for consistency.
Clear boundaries for future extraction.
```

The project should feel like a small platform, not a collection of disconnected scripts.

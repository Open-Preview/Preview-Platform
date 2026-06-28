# Preview Platform — MVP Implementation Plan

## Overview

Build a monorepo (pnpm + Turborepo) containing API (NestJS), Worker (TypeScript), Dashboard (React/Vite), shared packages, and Docker Compose infra. The system receives GitHub webhooks, queues build jobs, clones repos, builds Docker images, routes previews through Traefik, and cleans up on PR close or TTL expiry.

## Build Order (8 Phases)

Each phase validates the one before it. Build in exactly this order.

### Phase 0 — Monorepo Scaffolding
- Root `package.json` with `dev`, `build`, `test`, `lint`, `format` scripts
- `pnpm-workspace.yaml` → `apps/*`, `packages/*`
- `turbo.json` with pipeline definitions
- `tsconfig.base.json` (project references)
- ESLint + Prettier at root
- `.gitignore` (node_modules, dist, .env, coverage)
- `packages/shared/` — stub `package.json`
- `packages/config-schema/` — `package.json` + Zod schema for `preview.yaml`
- Verify: `pnpm install`, `pnpm build`, `pnpm test` all pass

### Phase 1 — Infrastructure & Data Model
- `infra/docker-compose/docker-compose.yml`:
  - `postgres:16-alpine` (5432)
  - `redis:7-alpine` (6379)
  - `traefik:v3.0` (80, 8080 dashboard)
  - `api` stub (depends on postgres, redis)
  - `worker` stub (depends on redis, mounts docker socket + workspace volume)
- `apps/api/prisma/schema.prisma`:
  - `Repository`, `PullRequest`, `Deployment` (with status enum), `Build`
  - Prisma seed script for test data
  - `prisma.service.ts` wrapper
- `packages/config-schema/src/index.ts` — full Zod validation of `preview.yaml`
- Verify: `docker compose up -d`, `npx prisma db push`, Prisma client compiles

### Phase 2 — Worker CLI (Local PoC)
- `apps/worker/` scaffold with TypeScript + Vitest
- `git.service.ts` — `cloneRepo(url, ref, workDir)`, uses `simple-git` or raw git CLI
- `docker.service.ts` — `buildImage`, `startContainer` (with Traefik labels), `stopContainer`, `removeImage` via Docker CLI
- `healthcheck.service.ts` — `waitForHealth(url, timeout, interval)` via fetch
- `config-reader.service.ts` — reads & validates `preview.yaml` via `@preview-platform/config-schema`
- `preview-runtime.service.ts` — generates preview URL, sets Traefik Docker labels
- CLI entry point with commands: `build`, `start`, `stop`, `status`, `logs`
- `examples/vite-react/` — example app with `Dockerfile` + `preview.yaml`
- **Verify:** Clone a real repo, build its Dockerfile, start container, curl Traefik-routed URL, destroy everything

### Phase 3 — API (Control Plane)
- `apps/api/` NestJS scaffold with `nest-cli.json`
- `config/` module — Zod env validation (`DATABASE_URL`, `REDIS_URL`, `GITHUB_*`, `PREVIEW_BASE_DOMAIN`, `PORT`)
- `database/` module — Prisma service (global module)
- Domain modules (each: `.module.ts`, `.controller.ts`, `.service.ts`):
  - `repositories/` — CRUD for dashboard
  - `pull-requests/` — manage PR records
  - `deployments/` — create/update/transition, pure state machine for valid transitions
  - `builds/` — create build records, `build-queue.service.ts` (BullMQ producer on `preview-builds` queue)
  - `github/` — `POST /api/github/webhook` endpoint, `github-webhook.guard.ts` (verify `X-Hub-Signature-256`)
- **Verify:** `pnpm dev` starts API, webhook endpoint responds, BullMQ shows enqueued jobs

### Phase 4 — Worker as Queue Consumer
- Refactor worker `main.ts` from CLI to BullMQ consumer (connects to Redis, listens on `preview-builds`)
- `build-preview.job.ts` handler:
  1. Update deployment → `CLONING` (direct DB write)
  2. Clone repo at commit SHA
  3. Read & validate `preview.yaml`
  4. Build Docker image
  5. Start container with Traefik labels
  6. Health check
  7. Success → `READY` with preview URL; Failure → `FAILED`
  8. Post GitHub PR comment + update commit status
- `cleanup-preview.job.ts` handler: `DESTROYING` → stop container → remove image → `DESTROYED`
- **Key design decision:** Worker writes directly to the DB (shared Prisma client) for deployment/build status updates. This is simpler than HTTP callbacks for MVP and avoids circular dependencies. It only writes to `Deployment` and `Build` tables — never to `Repository` or `PullRequest`.
- **Verify:** Manually enqueue a job via Redis CLI, watch worker pick it up, clone, build, start, health-check, update DB

### Phase 5 — GitHub Webhook Integration
- GitHub App setup docs (register app, generate private key, subscribe to `pull_request` events, install on test repos)
- `github-webhook.guard.ts` — verify `X-Hub-Signature-256`
- `github.service.ts` handlers:
  - `pull_request.opened`: upsert repo → upsert PR → create deployment (QUEUED) → create build → enqueue job → post PR comment ("⏳ Preview building...") → set commit status (pending)
  - `pull_request.synchronized`: mark old deployments superseded → new deployment for new `headSha` → enqueue new build
  - `pull_request.closed`: mark PR closed → enqueue cleanup → update comment → update status
- `github-comment.service.ts` — `findOrCreateComment`, `updateComment` via Octokit (maintains one comment per PR via `<!-- preview-platform -->` marker)
- `github-status.service.ts` — `setCommitStatus` via Octokit
- **Design decision:** Worker also makes GitHub API calls (using same installation tokens) for real-time progress updates. API creates initial comment/status synchonously.
- **Verify:** Open a PR against test repo → webhook arrives → deployment created → worker builds → comment appears → status updates → close PR → cleanup happens

### Phase 6 — Dashboard
- `apps/dashboard/` Vite + React + TypeScript scaffold
- Tailwind CSS + shadcn/ui setup
- `api-client.ts` — TanStack Query + fetch wrapper for API
- Pages: `/repositories`, `/repositories/:id`, `/deployments`, `/deployments/:id`
- Components: `DeploymentStatusBadge`, `PreviewLinkCard`, `BuildLogViewer`, `AppShell`, `RepositoryCard`
- API endpoints (must exist in API):
  - `GET /api/repositories`, `/api/repositories/:id`
  - `GET /api/repositories/:id/pull-requests`
  - `GET /api/deployments`, `/api/deployments/:id`
  - `GET /api/deployments/:id/builds/:buildId/logs`
  - `POST /api/deployments/:id/actions/redeploy`, `.../destroy`
- Dashboard imports `DeploymentStatus` from `@preview-platform/shared`
- **Verify:** Dashboard shows test PR's deployment, status updates live, preview link works, manual actions work

### Phase 7 — TTL & Cleanup
- `ttl-cleaner.ts`: runs every 5min (configurable), queries `WHERE status = 'READY' AND expires_at < NOW()`, enqueues cleanup jobs
- `orphan-cleaner.ts`: lists Docker containers with `preview-platform-managed=true` label, cross-references active deployments, cleans orphans
- Registered in worker `main.ts` as `setInterval` loops (or BullMQ repeatable jobs)
- **Verify:** Set deployment `expiresAt` to 5 min ago → TTL cleaner picks it up → container destroyed → status = `DESTROYED`

## Connection Contracts

### API → Worker (BullMQ)
```typescript
interface BuildPreviewJob {
  deploymentId: string;
  repository: { cloneUrl: string; owner: string; name: string; defaultBranch: string };
  pullRequest: { number: number; headSha: string; headBranch: string; baseBranch: string };
  config: { build: { context: string; dockerfile: string }; runtime: { port: number; healthcheck: string; timeoutMinutes: number }; preview: { ttlHours: number } };
  github: { installationId: number };
}
interface CleanupPreviewJob { deploymentId: string; containerId: string | null; imageTag: string }
```

### Worker → Database
- Direct Prisma writes to `Deployment` and `Build` tables only
- Reads from all tables
- Never writes to `Repository` or `PullRequest`

### Worker → Docker/Traefik
Containers started with these labels:
```
traefik.enable=true
traefik.http.routers.preview-{id}.rule=Host(`pr-{prNumber}.{repoName}.preview.localhost`)
traefik.http.routers.preview-{id}.entrypoints=web
traefik.http.services.preview-{id}.loadbalancer.server.port={runtime.port}
```

## Git Strategy
- **Phases 0-2:** Direct commits to `main` (single developer, nobody to conflict with)
- **Phases 3-7:** Feature branches + squash merges to `main`
  - `feat/api-core`, `feat/worker-consumer`, `feat/github-webhooks`, `feat/dashboard`, `feat/ttl-cleanup`
- Conventional commits: `feat:`, `fix:`, `chore:`
- Tag MVP: `v0.1.0-mvp`

## Environment Variables
| Variable | Used By | Purpose |
|---|---|---|
| `DATABASE_URL` | API, Worker | Prisma connection |
| `REDIS_URL` | API, Worker | BullMQ backend |
| `PREVIEW_BASE_DOMAIN` | API, Worker | URL generation |
| `GITHUB_APP_ID` | API, Worker | GitHub App |
| `GITHUB_PRIVATE_KEY` | API, Worker | GitHub App auth |
| `GITHUB_WEBHOOK_SECRET` | API | Webhook verification |
| `PORT` | API | Listen port (3001) |
| `PREVIEW_WORKSPACE_DIR` | Worker | Clone location |
| `CLEANUP_INTERVAL_MS` | Worker | TTL check frequency |

## Risk Mitigations
- **Docker-in-Docker:** Mount host `/var/run/docker.sock` — standard pattern
- **Port conflicts:** Don't bind host ports for previews; use Docker networking + Traefik labels only
- **Duplicate jobs:** Idempotent operations — check deployment status before acting
- **GitHub rate limits:** Always use App installation tokens
- **Disk growth:** Worker cleans clone dirs after build; TTL cleaner handles rest

## Verification Milestones
| Phase | Milestone |
|---|---|
| 0 | `pnpm build` compiles, `pnpm test` passes |
| 1 | `docker compose up`, `prisma db push` creates tables |
| 2 | CLI clones, builds, starts, health-checks, destroys a real app |
| 3 | API starts, webhook endpoint 200s, jobs appear in Redis |
| 4 | Enqueued job triggers worker; DB updates through full state machine |
| 5 | Real PR → real webhook → real build → real preview URL → real cleanup |
| 6 | Dashboard shows all deployments with live status |
| 7 | Expired previews auto-destroy without manual action |

# Preview Platform — MVP Completion Plan

> Status as of 2026-08-27. This plan picks up where `mvp-implementation-plan.md` left off.
> That document described how to build the MVP from zero; this one closes the gap between
> what was actually built and a working, verifiable MVP.
>
> **Current state:** `pnpm build` compiles. `pnpm test` fails (no tests exist). The system has
> never completed a single end-to-end preview. Two of the five MVP features from
> `features.md` — "Attach preview URL to PR" and "Show logs" — have no implementation.

## How to use this document

Work is grouped into six stages, **A through F**, ordered by dependency. Stage A must come
first: nothing downstream is verifiable until one preview actually builds and serves traffic.
Stages B and C are the two missing MVP features. D fixes lifecycle correctness, E adds the
safety net, F is polish.

Every task has an ID (`A3`, `C2`, …), the files it touches, and an acceptance check. Tasks
within a stage are ordered but mostly independent; tasks across stages are not.

---

## Stage A — Make it run end to end

**Goal:** one real PR-shaped input produces a container serving traffic through Traefik, and
`docker compose up` starts the whole stack. This stage is the Phase 2 verification milestone
that was skipped during the original build.

**Status: complete (2026-08-27).** A1–A8 all pass. Three findings worth carrying forward:

- **Traefik v3.0 cannot talk to Docker Engine 29.x.** Its Docker provider fails with
  `Failed to retrieve information of the docker client and server host`, discovers no
  containers, and 404s every request — with correct labels and networking. Both compose files
  are now pinned to `traefik:v3.7`. This would have blocked every preview on any current
  Docker install.
- **Clone directories are per deployment.** `GitService` used to derive the target directory
  from the clone URL's last path segment, so two concurrent builds of one repository (worker
  `concurrency: 2`) would clobber each other's working tree. Callers now pass an explicit
  target and the job clones into `workspace/{deploymentId}`.
- **Preview containers no longer use `--rm`.** Their logs have to survive a crash for C2, so
  cleanup and the orphan cleaner both `stop` and `rm` explicitly.

### A1. [done] Fix Traefik label interpolation

**File:** `apps/worker/src/services/preview-runtime.service.ts:17-19`

The label keys are written in double quotes containing `${previewId}`, so they are emitted
literally — every preview registers the same Traefik router named `preview-${previewId}` and
they collide. Change the keys to template literals (backticks).

While here, add the `traefik.docker.network` label so Traefik resolves the correct network when
the container is attached to more than one, and keep `preview-platform-managed=true` (the
orphan cleaner depends on it).

**Accept:** a unit test asserts `getTraefikLabels("abc123", "app", 7, 80)` returns a key
`traefik.http.routers.preview-abc123.rule` — not a key containing a literal `${`. See E1.

### A2. [done] Stop shelling out with string concatenation

**File:** `apps/worker/src/services/docker.service.ts` (all methods)

Every Docker call is built by joining strings and run through `execSync`, which routes through
a shell. The Traefik rule value contains backticks and parentheses — under `sh` the backticks
trigger command substitution and the parentheses are a syntax error, so `docker run` fails
before it starts. Repo names and branch names also flow into these strings unescaped.

Replace `execSync(string)` with `execFileSync("docker", argv, { shell: false })` throughout:
`buildImage`, `startContainer`, `stopContainer`, `removeImage`, `containerExists`,
`listManagedContainers`, `getContainerLogs`. Same treatment for
`apps/worker/src/services/git.service.ts`, which interpolates a repo URL into a shell command
and uses `cd x && …` chaining in `cloneCommit` — use `execFileSync` with `cwd`.

**Accept:** starting a container with a Traefik host rule succeeds; a repo named
`foo;whoami` cannot execute anything.

### A3. [done] Health-check without depending on wildcard DNS

**File:** `apps/worker/src/jobs/build-preview.job.ts:96-107`

The worker polls `http://pr-N.repo.preview.localhost/`, which requires wildcard DNS for
`.preview.localhost` pointing at Traefik. That does not resolve from inside the worker
container, so every build would hang for the full `timeoutMinutes` and then fail.

> **Implemented differently from the original wording here.** The plan said to health-check
> `http://{containerName}:{port}` directly over the Docker network. That works inside compose
> but breaks the other supported workflow — infra in Docker, API and worker on the host with
> `pnpm dev` — where container names do not resolve either.
>
> What shipped instead: probe Traefik's `web` entrypoint (`PREVIEW_ROUTER_URL`, default
> `http://localhost`, set to `http://traefik` in compose) with the preview hostname sent as an
> explicit `Host` header. This works from both locations and has the side benefit of verifying
> the routing path a real visitor takes, not just the container's own port. It uses `node:http`
> rather than `fetch` because undici treats `Host` as a forbidden header.

The Traefik URL remains the *published* `previewUrl` written to the DB.

**Accept:** health check returns true within seconds for `examples/vite-react` (nginx on :80).

### A4. [done] Stop hardcoding the Docker network name

**Files:** `apps/worker/src/jobs/build-preview.job.ts:79`,
`infra/docker-compose/docker-compose.yml`, `infra/docker-compose/docker-compose.infra.yml`,
`.env.example`

The worker attaches containers to `preview-platform_default`. Compose derives the project name
from the containing directory, so the real network is `docker-compose_default`. Fix both ends:
declare an explicit network in compose with `name: preview-platform`, and read the name in the
worker from a new `PREVIEW_NETWORK` env var (default `preview-platform`).

**Accept:** `docker network ls` shows `preview-platform`; a started preview container appears
in `docker network inspect preview-platform`.

### A5. [done] Write the missing service Dockerfiles

**New files:** `apps/api/Dockerfile`, `apps/worker/Dockerfile`

`docker-compose.yml` builds both and neither exists, so `docker compose up` fails immediately.
(The untracked `docker-compose.infra.yml` appears to be a workaround for this — keep it as the
"infra only, services run on host" development mode and document both.)

Both are multi-stage pnpm workspace builds from the repo root context:

- Enable corepack, `pnpm install --frozen-lockfile`, build the workspace deps, prune to prod.
- Run `prisma generate` in the build stage (see A6).
- **The worker image additionally needs `docker-cli` and `git` installed** — it shells out to
  both.
- Non-root user where practical; note that the worker needs access to the mounted socket.

**Accept:** `docker compose -f infra/docker-compose/docker-compose.yml up --build` brings up
postgres, redis, traefik, api, and worker with no failing container.

### A6. [done] Add `prisma generate` to the build pipeline

**Files:** `apps/api/package.json`, `apps/worker/package.json`, `turbo.json`

Nothing runs `prisma generate`. Builds currently succeed only because the client happens to
already exist in `node_modules`; a fresh clone will fail. Add a `db:generate` script to both
packages, make `build` depend on it, and mark the generated client as a turbo output so it
caches correctly.

**Accept:** `rm -rf node_modules && pnpm install && pnpm build` succeeds from clean.

### A7. [done] Real migrations and a seed script

**Files:** `apps/api/prisma/migrations/**` (new), `apps/api/prisma/seed.ts` (new),
`apps/api/package.json`

The schema has only ever been applied with `db push`; there is no migration history, so there
is no repeatable way to stand up or evolve a database. Generate the initial migration
(`prisma migrate dev --name init`) and add the seed script Phase 1 called for: one repository,
one open PR, and a few deployments in varied states so the dashboard has content without a
live GitHub App.

**Accept:** `prisma migrate deploy` against an empty database creates all four tables;
`prisma db seed` populates the dashboard.

### A8. [done] End-to-end smoke run (the actual milestone)

Manually enqueue a `BuildPreviewJob` for `examples/vite-react` (a small script under
`scripts/`), and watch it through `cloning → building → starting → health_checking → ready`.
Then `curl` the Traefik-routed preview URL and get the example app's HTML back. Then enqueue
the cleanup job and confirm the container and image are gone.

**Accept:** the full status progression is visible in the DB, `curl` returns 200 from the
preview URL, and cleanup leaves no container behind. **Do not start Stage B until this passes.**

---

## Stage B — Close the GitHub loop

**Goal:** implement "Attach preview URL to PR". `octokit` is already a dependency and is
imported nowhere in the codebase — there are currently zero GitHub API calls.

**Status: implemented (2026-08-29), partly unverified.** B1, B2 and B8 are verified end to
end. B3–B7 are implemented and unit-tested, but their acceptance criteria call for a
*registered GitHub App* and a test repository, which only the account owner can create — so
the "open a real PR and watch the comment appear" half of B6, the private clone in B7, and the
live `repos.get()` in B3 are still outstanding. Following `docs/github-app-setup.md` closes
them in about ten minutes.

Design decisions and findings:

- **The GitHub code went into `packages/github-integration`**, the option this plan floated,
  rather than being duplicated. Both the API (which posts the first comment) and the worker
  (which updates it) need all of it, and the worker has no Nest DI — so the package is plain
  framework-agnostic classes, and the API wraps them in a single provider
  (`github-reporter.module.ts`).
- **Everything routes through one `PreviewReporter.report()` call** that brings the comment and
  the commit status in line with a deployment state. It never throws, and it no-ops when the
  app is unconfigured, so the platform still runs end to end with no GitHub credentials at all.
- **`prisma generate` was racing itself under turbo.** `api#build` ran it *and* `worker#build`
  depended on `api#db:generate`, so two processes wrote the same client concurrently and
  `pnpm build` failed intermittently on Windows. The build script no longer generates;
  `api#build` now declares the same dependency the worker build does, and the API Dockerfile
  gained the explicit `prisma generate` it had been getting for free.
- **The API now refuses to start under `NODE_ENV=production` with no webhook secret**, because
  the guard's development bypass would otherwise leave the endpoint open. The compose stack
  sets `NODE_ENV=development` explicitly, since the image ships as production.
- **No schema change was needed for the comment.** It is found by its
  `<!-- preview-platform -->` marker, so there is no comment id to keep in sync, and a comment
  a human deletes is simply recreated.

### B1. [done] Fix webhook signature verification

**Files:** `apps/api/src/main.ts`, `apps/api/src/modules/github/github-webhook.guard.ts:18`

The guard computes its HMAC over `JSON.stringify(request.body)` — the re-serialized body, not
the bytes GitHub signed. Create the app with `NestFactory.create(AppModule, { rawBody: true })`
and verify against `request.rawBody`. Keep `timingSafeEqual`, but compare buffers of equal
length (hash both sides, or length-check first).

Note the current behaviour: with `GITHUB_WEBHOOK_SECRET` unset the guard returns `true`, so
**the webhook endpoint is unauthenticated today**. Keep the dev bypass, but log a loud warning
at boot when the secret is absent so it can never be mistaken for configured.

**Accept:** a request signed with the real algorithm passes; a tampered body is rejected.

### B2. [done] Persist the installation ID

**Files:** `apps/api/src/modules/repositories/repositories.service.ts`,
`apps/api/src/modules/github/github.service.ts`

`Repository.githubInstallationId` exists in the schema and is never written. Pass
`payload.installation.id` through `upsert()` so installation tokens can be minted from a
repository record alone — the TTL cleaner and the dashboard actions have no webhook payload to
read from.

**Accept:** after a `pull_request.opened` webhook, the repository row has a non-null
`githubInstallationId`.

### B3. [done] GitHub App auth module

**New:** `apps/api/src/modules/github/github-app.service.ts`, plus a worker-side equivalent at
`apps/worker/src/services/github-app.service.ts` (or lift both into a shared
`packages/github-integration` if the duplication grates — the outline anticipates that package).

Mint installation access tokens from `GITHUB_APP_ID` + `GITHUB_PRIVATE_KEY` via Octokit's App
auth, cache them until expiry, and expose `getInstallationOctokit(installationId)`.

**Accept:** a unit test with a mocked token endpoint, plus manual verification that
`octokit.rest.repos.get()` succeeds against the test repo.

### B4. [done] PR comment service

**New:** `apps/api/src/modules/github/github-comment.service.ts` (+ worker access)

One comment per PR, located by a `<!-- preview-platform -->` HTML marker:
`findOrCreateComment(installationId, owner, repo, prNumber, body)` and `updateComment(...)`.
The body renders deployment state: building / ready with the preview URL and expiry / failed
with a link to the dashboard's log view (C4).

**Accept:** opening a PR produces exactly one comment; three status transitions edit that same
comment rather than adding new ones.

### B5. [done] Commit status service

**New:** `apps/api/src/modules/github/github-status.service.ts` (+ worker access)

`setCommitStatus(installationId, owner, repo, sha, state, targetUrl, description)` with the
context `preview-platform`. `pending` on enqueue, `success` with the preview URL on ready,
`failure` on failure.

**Accept:** the PR's checks area shows the `preview-platform` status moving pending → success.

### B6. [done] Wire both into the API and the worker

**Files:** `apps/api/src/modules/github/github.service.ts`,
`apps/worker/src/jobs/build-preview.job.ts`, `apps/worker/src/jobs/cleanup-preview.job.ts`

Per the original plan's design decision: the API posts the initial comment and pending status
synchronously when it enqueues; the worker updates both as the build progresses and on terminal
states. Cleanup edits the comment to say the preview was destroyed.

GitHub calls must never fail a build — wrap each in a try/catch that logs and continues. A
preview that works but failed to comment is a degraded success, not a failure.

**Accept:** open a real PR against a test repo → comment appears within seconds → preview URL
lands in that same comment when ready → status turns green.

### B7. [done] Clone private repositories with an installation token

**Files:** `apps/worker/src/services/git.service.ts`,
`apps/worker/src/jobs/build-preview.job.ts`

The worker clones `repository.cloneUrl` verbatim, so only public repos work. Inject a token
into the clone URL (`https://x-access-token:{token}@github.com/...`), and make sure the token
never reaches a log line or an error message — redact before logging.

**Accept:** a private test repo clones successfully; no token substring appears in worker
output.

### B8. [done] GitHub App setup documentation

**New:** `docs/github-app-setup.md`

Register the app, required permissions (contents: read, pull requests: write, statuses: write),
subscribe to `pull_request`, generate the private key, how to format it for the env var,
webhook URL and secret, installing on a test repo, and using a tunnel (smee/ngrok) for local
development.

**Accept:** someone else can follow it start to finish without asking questions.

---

## Stage C — Builds and logs

**Goal:** implement "Show logs and status". Status works; logs are a stub string
(`builds.service.ts:26`) with no route behind them.

### C1. Worker owns the Build record

**File:** `apps/worker/src/jobs/build-preview.job.ts`

The worker never touches the `Build` table — every build row sits at `queued` with null
timestamps forever, which contradicts the Worker→DB contract in the original plan. Set
`running` + `startedAt` at job start, and `completed`/`failed` + `completedAt` + `exitCode` at
the end. The job payload needs the `buildId`, so add it to `BuildPreviewJob` in
`packages/shared/src/index.ts` and set it in `github.service.ts`.

**Accept:** after a build, the build row has a terminal status, both timestamps, and an exit
code.

### C2. Capture build and container logs

**Files:** `apps/worker/src/services/docker.service.ts`, `build-preview.job.ts`, new
`apps/worker/src/services/log-store.service.ts`

`getContainerLogs()` exists and is called from nowhere. Stream `docker build` output (switch
that call to `spawn` so output can be consumed incrementally rather than buffered by
`execFileSync`) plus container startup logs to a file under a configurable `PREVIEW_LOG_DIR`,
and record the path in `Build.logLocation`. A file per build is right for the MVP; object
storage is a post-MVP concern.

Capture logs on the failure path too — a failed build with no logs is the case where logs
matter most.

**Accept:** a failing Dockerfile produces a readable log file whose path is in the DB.

### C3. Logs API endpoint

**Files:** `apps/api/src/modules/deployments/deployments.controller.ts`,
`apps/api/src/modules/builds/builds.service.ts`

Add `GET /api/deployments/:id/builds/:buildId/logs` — the route the original plan specified and
the only consumer of the existing dead `findBuildLogs()` method. Read from `logLocation`,
return `{ buildId, logs }`, 404 when the build does not belong to the deployment. Cap the
response size and support a `?tail=` parameter.

**Accept:** the endpoint returns real log text for a completed build.

### C4. Dashboard log viewer

**Files:** `apps/dashboard/src/lib/api-client.ts`,
`apps/dashboard/src/pages/DeploymentDetailPage.tsx`, new
`apps/dashboard/src/components/deployments/BuildLogViewer.tsx`

Monospace, scrollable, follows the tail while a build is in flight. Poll while the deployment
is in a non-terminal state; stop when it settles.

**Accept:** watching a build from the dashboard shows output arriving without a manual refresh.

---

## Stage D — Lifecycle correctness

**Goal:** the paths that are wired but wrong. Each of these silently does nothing or corrupts
state today.

### D1. Make Redeploy and Destroy real

**Files:** `apps/api/src/modules/deployments/deployments.service.ts:120,128`,
`deployments.module.ts`

Both dashboard buttons only mutate a DB row. Neither enqueues a job — `DeploymentsModule` does
not even import `BuildsModule`. Destroy leaves a row stuck in `destroying` with the container
still running; redeploy sets `queued` and nothing ever picks it up.

Import `BuildsModule`, and have both actions build and enqueue the same job payloads
`github.service.ts` builds. That payload construction is duplicated three times already —
extract a `buildJobPayload(deployment)` helper and use it at every call site.

**Accept:** clicking Destroy stops the container; clicking Redeploy produces a new build.

### D2. Supersede previous deployments properly

**File:** `apps/api/src/modules/github/github.service.ts` (`handlePrSynchronized`)

`cancelPreviousDeployments` only flips DB rows to `cancelled`. The previous container keeps
running, keeps its Traefik hostname, and — because container names are deterministic
(`preview-{repo}-pr-{n}`) — the *second push to any PR* fails on a name collision.

On synchronize, enqueue a cleanup job for each superseded deployment that has a container,
before enqueuing the new build. Consider including the commit SHA in the container name as
belt-and-braces.

**Accept:** two pushes to the same PR produce two successful sequential previews, with the
first container gone.

### D3. Cancellation signal for in-flight builds

**Files:** `apps/worker/src/jobs/build-preview.job.ts`, `apps/api/.../github.service.ts`

A superseded deployment whose build is already running keeps going and then writes `ready` over
a `cancelled` row. Add a status re-check at each stage boundary in the job — if the deployment
is no longer in the expected state, abort and clean up. Belt-and-braces: also remove the
pending BullMQ job when it has not started yet.

**Accept:** pushing twice in quick succession leaves exactly one `ready` deployment.

### D4. Share the state machine with the worker

**Files:** `apps/api/src/modules/deployments/deployment-state-machine.ts` →
`packages/shared/src/`, and all worker `prisma.deployment.update` call sites

The worker writes statuses with raw Prisma updates and no validation, so the state machine is
enforced on exactly one of the two writers. Move the transition table into `packages/shared`
(it is pure and has no Nest dependency beyond the `@Injectable` decorator) and have the worker
validate through it too.

Fix the table while moving it: `failed → destroying` is missing, which makes destroying a
failed deployment throw a 500 — a case the dashboard hits routinely. Also decide explicitly
whether `cancelled → destroying` is allowed (it should be: cancelled deployments can own
containers).

**Accept:** destroying a failed deployment succeeds; an invalid transition throws from either
service.

### D5. Idempotency on webhook redelivery

**File:** `apps/api/src/modules/github/github.service.ts`

GitHub redelivers webhooks. `opened`/`reopened` unconditionally creates a new deployment and
build, so a redelivery doubles them. Before creating, check for an existing non-terminal
deployment for the same `pullRequestId` + `commitSha` and return that instead.

**Accept:** delivering the same webhook payload twice creates one deployment.

### D6. Clean up clone directories on success

**File:** `apps/worker/src/jobs/build-preview.job.ts`

Clone dirs are removed on failure but not on success — the risk-mitigation section of the
original plan calls for exactly this. Remove the clone after a successful image build.

**Accept:** the workspace volume does not grow by one repo per build.

---

## Stage E — Quality gates

**Goal:** meet Phase 0's own exit criteria, which are currently red.

### E1. A real test suite

**New:** `*.test.ts` alongside the units below, plus `vitest.config.ts` per package.

`pnpm test` currently *fails* — vitest exits 1 with "No test files found" in both `api` and
`worker`. Start with the pure logic, which is where the highest-value bugs are hiding:

- `preview-runtime.getTraefikLabels` — would have caught A1 on the first run.
- `deployment-state-machine` — every transition, valid and invalid.
- `config-reader.parseSimpleYaml` — the example file, a file with comments, a malformed file.
- `github-webhook.guard` — a correct signature, a tampered body, a missing header.
- `docker.service` argv construction — assert the argv array, with no shell involved (A2).

Then one integration test per job handler with Docker and Prisma mocked.

**Accept:** `pnpm test` exits 0 with meaningful coverage of the pure modules.

### E2. ESLint

**New:** `eslint.config.js` at root (flat config), `lint` scripts in each package.

Phase 0 called for ESLint; there is none, and `turbo lint` reports "No tasks were executed".
TypeScript rules + import ordering + `no-floating-promises` (relevant given how much of this
codebase is async fire-and-forget).

**Accept:** `pnpm lint` runs and passes across all packages.

### E3. CI

**New:** `.github/workflows/ci.yml`

Install → build → lint → test on push and PR, with postgres and redis service containers so
Prisma-dependent tests can run. Cache the pnpm store.

**Accept:** a PR against this repo shows a green check.

### E4. Dockerfile lint and image sanity

Optional but cheap: `hadolint` on the two new Dockerfiles in CI, plus a step that confirms both
images build.

---

## Stage F — Polish and hardening

Small, individually quick, mostly independent. Batch them.

- **F1.** `apps/api/src/main.ts:13` hardcodes `listen(3001)` and ignores `ConfigService.port`,
  which is parsed and then unused. Inject the config service and use it. Same for the CORS
  origin.
- **F2.** Env loading is accidental — nothing imports dotenv; `apps/api/.env` is picked up as a
  side effect of importing Prisma Client. It works today and will break silently if that ever
  changes. Load it explicitly (`@nestjs/config`, or a `dotenv` import at the top of `main.ts`),
  and do the same in the worker.
- **F3.** Replace the hand-rolled YAML parser in `config-reader.service.ts` with `js-yaml`. Its
  own comment says "for production, use js-yaml"; it handles exactly the example file's shape
  and breaks on nested maps or lists.
- **F4.** `config-reader.readConfig` swallows validation errors and returns `null`, silently
  falling back to defaults — a typo'd `preview.yaml` produces a mysteriously wrong preview.
  Surface the Zod error and fail the build with the validation message.
- **F5.** `/health` only pings Redis. Add a database check, and split `/health/live` from
  `/health/ready` if compose healthchecks are going to depend on it.
- **F6.** Remove `:ro` from the docker socket mounts in compose, or document it honestly — a
  read-only socket mount does **not** restrict Docker API access, so it currently reads as
  security that is not there.
- **F7.** Extract the duplicated `StatusBadge` from `DeploymentsPage.tsx` and
  `DeploymentDetailPage.tsx` into `components/deployments/DeploymentStatusBadge.tsx`, and give
  the dashboard the `components/`, `hooks/`, `types/` structure the outline describes. Type the
  api-client against `@preview-platform/shared` instead of `any`.
- **F8.** Poll deployment status on the dashboard's list and detail pages while any deployment
  is non-terminal, so "status updates live" (the Phase 6 milestone) is actually true.
- **F9.** Add a `PREVIEW_CONCURRENCY` env var instead of the hardcoded `concurrency: 2` in the
  worker, and actually read `CLEANUP_INTERVAL_MS` (documented in `.env.example`, never used) in
  the TTL cleaner.
- **F10.** Structured logging. Every service uses bare `console.log`. Adopt one logger (`pino`)
  with the deployment ID as a bound field, so a single preview's lifecycle can be traced.
- **F11.** Rewrite the root `README.md` (two lines today): what this is, how to run it locally
  in both modes (infra-only vs full compose), how to configure `preview.yaml`, and a pointer to
  `docs/github-app-setup.md`.
- **F12.** Document `preview.yaml` properly in `docs/preview-yaml.md` — every field, defaults,
  and a worked example — since repository authors are the ones who have to write it.
- **F13.** The seed entry lives in `apps/api/package.json` under a `prisma` key, which Prisma 6
  warns is deprecated and Prisma 7 removes. Move it to a `prisma.config.ts`. (Surfaced by the
  `migrate deploy` that runs at API container start.)

---

## Explicitly out of scope for the MVP

These appear in `project-outline.md` as long-term structure and should **not** be built now.
Listed so their absence is not re-flagged as a gap:

`apps/marketing`, `packages/ui`, `packages/github-integration` (unless B3 makes it natural),
the `auth/` module and dashboard authentication, `common/{errors,guards,logger}` beyond what
F10 needs, `redeploy-preview.job.ts` as a distinct job type (D1 reuses the build job),
`runners/docker-runner.ts` (that abstraction only pays off with a second runtime target),
Kubernetes/production infra, and multi-tenant concerns.

---

## Milestones

| Milestone | Definition of done |
|---|---|
| **M1 — It runs** ✅ | Stage A complete. `docker compose up --build` starts everything; a manually enqueued job produces a container reachable through Traefik; cleanup removes it. |
| **M2 — It talks to GitHub** | Stage B complete. A real PR on a test repo gets a comment with a working preview URL and a green commit status, with no manual intervention. |
| **M3 — It is observable** | Stage C complete. Build logs are captured, served, and visible in the dashboard for both successful and failed builds. |
| **M4 — It is correct** | Stage D complete. Repeated pushes, closes, redeploys, and destroys all behave, including on webhook redelivery. |
| **M5 — It is defensible** | Stage E complete. `pnpm build && pnpm lint && pnpm test` green locally and in CI. |
| **M6 — v0.1.0-mvp** | Stage F complete, README and setup docs written, tag `v0.1.0-mvp`. |

## Branching

Following the strategy in `mvp-implementation-plan.md` — feature branches, squash merges,
conventional commits:

| Branch | Stage |
|---|---|
| `fix/preview-runtime-and-docker` | A1–A4 |
| `feat/service-dockerfiles` | A5–A8 |
| `feat/github-integration` | B1–B8 |
| `feat/build-logs` | C1–C4 |
| `fix/deployment-lifecycle` | D1–D6 |
| `chore/tests-lint-ci` | E1–E4 |
| `chore/mvp-polish` | F1–F12 |

Uncommitted work currently sits in the tree (the `health/` module, `docker-compose.infra.yml`,
and edits across seven API files). Commit that first, on its own branch, before starting A1 —
it is unrelated to everything below and will otherwise muddy the diffs.

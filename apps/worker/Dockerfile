# Build context is the repository root:
#   docker build -f apps/worker/Dockerfile .
FROM node:22-alpine AS builder

RUN apk add --no-cache openssl && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /app

COPY . .
RUN pnpm install --frozen-lockfile
# The worker has no schema of its own; the Prisma client generated from the
# API's schema is shared through the pnpm store.
RUN pnpm --filter @preview-platform/api exec prisma generate
RUN pnpm --filter @preview-platform/worker... build

FROM node:22-alpine AS runtime

# docker-cli and git are not conveniences here: the worker shells out to both
# to clone repositories and build/run preview images.
RUN apk add --no-cache openssl docker-cli git && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV NODE_ENV=production
WORKDIR /app

COPY --from=builder /app /app

# Runs as root so it can reach the mounted docker socket. Anything with access
# to that socket is root on the host regardless, which is the accepted trade of
# the docker-socket approach.
CMD ["node", "apps/worker/dist/main.js"]

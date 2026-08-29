# Build context is the repository root:
#   docker build -f apps/api/Dockerfile .
FROM node:22-alpine AS builder

# openssl is required by Prisma's query engine on alpine.
RUN apk add --no-cache openssl && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /app

COPY . .
RUN pnpm install --frozen-lockfile
# `api...` = the api package plus the workspace packages it depends on.
# The Prisma client is generated, not vendored, and the build imports it.
RUN pnpm --filter @preview-platform/api exec prisma generate
RUN pnpm --filter @preview-platform/api... build

FROM node:22-alpine AS runtime

RUN apk add --no-cache openssl && corepack enable
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
ENV NODE_ENV=production
WORKDIR /app

# The whole tree is copied rather than a pruned production install: pnpm's
# node_modules is a symlink farm into .pnpm, which does not survive being
# copied piecemeal. Slimming this down is a post-MVP concern — the Prisma CLI
# is also needed at boot to apply migrations.
COPY --from=builder /app /app

EXPOSE 3001
CMD ["sh", "-c", "pnpm --filter @preview-platform/api exec prisma migrate deploy && node apps/api/dist/main.js"]

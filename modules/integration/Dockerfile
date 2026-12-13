# Build from the monorepo root:
#   docker build -f modules/integration/Dockerfile .

FROM node:26-slim AS build
WORKDIR /app

# Toolchain for native addons without prebuilds (utf-8-validate, bufferutil)
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
# mongodb-memory-server (common's test dependency) would download MongoDB binaries otherwise
ENV MONGOMS_DISABLE_POSTINSTALL=1

# Workspace manifests first so the dependency layer stays cached across source changes
COPY package.json yarn.lock .yarnrc.yml tsconfig-base.json ./
COPY types ./types
COPY .yarn/releases ./.yarn/releases
# Node 26 images no longer bundle yarn, use the repository's pinned release
RUN printf '#!/bin/sh\nexec node /app/.yarn/releases/yarn-*.cjs "$@"\n' > /usr/local/bin/yarn \
    && chmod +x /usr/local/bin/yarn
# Yarn needs every workspace manifest of the project (update when adding a module)
COPY modules/backend/package.json ./modules/backend/
COPY modules/backend-auth/package.json ./modules/backend-auth/
COPY modules/backend-mqtt/package.json ./modules/backend-mqtt/
COPY modules/client-sdk/package.json ./modules/client-sdk/
COPY modules/common/package.json ./modules/common/
COPY modules/entrypoint/package.json ./modules/entrypoint/
COPY modules/frontend/package.json ./modules/frontend/
COPY modules/integration/package.json ./modules/integration/
RUN yarn workspaces focus integration

COPY modules/common ./modules/common
COPY modules/client-sdk ./modules/client-sdk
COPY modules/integration ./modules/integration
RUN yarn workspace integration build \
    && yarn workspaces focus integration --production \
    && rm -rf .yarn/cache .yarn/install-state.gz

FROM node:26-slim

ENV PATH="${PATH}:/root/.local/bin"

# Ping is required for tizen, catt for chromecast
RUN apt-get update \
    && apt-get install -y --no-install-recommends pipx inetutils-ping \
    && rm -rf /var/lib/apt/lists/* \
    && pipx install catt

# NODE_TLS_REJECT_UNAUTHORIZED replaces Deno's --unsafely-ignore-certificate-errors (self-signed devices like UniFi)
ENV NODE_ENV=production \
    STORAGE_PATH=/app/local-storage \
    NODE_TLS_REJECT_UNAUTHORIZED=0

COPY --from=build /app /app
WORKDIR /app/modules/integration

CMD ["node", "dist/index.js", "--config", "/config.yaml"]

# Packs the natively built integration, run from the monorepo root:
#   yarn workspace integration build && ci/jenkins/bundle-integration.sh
#   docker build -f modules/integration/Dockerfile .

FROM node:26-slim AS deps
WORKDIR /app

# Toolchain for native addons without prebuilds (utf-8-validate, bufferutil)
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

# Node 26 images no longer bundle yarn, use the repository's pinned release
RUN printf '#!/bin/sh\nexec node /app/.yarn/releases/yarn-*.cjs "$@"\n' > /usr/local/bin/yarn \
    && chmod +x /usr/local/bin/yarn

ADD integration.tar.gz ./
RUN yarn workspaces focus integration --production \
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

COPY --from=deps /app /app
WORKDIR /app/modules/integration

CMD ["node", "dist/index.js", "--config", "/config.yaml"]

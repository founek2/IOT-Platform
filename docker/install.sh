#!/bin/bash
# Unpacks assets.zip (ci/jenkins/bundle-zip.sh) and installs production dependencies of the server
set -e

unzip -q assets.zip
rm assets.zip

# backport compatibility for react-scripts v3
cp modules/frontend/build/service-worker.js modules/frontend/build/sw.js

# The bundle carries .yarnrc.yml + .yarn/releases, so the global yarn delegates to the pinned
# release, which installs exactly the yarn.lock versions. Only the server (entrypoint) and the
# workspaces it depends on (backend*, common, logger) get their production dependencies.
yarn workspaces focus entrypoint --production
rm -rf .yarn/cache .yarn/install-state.gz ~/.yarn/berry

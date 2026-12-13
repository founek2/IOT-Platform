#!/usr/bin/env bash
# Builds and pushes the integration image (modules/integration) for amd64 + arm64
# from integration.tar.gz made by ci/jenkins/bundle-integration.sh.
# Usage: docker-publish-integration.sh <channel tag>   e.g. "latest" (release) or "latest-beta" (develop)
set -e

channel="${1:?channel tag required (latest | latest-beta)}"
name="docker-registry-write.iotdomu.cz/iot-platform/integration"
hash=$(git rev-parse --short HEAD)

if [ "$channel" = "latest" ]; then
    tag="$hash"
else
    tag="$hash-${channel#latest-}"
fi

ci/jenkins/docker-buildx.sh -f modules/integration/Dockerfile -t "$name:$tag" -t "$name:$channel" .

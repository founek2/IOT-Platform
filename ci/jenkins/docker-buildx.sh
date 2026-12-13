#!/usr/bin/env bash
# Multi-arch build + push used by every image: docker-buildx.sh [docker buildx build args...]
set -e

builder="iot-platform"
platforms="linux/amd64,linux/arm64"

# Reuse one builder instead of creating a new one on every run
docker buildx inspect "$builder" > /dev/null 2>&1 || docker buildx create --name "$builder"

docker buildx build --builder "$builder" --platform "$platforms" --push --progress plain "$@"

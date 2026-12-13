#!/usr/bin/env bash
# Builds the server image from assets.zip made by ci/jenkins/bundle-zip.sh
set -e

tag=$(git describe --abbrev=0)
name=founek2/iot-platform
name_private="docker-registry-write.iotdomu.cz/iot-platform/server"

ci/jenkins/docker-buildx.sh \
    -t "$name:$tag" -t "$name:latest" -t "$name_private:$tag" -t "$name_private:latest" .

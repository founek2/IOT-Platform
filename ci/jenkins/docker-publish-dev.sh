#!/usr/bin/env bash
# Builds the server dev image from assets.zip made by ci/jenkins/bundle-zip.sh
set -e

tag=$(git describe --abbrev=0)
name_private="docker-registry-write.iotdomu.cz/iot-platform/server"

ci/jenkins/docker-buildx.sh -t "$name_private:$tag-beta" -t "$name_private:latest-beta" .

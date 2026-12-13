#!/usr/bin/env bash
# Builds the integration image from integration.tar.gz made by ci/jenkins/bundle-integration.sh:
#   docker-publish-integration.sh <prod|dev>
set -e

read -r version latest <<< "$(ci/jenkins/version.sh "${1:?channel required (prod | dev)}")"
name="docker-registry-write.iotdomu.cz/iot-platform/integration"

ci/jenkins/docker-buildx.sh -f modules/integration/Dockerfile -t "$name:$version" -t "$name:$latest" .

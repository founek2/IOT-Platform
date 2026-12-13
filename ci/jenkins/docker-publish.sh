#!/usr/bin/env bash
# Builds the server image from assets.zip made by ci/jenkins/bundle-zip.sh: docker-publish.sh <prod|dev>
set -e

channel="${1:?channel required (prod | dev)}"
read -r version latest <<< "$(ci/jenkins/version.sh "$channel")"
name_private="docker-registry-write.iotdomu.cz/iot-platform/server"
tags=(-t "$name_private:$version" -t "$name_private:$latest")

# Releases are public on Docker Hub as well
if [ "$channel" = "prod" ]; then
    tags+=(-t "founek2/iot-platform:$version" -t "founek2/iot-platform:latest")
fi

ci/jenkins/docker-buildx.sh "${tags[@]}" .

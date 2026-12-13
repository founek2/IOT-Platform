#!/usr/bin/env bash
# Packs the natively built integration (yarn workspace integration build) into integration.tar.gz,
# the input of modules/integration/Dockerfile and a Jenkins build artifact.
set -e
# No AppleDouble (._*) files when run on macOS
export COPYFILE_DISABLE=1

rm -f integration.tar.gz
tar -czf integration.tar.gz \
    package.json yarn.lock .yarnrc.yml .yarn/releases \
    modules/logger/{lib,package.json} \
    modules/client-sdk/{dist,package.json} \
    modules/integration/{dist,package.json}

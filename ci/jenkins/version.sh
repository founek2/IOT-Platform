#!/usr/bin/env bash
# Prints the version and its moving tag for a channel: version.sh <prod|dev>
#   prod: the release tag being built (v2.18.0) + latest
#   dev:  the last release + the develop commit, e.g. v2.18.0-abc1234 + latest-beta
# Used for both the docker image tags and the GitHub release tag.
set -e

# Release tags only (vX.Y.Z): dev builds create v2.18.0-abc1234 tags through their GitHub pre-releases.
last_release() {
    git describe --tags --abbrev=0 --match 'v[0-9]*' --exclude '*-*' "$@" 2> /dev/null || echo v0.0.0
}

case "${1:?channel required (prod | dev)}" in
    prod) echo "${TAG_NAME:?prod builds run on a release tag} latest" ;;
    dev) echo "$(last_release HEAD)-$(git rev-parse --short=7 HEAD) latest-beta" ;;
    *) echo "Unknown channel '$1'" >&2; exit 1 ;;
esac

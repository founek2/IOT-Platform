#!/usr/bin/env bash
# Prints the image version and its moving tag for a channel: version.sh <prod|dev>
#   prod: the release tag being built (v2.18.0) + latest
#   dev:  the develop commit, e.g. v2.17.0-3-gabc1234 (always unique, never equal to a release tag) + latest-beta
set -e

case "${1:?channel required (prod | dev)}" in
    prod) echo "${TAG_NAME:?prod builds run on a release tag} latest" ;;
    dev) echo "$(git describe --tags --long --always) latest-beta" ;;
    *) echo "Unknown channel '$1'" >&2; exit 1 ;;
esac

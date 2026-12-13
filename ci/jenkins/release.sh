#!/usr/bin/env bash
# Publishes assets.zip on GitHub: release.sh <prod|dev>
#   prod: creates a GitHub release for the tag being built (TAG_NAME), notes from the tag message + commits
#   dev:  replaces the asset of the v2.0.0-beta pre-release
set -e

token="$USER_CREDENTIALS_PSW"
api=https://api.github.com/repos/founek2/IOT-Platform
github() { # <method> <url> [curl args...]
    local method="$1" url="$2"; shift 2
    curl -fsS -X "$method" -H "Authorization: token $token" -H "Accept: application/vnd.github.v3+json" "$@" "$url"
}
upload_asset() { # <release id>
    github POST "https://uploads.github.com/repos/founek2/IOT-Platform/releases/$1/assets?name=assets.zip" \
        -H "Content-Type: application/octet-stream" --data-binary @assets.zip > /dev/null
}

case "${1:?channel required (prod | dev)}" in
    prod)
        tag="${TAG_NAME:?prod releases run on a release tag}"
        prev_tag=$(git describe --tags --abbrev=0 "$tag^" 2> /dev/null || true)
        # Title = first line of the tag message, body = rest + commits since the previous tag
        message="$(git for-each-ref "refs/tags/$tag" --format='%(contents)' | awk '$0 == "-----BEGIN PGP SIGNATURE-----" { exit } { print }')"
        title=$(echo "$message" | head -n1)
        commits=$(git log --pretty=oneline "${prev_tag:+$prev_tag..}$tag")
        body=$(printf '%s\n\n%s\n' "$(echo "$message" | tail -n +3)" "$commits" | sed '/./,$!d')

        echo "Creating GitHub release $tag"
        payload=$(jq -n --arg tag "$tag" --arg name "$tag $title" --arg body "$body" \
            '{tag_name: $tag, name: $name, body: $body, draft: false, prerelease: false}')
        id=$(github POST "$api/releases" --data "$payload" | jq -er '.id')
        upload_asset "$id"
        ;;
    dev)
        release=$(github GET "$api/releases/tags/v2.0.0-beta")
        id=$(echo "$release" | jq -er '.id')
        for asset_id in $(echo "$release" | jq -r '.assets[] | select(.name == "assets.zip") | .id'); do
            github DELETE "$api/releases/assets/$asset_id"
        done
        upload_asset "$id"
        ;;
    *) echo "Unknown channel '$1'" >&2; exit 1 ;;
esac

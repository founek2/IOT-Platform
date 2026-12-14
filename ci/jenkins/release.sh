#!/usr/bin/env bash
# Publishes the release assets on GitHub: release.sh <prod|dev>
#   assets.zip         backend + frontend (ci/jenkins/bundle-zip.sh)
#   integration.tar.gz integration (ci/jenkins/bundle-integration.sh)
#   prod: creates a GitHub release for the tag being built (TAG_NAME), notes from the tag message + commits
#   dev:  replaces the assets of the v2.0.0-beta pre-release and notes the build version (v2.18.0-abc1234, see version.sh)
set -e

token="$USER_CREDENTIALS_PSW"
api=https://api.github.com/repos/founek2/IOT-Platform
github() { # <method> <url> [curl args...]
    local method="$1" url="$2"; shift 2
    curl -fsS -X "$method" -H "Authorization: token $token" -H "Accept: application/vnd.github.v3+json" "$@" "$url"
}
assets=(assets.zip integration.tar.gz)
for asset in "${assets[@]}"; do
    [ -f "$asset" ] || { echo "Missing release asset $asset" >&2; exit 1; }
done
upload_assets() { # <release id>
    local asset
    for asset in "${assets[@]}"; do
        echo "Uploading $asset"
        github POST "https://uploads.github.com/repos/founek2/IOT-Platform/releases/$1/assets?name=$asset" \
            -H "Content-Type: application/octet-stream" --data-binary "@$asset" > /dev/null
    done
}

case "${1:?channel required (prod | dev)}" in
    prod)
        tag="${TAG_NAME:?prod releases run on a release tag}"
        # Previous release tag, skipping the dev pre-release tags (v2.18.0-abc1234)
        prev_tag=$(git describe --tags --abbrev=0 --match 'v[0-9]*' --exclude '*-*' "$tag^" 2> /dev/null || true)
        # Title = first line of the tag message, body = rest + commits since the previous tag
        message="$(git for-each-ref "refs/tags/$tag" --format='%(contents)' | awk '$0 == "-----BEGIN PGP SIGNATURE-----" { exit } { print }')"
        title=$(echo "$message" | head -n1)
        commits=$(git log --pretty=oneline "${prev_tag:+$prev_tag..}$tag")
        body=$(printf '%s\n\n%s\n' "$(echo "$message" | tail -n +3)" "$commits" | sed '/./,$!d')

        echo "Creating GitHub release $tag"
        payload=$(jq -n --arg tag "$tag" --arg name "$tag $title" --arg body "$body" \
            '{tag_name: $tag, name: $name, body: $body, draft: false, prerelease: false}')
        id=$(github POST "$api/releases" --data "$payload" | jq -er '.id')
        upload_assets "$id"
        ;;
    dev)
        read -r version _ <<< "$(ci/jenkins/version.sh dev)"
        release=$(github GET "$api/releases/tags/v2.0.0-beta")
        id=$(echo "$release" | jq -er '.id')
        names=$(printf '%s\n' "${assets[@]}" | jq -R . | jq -s .)
        for asset_id in $(echo "$release" | jq -r --argjson names "$names" '.assets[] | select(.name as $n | $names | index($n)) | .id'); do
            github DELETE "$api/releases/assets/$asset_id"
        done
        echo "Updating GitHub pre-release v2.0.0-beta to $version"
        body=$(printf 'Build %s (commit %s), docker images tagged `%s` and `latest-beta`.\n' \
            "$version" "$(git rev-parse HEAD)" "$version")
        github PATCH "$api/releases/$id" --data "$(jq -n --arg body "$body" '{body: $body}')" > /dev/null
        upload_assets "$id"
        ;;
    *) echo "Unknown channel '$1'" >&2; exit 1 ;;
esac

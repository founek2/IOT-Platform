#!/usr/bin/env bash
# Triggers redeploy of the docker compose stacks: deploy.sh <prod|dev>
# Needs TRIGGER_API_KEY (docker.host.doma) and, for prod, TRIGGER_API_KEY_FREE (free.host.doma).
set -e

trigger() { # <api key> <url>
    curl -fsS -X POST -H "X-API-Key: $1" --ipv4 "$2"
    echo
}

case "${1:?channel required (prod | dev)}" in
    prod)
        trigger "$TRIGGER_API_KEY_FREE" http://free.host.doma:8080/trigger/IOT-hosting-prod/iot-server
        trigger "$TRIGGER_API_KEY" http://docker.host.doma:9020/trigger/IOT-bots-prod
        ;;
    dev)
        trigger "$TRIGGER_API_KEY" http://docker.host.doma:9020/trigger/IOT-hosting-dev/iot-server
        trigger "$TRIGGER_API_KEY" http://docker.host.doma:9020/trigger/IOT-bots-dev
        ;;
    *) echo "Unknown channel '$1'" >&2; exit 1 ;;
esac

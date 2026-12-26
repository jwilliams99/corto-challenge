#!/usr/bin/env bash
set -euo pipefail

commit=${1:?Expected release commit}
if [[ ! "$commit" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Invalid release commit.' >&2
  exit 2
fi

release="$HOME/encore-releases/$commit"
configuration="$HOME/encore-deploy"
cd "$release"
if [[ $(git rev-parse HEAD) != "$commit" || -n $(git status --porcelain --untracked-files=all) ]]; then
  echo 'Release checkout is not clean at the requested commit.' >&2
  exit 2
fi
for file in "$configuration/.env" "$configuration/compose.yaml" "$configuration/tunnel-token"; do
  if [[ ! -s "$file" ]]; then
    echo "Required deployment file is missing or empty: $file" >&2
    exit 2
  fi
done
if ! grep -qx 'COMPOSE_PROJECT_NAME=encore' "$configuration/.env"; then
  echo 'Runtime configuration must use COMPOSE_PROJECT_NAME=encore to preserve the existing database volume.' >&2
  exit 2
fi

compose=(docker compose --env-file "$configuration/.env" -f "$release/compose.yaml" -f "$configuration/compose.yaml")
"${compose[@]}" config --quiet
sudo "${compose[@]}" up -d --build --wait
# The Spotify lookup cache: Encore runs uncached without it, so check it explicitly.
if [[ $(sudo "${compose[@]}" exec -T redis redis-cli ping) != PONG ]]; then
  echo 'The redis service is not answering.' >&2
  exit 1
fi
curl --fail --silent --show-error --max-time 15 http://127.0.0.1:3000/api/health
printf '\nDeployed Encore commit %s\n' "$commit"

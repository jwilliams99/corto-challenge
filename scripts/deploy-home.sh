#!/usr/bin/env bash
set -euo pipefail

target=${HOME_DEPLOY_SSH:-encore-home}
if [[ -z "$target" || "$target" == -* || "$target" == *[[:space:]]* ]]; then
  echo 'HOME_DEPLOY_SSH must be one SSH host alias or user@host.' >&2
  exit 2
fi

root=$(git rev-parse --show-toplevel)
cd "$root"
if [[ -n $(git status --porcelain --untracked-files=all) ]]; then
  echo 'Deployment requires a clean checkout. Commit or remove local changes first.' >&2
  exit 2
fi

commit=$(git rev-parse --verify HEAD)
if [[ ! "$commit" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Could not identify a Git commit to deploy.' >&2
  exit 2
fi

temporary=$(mktemp -d)
trap 'rm -rf "$temporary"' EXIT
bundle="$temporary/$commit.bundle"
git bundle create "$bundle" HEAD
git bundle verify "$bundle" >/dev/null

echo "Preparing committed release $commit on $target"
ssh -o BatchMode=yes "$target" 'mkdir -p "$HOME/encore-deploy/incoming" "$HOME/encore-releases"'
scp -q "$bundle" "$target:encore-deploy/incoming/$commit.bundle"

ssh -o BatchMode=yes "$target" "set -eu
  release=\"\$HOME/encore-releases/$commit\"
  bundle=\"\$HOME/encore-deploy/incoming/$commit.bundle\"
  if [ ! -e \"\$release\" ]; then
    mkdir -p \"\$release\"
    git -C \"\$release\" init -q
    git -C \"\$release\" fetch -q \"\$bundle\" HEAD
    git -C \"\$release\" checkout -q --detach '$commit'
  fi
  test \"\$(git -C \"\$release\" rev-parse HEAD)\" = '$commit'
  test -z \"\$(git -C \"\$release\" status --porcelain --untracked-files=all)\"
  rm -f \"\$bundle\"
"

echo 'Building and starting the release with Docker Compose on the home host'
ssh -tt "$target" "\$HOME/encore-releases/$commit/scripts/deploy-home-remote.sh $commit"

#!/usr/bin/env sh
# Pins the scripts' valof to the latest main, bumps the version on a release branch cut from it, and
# opens its PR.
# Usage: bump-version [--body-file <path>] [bumpp options]. The file becomes the PR body.
set -eu

git diff --quiet HEAD -- || { echo 'tracked files differ from HEAD; commit them first'; exit 1; }

# Runs when a step fails, from the pin to the version bump.
stopped() {
  cat >&2 <<'MESSAGE'

The release stopped. Nothing is committed or pushed. main may have uncommitted changes. Undo them:
  git restore package.json README.md docs/src/introduction.md && vp run pin-valof

If the scripts failed on the new pin, move the pin and fix them in a PR of their own:
  git switch -c <branch> && vp run pin-valof origin/main
Merge it, then run bump-version again.
MESSAGE
}

# Takes --body-file out of the arguments, and passes the rest to bumpp.
body_file=/dev/null
n=$#
while [ "$n" -gt 0 ]; do
  arg=$1
  shift
  n=$((n - 1))
  case $arg in
    --body-file)
      [ "$n" -gt 0 ] || { echo '--body-file needs a path'; exit 1; }
      body_file=$1
      shift
      n=$((n - 1))
      ;;
    *) set -- "$@" "$arg" ;;
  esac
done

# Read before anything changes, so a missing file stops the release here.
body="$(cat "$body_file")"

git switch main
git pull --ff-only
vp install

# The checks run before the version changes, so a failed check leaves only uncommitted changes.
trap stopped EXIT
vp run pin-valof origin/main
vp check
vp run check-dist --release --write

# bumpp only picks the version; the branch is named after it, so it is cut afterwards.
bumpp --no-commit --no-tag --no-push "$@"
version="$(node -p "require('./package.json').version")"
trap - EXIT

git switch -c "chore/release-$version"
title="chore: release v$version"
git commit -am "$title"
git push -u origin HEAD
gh pr create --title "$title" --body "$body" --label skip-changelog

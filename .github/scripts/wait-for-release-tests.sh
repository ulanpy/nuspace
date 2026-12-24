#!/usr/bin/env bash
# The build and Test workflows run independently. Only publish a tested SHA.
set -euo pipefail

: "${GITHUB_REPOSITORY:?}"
: "${GITHUB_SHA:?}"
deadline=$((SECONDS + ${RELEASE_TEST_WAIT_SECONDS:-1200}))

while :; do
  response=$(gh api --method GET "repos/$GITHUB_REPOSITORY/actions/workflows/test.yml/runs" \
    -f head_sha="$GITHUB_SHA" -f branch=main -f event=push -F per_page=100)
  run=$(jq -ce --arg sha "$GITHUB_SHA" '
    [.workflow_runs[] | select(.head_sha == $sha and .head_branch == "main" and .event == "push")]
    | sort_by(.id) | last // {}' <<< "$response")
  status=$(jq -r '.status // "missing"' <<< "$run")
  if [[ "$status" == completed ]]; then
    conclusion=$(jq -r '.conclusion // "unknown"' <<< "$run")
    url=$(jq -r '.html_url // ""' <<< "$run")
    if [[ "$conclusion" == success ]]; then
      echo "Test succeeded for $GITHUB_SHA ($url)"
      exit 0
    fi
    echo "Release not published: Test for $GITHUB_SHA concluded $conclusion. Rerun Test and then Build release. $url" >&2
    exit 1
  fi
  if (( SECONDS >= deadline )); then
    echo "Release not published: no completed Test for $GITHUB_SHA (last status: $status). Rerun Build release after Test passes." >&2
    exit 1
  fi
  echo "Waiting for Test of $GITHUB_SHA ($status)"
  sleep 10
done

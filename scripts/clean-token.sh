#!/usr/bin/env bash
# Prints the API token from a pasted value: the token itself, or Cloudflare's
# "test this token" curl command that contains it. Never prints anything else.
set -euo pipefail

value=${1:-}
if [[ $value =~ Bearer[[:space:]]+([A-Za-z0-9_-]+) ]]; then
  value=${BASH_REMATCH[1]}
else
  value=$(printf '%s' "$value" | tr -d '[:space:]"'"'")
fi

if [[ ! $value =~ ^[A-Za-z0-9_-]{30,}$ ]]; then
  echo "::error title=bad token::CLOUDFLARE_API_TOKEN does not contain a token. Save only the token." >&2
  exit 1
fi
printf '%s' "$value"

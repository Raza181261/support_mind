#!/usr/bin/env bash
# Run `git pull` first, so the file you compare against is the newest one.
set -euo pipefail
cd "$(dirname "$0")"

want="$(grep -m1 'newTag:' overlays/local/kustomization.yaml | sed -E 's/.*newTag: *"?([^"]+)"?.*/\1/')"
echo "git says: ${want}"

status=0
for deployment in api worker web; do
  image="$(kubectl -n supportmind get deployment "$deployment" -o jsonpath='{.spec.template.spec.containers[0].image}')"
  ready="$(kubectl -n supportmind get deployment "$deployment" -o jsonpath='{.status.readyReplicas}')"
  printf '%-8s %-62s ready=%s\n' "$deployment" "$image" "${ready:-0}"
  [ "${image##*:}" = "$want" ] || status=1
done

if [ "$status" -eq 0 ]; then echo "In sync."; else echo "NOT in sync with git."; exit 1; fi
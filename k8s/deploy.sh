#!/usr/bin/env bash
# Usage:  ./deploy.sh <dockerhub-user> <image-tag>      e.g.  ./deploy.sh myuser sha-1a2b3c4
#         LOCAL_IMAGES=1 ./deploy.sh                    use images loaded into kind (supportmind-backend:local)
set -euo pipefail
cd "$(dirname "$0")"
NS=supportmind

# Safety: never deploy to a real cluster by accident
context="$(kubectl config current-context)"
case "$context" in
  kind-*) ;;
  *) [ "${ALLOW_ANY_CONTEXT:-0}" = "1" ] || { echo "Refusing: the current context is '$context', not a kind cluster."; exit 1; } ;;
esac

if [ "${LOCAL_IMAGES:-0}" = "1" ]; then
  BACKEND_IMAGE=supportmind-backend; WEB_IMAGE=supportmind-web; TAG=local
else
  USER_NAME="${1:?Usage: ./deploy.sh <dockerhub-user> <image-tag>}"
  TAG="${2:?Usage: ./deploy.sh <dockerhub-user> <image-tag>}"
  BACKEND_IMAGE="docker.io/${USER_NAME}/supportmind-backend"
  WEB_IMAGE="docker.io/${USER_NAME}/supportmind-web"
fi

cat > overlays/local/kustomization.yaml <<EOF
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources:
  - ../../base
images:
  - name: supportmind-backend
    newName: ${BACKEND_IMAGE}
    newTag: "${TAG}"
  - name: supportmind-web
    newName: ${WEB_IMAGE}
    newTag: "${TAG}"
EOF

rendered="$(mktemp)"
trap 'rm -f "$rendered"' EXIT
kubectl kustomize overlays/local > "$rendered"
apply() { kubectl apply -f "$rendered" -l "tier=$1"; }

echo "==> namespace, settings and secrets"
apply base
./secrets.sh

echo "==> data stores"
apply data
for store in postgres redis kafka; do
  kubectl -n "$NS" rollout status "statefulset/$store" --timeout=300s
done

echo "==> database migrations"
kubectl -n "$NS" delete job migrate --ignore-not-found --wait=true # a Job cannot be changed, so it is replaced
apply migrate
kubectl -n "$NS" wait --for=condition=complete job/migrate --timeout=300s \
  || { kubectl -n "$NS" logs job/migrate --tail=50; exit 1; }

echo "==> application"
apply app
for app in api worker web; do
  kubectl -n "$NS" rollout status "deployment/$app" --timeout=300s
done

echo "Done. Open http://localhost:8080"
#!/usr/bin/env bash
# Needs: docker, kind, kubectl, helm, and the project's root .env (POSTGRES_PASSWORD, JWT_ACCESS_SECRET, ...).
# The repository must already contain the k8s/ folder with a real image tag (push first).
set -euo pipefail
cd "$(dirname "$0")"

REPO_URL="${REPO_URL:-$(git remote get-url origin | sed -E 's#^git@github.com:#https://github.com/#; s#\.git$##').git}"
echo "Argo CD will watch: $REPO_URL (branch main, folder k8s/overlays/local)"

echo "==> cluster"
kind get clusters | grep -qx supportmind || kind create cluster --config kind-config.yaml
kubectl config use-context kind-supportmind

echo "==> Traefik (the front door)"
helm repo add traefik https://traefik.github.io/charts >/dev/null
helm repo update >/dev/null
helm upgrade --install traefik traefik/traefik -n traefik --create-namespace --wait \
  --set service.type=NodePort --set ports.web.nodePort=30000 --set ports.websecure.nodePort=30001

echo "==> metrics server (for the autoscaler)"
kubectl apply -f https://github.com/kubernetes-sigs/metrics-server/releases/latest/download/components.yaml
kubectl -n kube-system get deployment metrics-server -o json | grep -q kubelet-insecure-tls \
  || kubectl -n kube-system patch deployment metrics-server --type=json \
       -p='[{"op":"add","path":"/spec/template/spec/containers/0/args/-","value":"--kubelet-insecure-tls"}]'

echo "==> Argo CD"
kubectl create namespace argocd --dry-run=client -o yaml | kubectl apply -f -
kubectl apply -n argocd --server-side --force-conflicts \
  -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml
kubectl -n argocd rollout status deployment/argocd-repo-server --timeout=300s
kubectl -n argocd rollout status statefulset/argocd-application-controller --timeout=300s
kubectl -n argocd rollout status deployment/argocd-server --timeout=300s
# Single sign-on and notifications are not needed here, and a laptop's memory is
kubectl -n argocd scale deployment argocd-dex-server argocd-notifications-controller --replicas=0

echo "==> namespace and secrets (they must exist before Argo's first sync, and never live in git)"
kubectl apply -f base/00-namespace.yaml
./secrets.sh

echo "==> the application"
sed "s#REPO_URL_PLACEHOLDER#${REPO_URL}#" argocd/application.yaml | kubectl apply -f -

cat <<'EOF'

Done. Argo CD now deploys by itself (the first rollout takes a few minutes):
  kubectl -n argocd get application supportmind -w
Open its screen:   kubectl -n argocd port-forward svc/argocd-server 8081:443     then   https://localhost:8081
Password (user admin):   kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}' | base64 -d; echo
EOF
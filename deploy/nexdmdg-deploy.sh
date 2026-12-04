#!/usr/bin/env bash
# Deploys this repo onto the MDG server (nexdmdg.com, 103.17.193.225). Run on the server as root:
#   bash nexdmdg-deploy.sh /opt/mdg-deploy/incoming.tgz
# The tarball is `git archive` of vendor-portal/, workflow/, formstudio/ (see
# .github/workflows/deploy-nexdmdg.yml).
#
# - Backs up the current code first (/root/backups/ci-<time>).
# - Copies files OVER the live folders, never deleting anything there. .env files, uploads,
#   virtualenvs and node_modules are never touched.
# - Reinstalls Python / npm packages only when requirements.txt / package-lock.json changed.
# - Builds the portal into a new release and switches the `current` symlink nginx serves.
# - Restarts the services and checks they answer. If a check fails it puts the backup back.
set -Eeuo pipefail

TGZ="${1:?usage: nexdmdg-deploy.sh <code.tgz>}"
TS="$(date +%Y%m%d-%H%M%S)"
BASE=/opt/mdg-deploy
STAGE="$BASE/stage-$TS"
BK="/root/backups/ci-$TS"
mkdir -p "$STAGE" "$BK"
tar -xzf "$TGZ" -C "$STAGE"
for d in vendor-portal workflow formstudio; do
  [ -d "$STAGE/$d" ] || { echo "Bundle is missing $d/, aborting"; exit 1; }
done

echo "== Backing up current code to $BK"
tar -czf "$BK/code.tgz" -C /opt \
  --exclude=node_modules --exclude=releases --exclude=current --exclude=dist \
  --exclude=venv --exclude=.venv --exclude=__pycache__ --exclude=uploads \
  vendor-portal workflow formstudio
readlink -f /opt/vendor-portal/current > "$BK/portal-release"

sha() { [ -f "$1" ] && sha256sum "$1" | cut -d' ' -f1 || echo none; }
REQ_WF_OLD=$(sha /opt/workflow/requirements.txt)
REQ_FS_OLD=$(sha /opt/formstudio/backend/requirements.txt)
LOCK_OLD=$(sha /opt/vendor-portal/package-lock.json)

overlay() { # overlay <from> <to>: copy files in, keep everything else that's there
  tar -C "$1" -cf - \
    --exclude='.env' --exclude='.env.*' --exclude=node_modules --exclude=venv --exclude=.venv \
    --exclude=uploads --exclude=releases --exclude=current --exclude=dist --exclude=.github . \
  | tar -C "$2" -xf - --no-same-owner
}

rollback() {
  echo "!! Deploy failed: restoring the backup from $BK"
  tar -xzf "$BK/code.tgz" -C /opt
  ln -sfn "$(cat "$BK/portal-release")" /opt/vendor-portal/current-tmp && mv -Tf /opt/vendor-portal/current-tmp /opt/vendor-portal/current
  systemctl restart workflow formstudio vendor-portal-api || true
  exit 1
}
trap rollback ERR

echo "== Copying code"
overlay "$STAGE/workflow" /opt/workflow
overlay "$STAGE/formstudio" /opt/formstudio
overlay "$STAGE/vendor-portal" /opt/vendor-portal

if [ "$(sha /opt/workflow/requirements.txt)" != "$REQ_WF_OLD" ]; then
  echo "== workflow requirements changed: installing"
  /opt/workflow/venv/bin/pip install -q -r /opt/workflow/requirements.txt
fi
if [ -x /opt/formstudio/backend/venv/bin/pip ] && [ "$(sha /opt/formstudio/backend/requirements.txt)" != "$REQ_FS_OLD" ]; then
  echo "== formstudio requirements changed: installing"
  /opt/formstudio/backend/venv/bin/pip install -q -r /opt/formstudio/backend/requirements.txt
fi

echo "== Building the portal"
cd /opt/vendor-portal
if [ "$(sha package-lock.json)" != "$LOCK_OLD" ] || [ ! -d node_modules ]; then
  npm ci --no-audit --no-fund
fi
npm run build
REL="/opt/vendor-portal/releases/release-ci-$TS"
mkdir -p "$REL"
cp -r dist/. "$REL/"
[ -f "$REL/index.html" ] || { echo "Build produced no index.html"; false; }
chown -R vendorportal:vendorportal "$REL"
ln -sfn "$REL" current-tmp && mv -Tf current-tmp current

echo "== Restarting services"
systemctl restart workflow formstudio vendor-portal-api

check() { # check <name> <url>: wait up to 90 s for HTTP 200
  for _ in $(seq 1 45); do
    [ "$(curl -s -o /dev/null -w '%{http_code}' "$2")" = "200" ] && { echo "   $1 OK"; return 0; }
    sleep 2
  done
  echo "   $1 did not come up"; return 1
}
check "workflow" http://127.0.0.1:8000/api/customer-master/meta
check "portal proxy" http://127.0.0.1:5174/api/customer-master/meta

trap - ERR
echo "== Deployed. Release: $REL. Backup: $BK"

# Housekeeping: keep the 5 newest CI releases and backups, drop the staging copy.
ls -1dt /opt/vendor-portal/releases/release-ci-* 2>/dev/null | tail -n +6 | xargs -r rm -rf
ls -1dt /root/backups/ci-* 2>/dev/null | tail -n +6 | xargs -r rm -rf
rm -rf "$STAGE" "$TGZ"

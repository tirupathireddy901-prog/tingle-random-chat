#!/usr/bin/env bash
# Tingle setup helper for Android Termux (also works on Linux/macOS).
# Usage: ./setup.sh [install|configure|test|dev|deploy-worker|admin-token|deploy-web|deploy-admin|all]
# It never stores tokens: logins happen interactively in your own browser.
set -e
cd "$(dirname "$0")"
step() { printf '\n== %s ==\n' "$1"; }
need_node() {
  if ! command -v node >/dev/null 2>&1; then
    if command -v pkg >/dev/null 2>&1; then step "Installing Node.js (Termux)"; pkg update -y && pkg install -y nodejs git python
    else echo "Install Node.js 20+ first: https://nodejs.org"; exit 1; fi
  fi
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] || { echo "Node 20+ required (found $(node -v))"; exit 1; }
}
cmd_install() { need_node; step "Installing dependencies"; npm install; }
cmd_configure() {
  need_node
  [ -f .env ] || { cp .env.example .env; echo "Created .env from .env.example. Edit it (nano .env), then run: ./setup.sh configure"; [ "${1:-}" = "all" ] || exit 0; }
  step "Writing web/config.js, web/_headers and wrangler.toml from .env"; node scripts/configure.mjs
}
cmd_test() { need_node; step "Running tests"; npm test; }
cmd_dev() {
  need_node; step "Local dev: worker on :8787, site on :8080 (Ctrl+C to stop)"
  (npx wrangler dev --port 8787 || echo "wrangler dev failed (common on Termux). Deploy the worker instead: ./setup.sh deploy-worker") &
  python3 -m http.server 8080 -d web
}
cmd_deploy_worker() {
  need_node; step "Cloudflare login (opens a browser; you sign in yourself)"; npx wrangler login
  cmd_configure all; step "Deploying worker"; npx wrangler deploy
  echo "Copy the printed *.workers.dev URL into .env as WS_URL=wss://<host> then run: ./setup.sh configure"
}
cmd_admin_token() {
  need_node; step "Set the ADMIN_TOKEN secret (a long random password only you know; you type it, nothing is stored in files)"
  echo "Tip: generate one with:  node -e \"console.log(require('crypto').randomBytes(24).toString('base64url'))\""
  npx wrangler secret put ADMIN_TOKEN
}
cmd_deploy_admin() {
  need_node; step "Netlify login (interactive). Create a SEPARATE site for the admin panel when asked"
  npx netlify login; step "Deploying admin/ to its own Netlify site"; npx netlify deploy --dir=admin --prod
  echo "Open the printed URL, enter your Worker URL and ADMIN_TOKEN. Put this admin URL in ADMIN_ORIGINS in .env, run ./setup.sh configure, then ./setup.sh deploy-worker."
}
cmd_deploy_web() {
  need_node; cmd_configure all; step "Netlify login (interactive)"; npx netlify login
  step "Deploying web/ to Netlify"; npx netlify deploy --dir=web --prod
  echo "Put the printed site URL into ALLOWED_ORIGINS in .env, run ./setup.sh configure, then ./setup.sh deploy-worker again."
}
case "${1:-all}" in
  install) cmd_install;; configure) cmd_configure;; test) cmd_test;; dev) cmd_dev;;
  deploy-worker) cmd_deploy_worker;; admin-token) cmd_admin_token;; deploy-web) cmd_deploy_web;; deploy-admin) cmd_deploy_admin;;
  all) cmd_install; cmd_test; cmd_configure all; echo; echo "Done. Next: ./setup.sh dev   or   ./setup.sh deploy-worker && ./setup.sh deploy-web";;
  *) echo "Usage: $0 [install|configure|test|dev|deploy-worker|admin-token|deploy-web|deploy-admin|all]"; exit 1;;
esac

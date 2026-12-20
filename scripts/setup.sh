#!/usr/bin/env bash
# First-time setup on a new laptop: installs the backend (Node + Express) and the app (Expo) dependencies.
set -euo pipefail
source "$(dirname "$0")/config.sh"

step "1/3 Checking tools"
command -v node >/dev/null || { fail "Node.js 20+ chahiye: https://nodejs.org"; exit 1; }
ok "node: $(node --version)"

step "2/3 Backend dependencies"
(cd "$BACKEND_DIR" && npm install --silent)
ok "backend ready"

step "3/3 App dependencies"
(cd "$APP_DIR" && npm install --silent)
[[ -f "$APP_DIR/.env" ]] || cp "$APP_DIR/.env.example" "$APP_DIR/.env"
ok "app ready"

command -v sam >/dev/null || echo "  (AWS deploy ke liye SAM CLI: ./scripts/install-sam.sh. Laptop pe chalane ke liye zaroorat nahi.)"

cat <<TXT

✅ Setup done! Ab 2 terminal kholo:
   Terminal 1:  ./scripts/run-local.sh
   Terminal 2:  cd app && npx expo start --web
Phir browser mein http://localhost:8081 kholo.
TXT

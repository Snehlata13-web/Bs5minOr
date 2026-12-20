#!/usr/bin/env bash
# Points the app at a backend URL: app/.env (for `expo start`) and eas.json (baked into APK builds).
# Usage: use-api.sh <url>      e.g. use-api.sh http://192.168.1.3:8787
set -euo pipefail
source "$(dirname "$0")/config.sh"

API_URL="${1:?usage: use-api.sh <api-url>}"
API_URL="${API_URL%/}"

printf '# Written by scripts/use-api.sh\nEXPO_PUBLIC_API_URL=%s\n' "$API_URL" > "$APP_DIR/.env"

node -e '
const fs = require("fs");
const [file, url] = process.argv.slice(1);
const config = JSON.parse(fs.readFileSync(file, "utf8"));
for (const profile of Object.values(config.build)) profile.env = { ...profile.env, EXPO_PUBLIC_API_URL: url };
fs.writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
' "$APP_DIR/eas.json" "$API_URL"
ok "app ab $API_URL se baat karega (app/.env + eas.json)"

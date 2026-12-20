#!/usr/bin/env bash
# Builds an installable Android APK in the Expo cloud (free account, no Android Studio needed).
# Usage: build-apk.sh [preview|development]   preview = standalone demo APK (default)
set -euo pipefail
source "$(dirname "$0")/config.sh"

BUILD_PROFILE="${1:-preview}"
cd "$APP_DIR"

API_URL=$(node -p "(require('./eas.json').build['$BUILD_PROFILE'].env || {}).EXPO_PUBLIC_API_URL || ''")
if [[ -z "$API_URL" ]]; then
  fail "eas.json mein API URL nahi hai. pehle ./scripts/deploy.sh chalao (ya ./scripts/use-api.sh <url>)"
  exit 1
fi
if [[ "$API_URL" == http://192.168.* || "$API_URL" == http://localhost* ]]; then
  echo "  ⚠️  APK laptop ke local server ($API_URL) se judega. Demo ke liye deployed AWS URL behtar hai."
fi

step "Expo login"
npx --yes eas-cli@latest whoami >/dev/null 2>&1 || npx --yes eas-cli@latest login

if ! grep -q '"projectId"' app.json; then
  step "EAS project bana rahe hain (ek hi baar)"
  npx --yes eas-cli@latest init
fi

step "APK build ($BUILD_PROFILE) -> $API_URL"
npx --yes eas-cli@latest build --platform android --profile "$BUILD_PROFILE"

cat <<EOF

📱 Build ke end mein jo link/QR aaya, phone pe khol ke APK install karo.
EOF

#!/usr/bin/env bash
# Saves your Sarvam AI key locally (git-ignored, never zipped). Get it at https://dashboard.sarvam.ai
set -euo pipefail
source "$(dirname "$0")/config.sh"
save_secret BS5_SARVAM_API_KEY "Sarvam"

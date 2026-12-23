#!/bin/bash
# Puts your own copy of the dashboard online, on your own free Vercel account.
# Safe to run again: it keeps what is already set up, and publishes your latest changes.
#   ./go-live.sh            set up or update
#   ./go-live.sh password   change the dashboard password
#   ./go-live.sh libre      change the LibreLinkUp login or the person shown
set -euo pipefail
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Install Node.js first, from https://nodejs.org, then run this again."; exit 1; }
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] || { echo "Your Node.js is too old. Install the current version from https://nodejs.org."; exit 1; }
vercel() { npx --yes vercel@69.7.0 "$@"; }
put() { [ -n "$2" ] || { echo "No value for $1. Stopping."; exit 1; }; printf %s "$2" | vercel env add "$1" --environment production --sensitive --force --yes >/dev/null 2>&1 || { echo "Couldn't save $1 in Vercel. Stopping."; exit 1; }; echo "   saved $1"; }
random() { node -p 'require("crypto").randomBytes(32).toString("hex")'; }

echo "1. Sign in to Vercel"
vercel whoami >/dev/null 2>&1 || vercel login
echo "   Signed in as $(vercel whoami 2>/dev/null)"
echo "2. Create your project"
[ -f .vercel/project.json ] || { echo "   Choose your personal account and keep the suggested answers."; vercel link; }
HAVE=$(vercel env ls production 2>/dev/null)
has() { grep -qE "(^|[[:space:]])$1([[:space:]]|\$)" <<<"$HAVE"; }

echo "3. Dashboard password"
if ! has APP_PASSWORD || [ "${1:-}" = password ]; then
  while :; do
    read -rsp "   Choose a password, 12 characters or more. Nothing shows while you type: " P1; echo
    read -rsp "   Type it again: " P2; echo
    [ "$P1" = "$P2" ] || { echo "   They don't match."; continue; }
    [ ${#P1} -ge 12 ] || { echo "   Too short."; continue; }
    break
  done
  put APP_PASSWORD "$P1"; unset P1 P2
else echo "   already set"; fi
has SECRET || put SECRET "$(random)"
has CRON_SECRET || put CRON_SECRET "$(random)"

echo "4. LibreLinkUp login"
if ! has LIBRE_PASSWORD || [ "${1:-}" = libre ]; then
  read -rp "   LibreLinkUp email: " EMAIL
  read -rsp "   LibreLinkUp password. Nothing shows while you type: " PASS; echo
  PERSON=$(LIBRE_EMAIL="$EMAIL" LIBRE_PASSWORD="$PASS" LIBRE_REGION=EU node scripts/choose-person.mjs)
  put LIBRE_EMAIL "$EMAIL"; put LIBRE_REGION "${PERSON%% *}"; put LIBRE_PATIENT_ID "${PERSON#* }"; put LIBRE_PASSWORD "$PASS"
  unset EMAIL PASS PERSON
else echo "   already set"; fi

echo "5. Database"
if ! has DATABASE_URL; then
  echo "   Where should your readings be stored?"
  echo "     1. Europe, Frankfurt    2. US East    3. US West    4. Singapore    5. Sydney    6. Sao Paulo"
  while :; do read -rp "   Type the number: " N; case "$N" in 1) R=fra1;; 2) R=iad1;; 3) R=pdx1;; 4) R=sin1;; 5) R=syd1;; 6) R=gru1;; *) continue;; esac; break; done
  # The code runs next to the database
  node -e 'const fs=require("fs"),c=JSON.parse(fs.readFileSync("vercel.json"));c.regions=[process.argv[1]];fs.writeFileSync("vercel.json",JSON.stringify(c,null,2)+"\n")' "$R"
  echo "   Vercel will ask you to accept the terms of Neon, the free database."
  vercel integration add neon --name glucose-db --meta region="$R" --meta auth=false --billing-plan free_v3 --environment production --no-env-pull
else echo "   already set"; fi

echo "6. Going live"
vercel deploy --prod
echo
echo "Done. Open the production address above, and sign in with your dashboard password."

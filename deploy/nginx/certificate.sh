#!/bin/sh
# nginx cannot start without a certificate, and Let's Encrypt needs nginx to be running. So start with a
# temporary self-signed one, then switch to the real one (and to each renewal) without a restart.
set -eu
live=/etc/letsencrypt/live/nexuno.io
used=/etc/nginx/certificate
mkdir -p "$used"

use_live() {
  [ -s "$live/fullchain.pem" ] && [ -s "$live/privkey.pem" ] || return 1
  cmp -s "$live/fullchain.pem" "$used/fullchain.pem" && return 1
  cp "$live/fullchain.pem" "$live/privkey.pem" "$used/"
}

if ! use_live && [ ! -s "$used/fullchain.pem" ]; then
  echo "No certificate yet: using a temporary self-signed one."
  openssl req -x509 -newkey rsa:2048 -nodes -days 30 -subj "/CN=nexuno.io" \
    -keyout "$used/privkey.pem" -out "$used/fullchain.pem" 2>/dev/null
fi
chmod 600 "$used/privkey.pem"

(
  while sleep 30; do
    if use_live; then
      echo "Loading the new certificate."
      nginx -s reload || true
    fi
  done
) &

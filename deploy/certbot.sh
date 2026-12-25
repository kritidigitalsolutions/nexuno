#!/bin/sh
# Keeps one Let's Encrypt certificate for all domains. The proxy notices a new certificate by itself.
set -u
first=${DOMAINS%% *}
flags=""
for domain in $DOMAINS; do flags="$flags -d $domain"; done

while true; do
  # Does nothing while the certificate is valid for more than 30 days.
  # shellcheck disable=SC2086
  if certbot certonly --webroot -w /var/www/acme --cert-name "$first" $flags \
    --keep-until-expiring --expand --non-interactive --agree-tos --register-unsafely-without-email; then
    sleep 12h
  else
    echo "No certificate yet. Check that every domain points to this server and port 80 is open. Next try in 15 minutes."
    sleep 15m
  fi
done

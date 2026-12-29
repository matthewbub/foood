#!/usr/bin/env bash
# Adds Supper to the server, next to Married Next and the portfolio. Changes none of their files. Safe to run again.
# Run it after changing any other file in deploy/, such as the site's address. Caddy restarts at the end,
# so every site on the server pauses for a moment.
set -euo pipefail
cd "$(dirname "$0")"
ssh_config="${SSH_CONFIG:-$HOME/.local/state/marriednext-servers/ssh_config}"
server="${SERVER:-root@practice}"
password_file="$HOME/.local/state/supper/password"
address="$(tr -d '[:space:]' < address)"
[[ "$address" =~ ^[a-z0-9.-]+$ ]] || { echo "setup: deploy/address must hold one bare host name" >&2; exit 1; }

tar --no-xattrs --no-mac-metadata -cf - supper.service supper.caddy supper-copy supper-copy.service supper-copy.timer all.caddy caddy-other-sites.conf |
  ssh -F "$ssh_config" "$server" "bash -c '
set -euo pipefail
files=\$(mktemp -d)
trap \"rm -rf \$files\" EXIT
tar -xf - -C \$files --no-same-owner

install -d -m 755 /etc/caddy/sites /opt/supper /opt/supper/releases
install -d -m 700 /etc/supper /var/lib/supper-copies
if [ ! -s /etc/supper/front-door-password ]; then
  (umask 077 && head -c 18 /dev/urandom | base64 | tr -d \"\\n\" > /etc/supper/front-door-password)
fi
(umask 077 && printf \"PUBLIC_HOST=%s\\n\" \"$address\" > /etc/supper/supper.env)

install -m 644 \$files/supper.service \$files/supper-copy.service \$files/supper-copy.timer /etc/systemd/system/
install -m 755 \$files/supper-copy /usr/local/sbin/supper-copy
systemctl daemon-reload
systemctl enable --quiet supper
systemctl enable --quiet --now supper-copy.timer

hash=\$(caddy hash-password --bcrypt-cost 12 < /etc/supper/front-door-password)
sed -e \"s|SITE_ADDRESS|$address|\" -e \"s|FRONT_DOOR_HASH|\$hash|\" \$files/supper.caddy > \$files/site
before=\$(mktemp)
cp /etc/caddy/sites/supper.caddy \$before 2>/dev/null || rm \$before
put_back() { if [ -e \$before ]; then install -m 644 \$before /etc/caddy/sites/supper.caddy; else rm -f /etc/caddy/sites/supper.caddy; fi; }
install -m 644 \$files/site /etc/caddy/sites/supper.caddy
install -m 644 \$files/all.caddy /etc/caddy/all.caddy
if ! caddy validate --adapter caddyfile --config /etc/caddy/all.caddy >\$files/log 2>&1; then
  tail -5 \$files/log >&2
  put_back
  echo \"setup: the Caddy settings are not valid; Caddy was not touched\" >&2
  exit 1
fi
install -m 644 \$files/caddy-other-sites.conf /etc/systemd/system/caddy.service.d/other-sites.conf
systemctl daemon-reload
if ! systemctl restart caddy; then
  put_back
  systemctl restart caddy
  echo \"setup: Caddy did not start with the new settings, so they are back to how they were\" >&2
  exit 1
fi
if [ -e /opt/supper/current ]; then systemctl restart supper; fi
echo \"setup: done\"
'"

# Keep a copy of the login on this Mac, never shown on screen.
install -d -m 700 "$(dirname "$password_file")"
(umask 077 && ssh -F "$ssh_config" "$server" cat /etc/supper/front-door-password > "$password_file")
echo "setup: https://$address asks for the name \"supper\"; copy the password with: pbcopy < $password_file"

#!/usr/bin/env bash
# Tests and builds the last commit on this Mac, sends it to the server and starts it.
# The recipe book is copied first. If the new release does not answer, the one before it is started again.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.blood/bin:$PATH"

ssh_config="${SSH_CONFIG:-$HOME/.local/state/marriednext-servers/ssh_config}"
server="${SERVER:-root@practice}"
# Linux build files, downloaded and checked by Married Next's ops/build.sh.
linux_tools="${LINUX_TOOLS:-$HOME/.cache/marriednext-build/1}"
[ -x "$linux_tools/clang-for-linux" ] || { echo "deploy: no Linux build tools in $linux_tools; run Married Next's ops/build.sh once" >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "${work:?}"' EXIT
mkdir -p "$work/source" "$work/release/server"
git archive HEAD | tar -x -C "$work/source"
release="$(date -u +%Y%m%dT%H%M%SZ)-$(git rev-parse --short=12 HEAD)"
(
  cd "$work/source"
  blood pkg fetch
  blood test
  BLOOD_CC="$linux_tools/clang-for-linux" BLOOD_MUSL_SYSROOT="$linux_tools/linux" \
    blood build supper.main --release --target x86_64-unknown-linux-musl -o "$work/release/supper"
)
cp -R "$work/source/web" "$work/release/web"
cp "$work/source/server/starters.json" "$work/release/server/starters.json"
chmod -R u=rwX,go=rX "$work/release"
tar --no-xattrs --no-mac-metadata -czf "$work/release.tar.gz" -C "$work/release" .

echo "deploy: sending $release"
ssh -F "$ssh_config" "$server" "bash -c '
set -euo pipefail
folder=/opt/supper
new=\$folder/releases/$release
before=\$(readlink \$folder/current || true)
mkdir -p \$new
tar -xzf - -C \$new --no-same-owner
/usr/local/sbin/supper-copy
switch() { ln -sfn \$1 \$folder/next && mv -T \$folder/next \$folder/current && systemctl restart supper; }
healthy() { for _ in 1 2 3 4 5 6 7 8 9 10; do sleep 0.5; curl -fsS --max-time 2 -o /dev/null http://127.0.0.1:4300/health 2>/dev/null && return 0; done; return 1; }
switch \$new
if ! healthy; then
  journalctl -u supper -n 20 --no-pager >&2
  if [ -n \"\$before\" ]; then switch \$before; echo \"deploy: did not answer; the release before it is running again\" >&2; fi
  exit 1
fi
cd \$folder/releases && ls -1 | sort -r | tail -n +6 | xargs -r rm -rf --
echo \"deploy: $release is running\"
'" < "$work/release.tar.gz"

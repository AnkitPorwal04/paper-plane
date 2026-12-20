#!/bin/sh
# Installs (or launches, with "launch") the app on the rooted TV over Homebrew Channel's root sshd.
# ares-install/ares-launch can't run their commands there, and luna-send only answers when it has a PTY (ssh -tt).
# TV_PASSWORD defaults to Homebrew Channel's default root password, which works until SSH keys are provisioned.
set -eu
TV=${TV:-192.168.0.50}
ipk=$(ls out/*.ipk)
id=$(basename "$ipk" | sed 's/_.*//')
askpass=$(mktemp)
trap 'rm -f "$askpass"' EXIT
printf '#!/bin/sh\necho "%s"\n' "${TV_PASSWORD:-alpine}" > "$askpass"
chmod 700 "$askpass"
tvssh() { SSH_ASKPASS="$askpass" SSH_ASKPASS_REQUIRE=force ssh -o NumberOfPasswordPrompts=1 "root@$TV" "$@"; }

if [ "${1:-install}" = launch ]; then
  # PARAMS: JSON launch parameters, e.g. PARAMS='{"only":"sensor"}' to skip the benchmark.
  tvssh -tt "luna-send -n 1 -w 5000 luna://com.webos.service.applicationmanager/closeByAppId '{\"id\":\"$id\"}' >/dev/null; sleep 1; luna-send -n 1 -w 10000 luna://com.webos.service.applicationmanager/launch '{\"id\":\"$id\",\"params\":${PARAMS:-{\}}}'; exit"
  exit
fi
tvssh "cat > /tmp/$id.ipk" < "$ipk"
tvssh -tt "luna-send -n 20 -w 60000 luna://com.webos.appInstallService/dev/install '{\"id\":\"$id\",\"ipkUrl\":\"/tmp/$id.ipk\",\"subscribe\":true}' | grep -m1 -i -E 'installed\"|fail|errortext'; rm -f /tmp/$id.ipk; exit"

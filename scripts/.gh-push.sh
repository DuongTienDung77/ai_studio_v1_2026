#!/bin/bash
# Push-local sang GitHub qua token device-flow (token khong bao gio in ra man hinh)
set -e
cd /home/z/my-project

# 1) Poll token (toi da ~2 phut moi lan chay)
python3 - <<'PY'
import json, urllib.request, urllib.parse, time, sys, os
d = json.load(open('/home/z/my-project/.gh-device.json'))
data = urllib.parse.urlencode({
    'client_id': '178c6fc778ccc68e1d6a',
    'device_code': d['device_code'],
    'grant_type': 'urn:ietf:params:oauth:grant-type:device_code',
}).encode()
for i in range(24):
    req = urllib.request.Request('https://github.com/login/oauth/access_token', data=data,
                                 headers={'Accept': 'application/json'})
    r = json.load(urllib.request.urlopen(req))
    if 'access_token' in r:
        with open('/tmp/.ght', 'w') as f:
            f.write(r['access_token'])
        os.chmod('/tmp/.ght', 0o600)
        print('GOT_TOKEN')
        sys.exit(0)
    err = r.get('error')
    if err == 'authorization_pending':
        time.sleep(5); continue
    if err == 'slow_down':
        time.sleep(10); continue
    print('ERR', err); sys.exit(2)
print('PENDING')
PY

if [ ! -s /tmp/.ght ]; then
  echo "CHUA_XAC_THUC"
  exit 0
fi

# 2) Push (force de thay the README auto-init + commit test favicon)
export GT=$(cat /tmp/.ght)
export GIT_TERMINAL_PROMPT=0
git -c credential.helper='!f() { printf "username=x-access-token\npassword=%s\n" "$GT"; }; f' \
    push --force https://github.com/DuongTienDung77/ai_studio_v1_2026.git main

# 3) Don token ngay
rm -f /tmp/.ght
echo "PUSH_OK"

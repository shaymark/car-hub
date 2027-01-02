#!/usr/bin/env python3
"""Generate /offline-manifest.json: the list of every static file the BioBeat Pulse app (2.15+) precaches and bundles.
Run from the hub root BEFORE each deploy (the file is deployed with the site):  python3 tools/gen-offline-manifest.py
Format: {"v": "<16 hex, hash of all path:sha1 pairs>", "files": [{"p": "youtube/index.html", "s": "<sha1>", "z": <bytes>}, ...]}
Not listed: api/ (serverless), tools/, README, vercel.json, dotfiles, media/sim (browser demo clips), download/ (public download page and APK), the manifest itself."""
import hashlib, json, subprocess, sys

SKIP_PREFIX = ('api/', 'tools/', 'media/sim/', 'download/', 'shelter/data/')  # shelter/data: served from the site and cached by the shelter page, never bundled in the APK
SKIP_NAMES = {'README.md', 'vercel.json', 'offline-manifest.json', 'package.json'}

files = []
for f in subprocess.check_output(['git', 'ls-files']).decode().split('\n'):
    if not f or f in SKIP_NAMES or f.startswith(SKIP_PREFIX) or f.split('/')[-1].startswith('.'):
        continue
    b = open(f, 'rb').read()
    files.append({'p': f, 's': hashlib.sha1(b).hexdigest(), 'z': len(b)})
files.sort(key=lambda x: x['p'])
v = hashlib.sha1('\n'.join(x['p'] + ':' + x['s'] for x in files).encode()).hexdigest()[:16]
out = {'v': v, 'files': files}
open('offline-manifest.json', 'w').write(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n')
print('offline-manifest.json v=%s files=%d bytes=%d' % (v, len(files), sum(x['z'] for x in files)), file=sys.stderr)

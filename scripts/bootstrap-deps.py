#!/usr/bin/env python3
"""Install the locked Lisp sources over HTTPS, verifying SHA-256 before extraction.

LISP_ARCHIVE_CACHE may point at a trusted local Quicklisp archives directory.
No downloaded installer is executed. Reruns verify every archive again.
"""
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import shutil
import tarfile
import urllib.request

root = Path(__file__).resolve().parents[1]
lock = json.loads((root / 'deps.lock.json').read_text())
base = root / '.deps'
archives = base / 'archives'
software = base / 'software'
archives.mkdir(parents=True, exist_ok=True)
software.mkdir(exist_ok=True)
for package in lock['packages']:
    name = package['url'].rsplit('/', 1)[-1]
    archive = archives / name
    cache = Path(os.environ['LISP_ARCHIVE_CACHE']) / name if os.environ.get('LISP_ARCHIVE_CACHE') else archive
    if cache.exists():
        data = cache.read_bytes()
    else:
        if not package['url'].startswith('https://beta.quicklisp.org/archive/'):
            raise ValueError('Unapproved dependency origin')
        with urllib.request.urlopen(package['url'], timeout=30) as response:
            if not response.url.startswith('https://'):
                raise ValueError('Insecure redirect')
            data = response.read(20_000_001)
    if len(data) > 20_000_000 or hashlib.sha256(data).hexdigest() != package['sha256']:
        raise ValueError('Checksum mismatch for ' + package['name'])
    archive.write_bytes(data)
    target = software / package['prefix']
    # Always re-extract verified bytes. Never reuse an unchecked installed tree.
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as source:
        members = source.getmembers()
        if sum(m.size for m in members) > 100_000_000:
            raise ValueError('Expanded archive too large')
        for member in members:
            path = PurePosixPath(member.name)
            if path.is_absolute() or '..' in path.parts or not path.parts or path.parts[0] != package['prefix'] or not (member.isfile() or member.isdir()):
                raise ValueError('Unsafe archive member: ' + member.name)
        if target.exists():
            shutil.rmtree(target)
        source.extractall(software, members=members, filter='data')
(base / 'setup.lisp').write_text('''(require :asdf)
(asdf:initialize-source-registry
 `(:source-registry (:tree ,(merge-pathnames "software/" (uiop:pathname-directory-pathname *load-truename*))) :ignore-inherited-configuration))
''')
print(f"Verified and installed {len(lock['packages'])} locked Lisp packages.")

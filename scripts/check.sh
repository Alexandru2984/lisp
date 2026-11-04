#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
lisp_setup_path="${LISP_SETUP:-$PWD/.deps/setup.lisp}"
if [[ ! -f "$lisp_setup_path" ]]; then
  echo 'Run python3 scripts/bootstrap-deps.py first, or set LISP_SETUP to your Lisp dependency setup file.' >&2
  exit 1
fi
# Compile dependencies once with build-time headroom; request workers remain capped.
lisp_build_log="$(mktemp /tmp/lisp-lab-deps.XXXXXX)"
trap 'rm -f "$lisp_build_log"' EXIT
if ! sbcl --dynamic-space-size 768 --no-userinit --non-interactive --load "$lisp_setup_path" \
  --eval '(let ((*compile-verbose* nil) (*compile-print* nil)) (asdf:load-system :hunchentoot) (asdf:load-system :alexandria) (asdf:load-system :cl-json))' >"$lisp_build_log" 2>&1; then
  tail -60 "$lisp_build_log" >&2
  exit 1
fi
LISP_APP_NO_AUTOSTART=1 LISP_AUTH_USER=test LISP_AUTH_PASS=test-password-123 \
  LISP_SESSION_SECRET=0123456789abcdef0123456789abcdef \
  sbcl --dynamic-space-size 192 --no-userinit --non-interactive --load "$lisp_setup_path" --load tests/sandbox-tests.lisp
node --check lisp-app/static/app.js
LISP_SETUP="$lisp_setup_path" python3 tests/http-tests.py

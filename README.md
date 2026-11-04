# λ Lisp Lab

A Lisp learning playground and a private function workspace, built in **Common
Lisp** with Hunchentoot. Browser code is plain JavaScript and CSS; there is no
frontend build step or runtime CDN dependency.

Try expressions, explore their syntax trees, follow six short lessons and solve
six output challenges. Nine examples cover lists, closures, exact fractions,
functional pipelines, sorting and printed output. The responsive interface has
light/dark themes, keyboard shortcuts, local drafts/history/snippets, JSON
import/export and URL-fragment sharing. Shared/imported code is never run
automatically.

An authenticated workspace adds parameterized functions, recursion, search,
editing and deletion. Definitions persist as versioned JSON using an atomic
rename. The configured filename can retain its old `.lisp` extension; its
contents are data, never loaded as code. Legacy definitions are parsed without
the CL reader; the original is backed up on the first JSON save.

## Execution model

The engine is an intentionally limited Lisp dialect implemented in Common
Lisp. It does **not** execute native Common Lisp submitted by visitors. Symbols
are inert name records; functions resolve only through explicit interpreter
operations. There is no host EVAL, COMPILE, macro expansion, package access,
filesystem, network or subprocess primitive. Public runs cannot access private
functions. Each run starts with a fresh lexical environment.

Supported: numbers/fractions/decimals, strings, proper lists, quote, function
references, lexical closures, LET/LET*, IF/COND/CASE, boolean short-circuiting,
DOTIMES/DOLIST and `(loop for x from start below end collect expression)`.
RANGE and FILTER are Lab helpers. FORMAT supports ~a, ~s, ~d, ~% and ~~ only.
There are no mutable globals, dotted pairs, arbitrary reader macros or native
DEFUN; use the workspace to save named functions.

Budgets: 10 KB source, 64 parser levels, 1,000-item sequences, 100 evaluation
levels, bounded integers/allocation/output, cooperative time limits, 12,000
public or 30,000 private steps, two concurrent executions. These reduce abuse;
the interpreter is application code, **not an OS sandbox**. Read
[SECURITY.md](SECURITY.md) and the [audit](docs/SECURITY-AUDIT.md).

## Run

Requires SBCL, Python 3.12+ and the locked Lisp dependencies:

```bash
python3 scripts/bootstrap-deps.py  # HTTPS downloads, SHA-256 verified
export LISP_AUTH_USER=admin
export LISP_AUTH_PASS="$(openssl rand -base64 24)"
export LISP_SESSION_SECRET="$(openssl rand -hex 32)"
export LISP_PUBLIC_ORIGIN=http://localhost:8093
sbcl --dynamic-space-size 256 --no-userinit --non-interactive \
  --load .deps/setup.lisp --load lisp-app/src/app.lisp
```

Visit `http://localhost:8093`. Production requires HTTPS for the secure cookies.
Quicklisp setups remain supported; use a reviewed, fixed distribution.

`LISP_BIND_ADDRESS` defaults to 127.0.0.1, `LISP_PORT` to 8093 and
`LISP_EVAL_TIMEOUT` to 1 (allowed 1–3 seconds). `LISP_DATA_FILE` and
`LISP_LOG_DIR` default to `lisp-app/data/functions.lisp` and `lisp-app/logs/`.
`LISP_PUBLIC_ORIGIN` defaults to https://lisp.micutu.com and drives origin
checking/canonical URLs. All auth secrets are mandatory; known example values
containing `change-me` are rejected. See `deploy/lisp-app.env.example`.

## Checks

```bash
python3 scripts/bootstrap-deps.py
scripts/check.sh                 # interpreter/persistence + real HTTP checks
npm ci --ignore-scripts
npx playwright install chromium
npm test                        # isolated server, browser journeys, 5 widths
```

`LISP_SETUP` overrides the dependency setup file. `BROWSER_EXECUTABLE` can point
to an installed Chromium. `SCREENSHOT_DIR` saves responsive previews. Every
integration suite starts a separate server with temporary state and dummy
credentials. No exploit tests target production. GitHub Actions performs these
checks using pinned actions, dependencies and read-only repository permissions.
Remote CI is not triggered until commits are pushed.

## Layout

- `lisp-app/src/runtime.lisp`: bounded reader, interpreter, primitive operations.
- `lisp-app/src/app.lisp`: configuration, auth, HTTP, persistence and serving.
- `lisp-app/src/catalog.lisp`: examples, lessons, challenges, tree inspection, SEO.
- `lisp-app/static/`: browser UI, templates and local assets.
- `deps.lock.json`: 21 package archives from Quicklisp 2026-01-01, SHA-256 locked.
- `tests/`: security, persistence, HTTP and browser journeys.
- `deploy/`, `lisp.micutu.com`, `lisp-app.service`: deployment templates.

The active VPS unit is `lisp-canary.service`; do not install the standalone unit
on top of it. See [operations](docs/OPERATIONS.md), [deployment](docs/DEPLOYMENT.md)
and the [product roadmap](docs/ROADMAP.md). `/learn` is server-rendered and works
without JavaScript; public metadata, `/robots.txt` and `/sitemap.xml` support
indexing. Private pages and APIs use noindex and no-store.

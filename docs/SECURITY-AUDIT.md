# Security audit — 2026-11-04

Scope: this repository, the running Lisp unit and its Nginx vhost. Read-only
inspection of production; exploit reproduction used a separate SBCL process
with dummy credentials. This is a targeted source/configuration audit, not a
penetration test of all VPS services or Cloudflare account settings.

## Confirmed findings before changes

| Severity | Finding | Evidence / consequence |
| --- | --- | --- |
| Critical | Vector literals bypass the AST walker | `(reduce 'funcall #(sb-ext:posix-getenv "LISP_AUTH_PASS"))` returned a dummy secret in isolation. `safe-form-p` accepts every non-cons, non-symbol object. |
| Critical | LOOP macro resolves packages at expansion/runtime | Iterating external symbols of `:sb-ext` and passing `POSIX-GETENV` to `funcall` returned the same dummy secret. A symbol allowlist does not constrain a host macro's generated code. |
| High | Shared mutable native image | User `defun`/redefinition can alter sandbox-owned functions, including the FORMAT wrapper; evaluation and authentication share the same image. |
| High | Allocation/read/render work escapes timeout | Reader expansion, deep input, compilation, big integers, output streams and result rendering can exhaust the listener. Output is truncated only after allocation. |
| High | Methods and login/logout CSRF | Handler declarations do not enforce POST. Login accepts query credentials; logout is GET; login has no CSRF token. |
| Medium | Spoofable throttling identity | The app trusts CF-Connecting-IP directly and the fallback trusts forwarded headers. Its failure table has no size/expiry cleanup. |
| Medium | Persistence corruption/races | Shared hash table is unprotected; superseding the state file is not atomic. Function names differ by case in storage but share a Lisp symbol. |
| Medium | Private response caching | Authenticated HTML and API responses lack explicit no-store policy. |
| Medium | Incomplete validation / information exposure | Only the first submitted form is read; errors reveal internal condition details; input cap counts characters, not bytes. |
| Medium | Deployment/configuration drift | Active service is `lisp-canary`, not the committed `lisp-app` unit. Actual vhost has a separate CSP that blocks the UI's CDN assets. |
| Medium | Dependency and secret lifecycle | Bootstrap downloads are unpinned; Git history includes the earlier credentials-in-code revision. Historical credentials/session keys require rotation if still used. No live secret values were printed. |
| Low | UX and operational debt | Admin/login lack viewport metadata; remote editor assets; 112 MB of local logs; no product learning flow or meaningful HTTP/browser tests. |

The original 27 regression tests pass even with both critical escapes present.

## CISO review of the implementation plan

- **Threat model:** elevation of privilege through evaluation (likelihood high,
  impact critical), resource exhaustion (high/high), credential/session abuse
  (medium/high). Removing host evaluation is the primary mitigation.
- **Blast radius:** the old evaluator can expose service environment, saved code,
  logs and every readable file in the service sandbox. The service runs as the
  shared `micu` user. systemd restricts writes and privilege gains; a dedicated
  identity remains desirable. User count, data value and annual expected loss
  cannot be established from the repo; no invented financial estimates.
- **Detection:** existing logs have no verified alert/on-call integration. Add
  a documented rule for authentication failures, evaluation budget failures and
  service restarts; target a 5-minute operator response after an external alert.
  Current detection time is unknown.
- **Response:** see `docs/OPERATIONS.md` for containment, backup, credential
  rotation and recovery. A local tabletop checks routes denied, data restore,
  restart and authentication invalidation; this does not prove a live incident
  response capability.
- **Regulatory:** applicable obligations depend on actual data processing and
  jurisdiction; not assessed. Do not collect user profiles or introduce a new
  external data processor in this release.
- **Vendors:** existing Cloudflare, analytics host, hosting and Lisp dependency
  supply chain. No new runtime third-party browser/CDN dependency. DPAs and
  vendor review status cannot be verified from local files.
- **Verdict:** mitigate before shipping. Public execution must use the bounded
  interpreter only. Native Common Lisp stays out of public request paths.

## Sources

- [SBCL timeouts](https://www.sbcl.org/manual/#Timeouts-and-Deadlines):
  asynchronous unwinding is not a sufficient safety boundary.
- [Common Lisp reader](https://www.lispworks.com/documentation/HyperSpec/Body/f_rd_rd.htm):
  the reader constructs objects and depends on reader/package state.

## Residual risks

A bounded interpreter remains application code in the web process: bugs in its
implementation or HTTP dependencies are possible. It is not an OS sandbox.
Process-isolated workers remain necessary for any future native Lisp feature.
Reverse proxy / tunnel configuration and external rate limiting require their
own operational verification. No claim of a complete VPS audit is made.

## Stage 1 resolution

Host evaluation, compilation, package lookup and macro expansion have been
removed from the request execution path. The source reader creates inert name
records; it cannot invoke Common Lisp reader macros. Execution has a cooperative
step/time budget, call-depth and allocation limits, bounded numeric magnitude,
limited list/string sizes and captured output. FORMAT has a small explicit
implementation. Primitive names cannot be redefined.

HTTP now enforces methods, framing/body/content-type limits before decoding,
origin checking, login/logout CSRF, cookie-only sessions and private no-store.
Client identity uses only a trusted loopback proxy's overwritten X-Real-IP.
Throttles expire and have a maximum entry count, global evaluation admission
and a two-execution concurrency limit. Definitions are data, use normalized
names, and are persisted under a lock using atomic rename before memory commit.

74 regression checks pass, including both confirmed escapes. Production has
not been restarted at this stage. Secret rotation and infrastructure drift are
operator/deployment concerns tracked separately below; they are not claimed as
fixed by the interpreter.

## Final application verification

- **77** interpreter, parser, resource and persistence assertions pass.
- **12** HTTP test scenarios pass against a real isolated server, covering auth,
  CSRF, methods, byte/body limits, origin checks, both original escapes,
  throttling spoof attempts, private/public separation, atomic state, SEO and
  session-forgery behavior.
- Browser journeys pass for lessons/challenges, expression trees, local snippets
  and text-safe names, import/export, Unicode share fragments without automatic
  execution, themes, parameterized functions, secure cookies and logout. Layouts
  are checked at **320, 375, 390, 768 and 1440 px**.
- All 21 locked dependency archive URLs respond over HTTPS; the local archives
  match distribution metadata and their committed SHA-256 values.
- The active password/session secret do not occur verbatim in reachable source
  revisions inspected. This does not establish that they were never exposed.

An additional medium-severity issue in Hunchentoot 1.3.1 was confirmed by source
inspection: a forged cookie with an existing numeric session ID deletes the
real session. The application now validates cookie-only tokens without deleting
other sessions; a regression exercises a forgery followed by a valid request.
Login referrer policy was also corrected after an actual browser showed that
`no-referrer` can turn a legitimate form's Origin into `null`.

CI is configured to repeat the suites, using read-only permissions and pinned
GitHub actions. A remote Actions run has not been claimed; commits must be
pushed to trigger it. The lock reproduces existing reviewed packages and does
not replace an upstream dependency advisory review.

## Production containment and release verification

The release is running at https://lisp.micutu.com. The active unit remains
`lisp-canary`, now under dedicated system user/group `lisp-lab`, with no sudo
membership. Code is not writable by that identity; state/log directories are
0750, regular state/log files 0600, secrets root-owned 0600. Existing systemd
read-only-filesystem, no-new-privileges, 512 MB memory and 100-task caps remain;
core dumps are disabled. The session secret was rotated without printing it or
changing the login password. Private pre-release state/config/log backups were
created outside the repository in a root-only 0700 release directory.

The installed vhost matches the committed template. Nginx syntax validation and
reload succeeded, targeted request/connection zones are enabled, duplicate CSP
and injected analytics were removed, and robots now comes from the Lisp app.
Logrotate is installed and its dry run passed; logs were not forcibly rotated.
The existing daily backup timer remains active.

Live end-to-end browser checks through Cloudflare returned HTTP 200, evaluated
the standard hello example, rendered all six server-side lessons at mobile
width, and produced no JavaScript/CSP errors or horizontal overflow. Private
function listing returns 401; an evaluation GET returns 405. The public catalog,
assets, health, sitemap and robots return their expected responses. Public
responses show `no-store, no-transform` and one strict application CSP. The
no-transform directive suppresses conflicting edge script injection without
adding external origins or inline-script permissions.

The live unit is active under its new UID with zero automatic restarts observed
at verification. No exploit or resource-exhaustion tests were sent to the live
service. Remote CI, external alert delivery, Cloudflare account policy and a
full VPS/package advisory assessment are outside the verified release scope.

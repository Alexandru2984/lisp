# Security model

The previous native-evaluation sandbox had two confirmed routes to host
capabilities despite its symbol allowlist. See the dated
[audit](docs/SECURITY-AUDIT.md). **The application now interprets a bounded Lisp
subset. It never passes submitted code to host EVAL, COMPILE or macro expansion.**

## Trust boundary

Public input reaches a custom reader that constructs inert word records and
ordinary bounded data. No user symbol is interned or resolved against a host
package. Built-ins dispatch through explicit code; higher-order calls always
return to the interpreter. Unknown forms and reader dispatch fail closed.
Lambdas/recursion use interpreter closures; persisted definitions remain data.

The reader limits source, nodes and nesting before evaluation. Execution checks
a cooperative step/time budget, recursion, cumulative data cost, numeric size,
sequence length and printed output. Rendering is bounded during construction.
Two execution slots, fixed-window per-client/global throttles and bounded HTTP
threads limit aggregate work. This is defense in depth, not formal verification
or an OS boundary. Future native Lisp requires disposable isolated workers.

## Authentication and HTTP

- Mandatory environment secrets, constant-time string comparison, bounded login
  rate limits, no credential defaults and no credentials in query handlers.
- Login uses a secure host-only double-submit cookie; private changes and logout
  require a synchronizer CSRF token. Supplied cross-origin Origin is rejected.
- Cookie-only sessions: Secure, HttpOnly, SameSite=Strict, 30-minute idle expiry,
  regeneration at login and invalidation at logout/restart. Invalid signatures
  do not delete a different user's session. The session adapter is tested against
  the locked Hunchentoot version and must be reviewed during upgrades.
- Mutations require POST and form encoding. Framing and body-size limits are
  checked before parameter decoding. Unsupported transfer framing is rejected;
  the proxy should normalize inbound bodies.
- The app trusts X-Real-IP only from configured loopback proxies. Nginx must
  overwrite it; raw CF-Connecting-IP and X-Forwarded-For are never identities.
- All responses default to no-store; private pages/APIs have noindex. Strict CSP
  uses only local scripts/styles, denies framing, objects, foreign form targets
  and base tags. No inline handlers, CDN scripts or injected analytics.
- Internal errors use a generic response; source and credentials are absent
  from security events. Expected language errors remain useful to learners.

## Persistence / browser storage

Library operations use one mutex, normalize names, reserve primitive names and
cap function/parameter counts. A new file is written completely then renamed
before the in-memory table is replaced. Legacy state gets a backup before its
first replacement. Atomic rename protects against partial writes; fsync-based
power-loss durability and distributed locking are not implemented. A single
application process owns the state.

Drafts, snippets, history, progress and theme preferences live in the browser.
Do not use a shared profile for sensitive code. Share URLs contain source in the
fragment; reviewing/copying a link shares that code. Imports are schema/size
checked, rendered as text and require an explicit run action.

## Host and supply chain

Use a dedicated unprivileged service identity, read-only code, writable state/
logs/cache only, NoNewPrivileges, systemd resource limits and loopback binding.
The provided Nginx configuration adds request/connection limits and relies on
the existing Cloudflare-origin allow map. Logrotate and daily state backups are
separate host controls; verify installation and restore regularly.

Dependency archives are HTTPS/SHA-256 locked; browser checks are dev-only and
production has no Node dependency. Pinning reproduces a reviewed version; it
does not assert that every dependency is vulnerability-free. Update the lock,
review upstream advisories and rerun all checks before upgrades. Never add
secrets to Git, even temporarily. Credentials from historical commits must be
rotated if reused; removing them from the working tree is insufficient.

## Reporting

Send reproducible findings privately to the repository maintainer or via a
private GitHub security advisory. Do not post live secrets or exploit details
in a public issue. [Incident response and recovery](docs/OPERATIONS.md).

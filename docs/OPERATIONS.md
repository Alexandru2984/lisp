# Operations and incident response

Actual service: `lisp-canary.service`, dedicated identity `lisp-lab`, loopback port 8093. The repo's standalone
unit is a template; do not replace the active unit blindly.

## Before release

Run `scripts/check.sh` and HTTP/browser checks on an isolated loopback port with
dummy credentials and a temporary data directory. Keep production secrets out
of command output. Back up the configured state file before migration. Restart
only `lisp-canary`, then verify `/healthz`, `/`, `/api/catalog` and denied private
API access. A health endpoint must not disclose configuration or secrets.

## Recovery / local tabletop

1. If evaluation abuse is suspected, block `/api/eval` and `/api/practice` at the
   vhost, or stop only the Lisp service. Keep the other VPS applications running.
2. Preserve a private copy of state and relevant logs; record UTC timestamps.
3. Rotate auth password and session secret outside Git; restart invalidates
   sessions. Historical secrets in Git are compromised even after file removal.
4. Restore a known-good application revision and state backup. Migration keeps
   legacy definitions as data; unsupported definitions must be reviewed.
5. Verify anonymous private-API requests receive 401; wrong methods receive 405;
   missing CSRF receives 403; public reader attacks receive bounded errors.
6. Re-enable traffic and watch error/restart rates. Assess whether notification
   duties apply with qualified help if personal data may have been exposed.

Suggested incident notice: “On [UTC time] we identified [verified incident].
Affected data: [confirmed scope]. We contained it by [action]. Please [specific
user action, if any]. Next update: [time/contact].” Do not speculate about scope.

## Monitoring and retention

Alert externally on health-check failure for two checks, any unexpected service
restart, or >20 failed logins / 5 minutes. Check budget-limit rates separately
from internal 5xx failures. Route alerts to the VPS owner's existing channel;
this repo does not provision an alert provider or send messages.

Use logrotate for application logs (daily, 14 compressed rotations, copytruncate
or reopen on restart); validate filesystem ownership before installing. The
active host already has a daily state backup timer: verify backup age and test
restore regularly. Avoid storing submitted source in security logs. Local browser
history/snippets can contain code; clear them on shared devices.

Release verification is recorded in `docs/RELEASE-2026-11-04.md`. Access production logs/state through sudo; their dedicated service ownership intentionally excludes ordinary shared-user reads.

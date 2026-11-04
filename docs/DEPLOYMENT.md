# Deployment on this VPS

The existing `lisp-canary` unit uses the project at
`/srv/canary/lisp.micutu.com/project`, Quicklisp at the adjacent `quicklisp/`,
port 8093 and secrets at `/etc/lisp-app/lisp-app.env`. Its configured state path
keeps the filename `functions.lisp`, including after JSON migration. The daily
backup timer uses that path. The standalone unit in this repo is a template
for a new installation, not a replacement for the active canary unit.

## Release steps

1. Run `scripts/check.sh` and `npm test`. Confirm the lock matches reviewed
   archives; building dependencies may need more memory than running the app.
2. Store a root-only release backup of the current vhost, service/drop-ins,
   environment and any state. Do not place secrets/backups in Git. Record the
   old and new commit IDs. Never roll back to native evaluation on the internet;
   restore behind maintenance/blocked evaluation routes if recovery requires it.
3. Create system user/group `lisp-lab`, no login shell or sudo membership. Assign
   only `lisp-app/data`, `lisp-app/logs` and the adjacent `runtime-home` to it.
   Code and dependency sources remain owned by the maintainer and read-only to
   the service. The secret EnvironmentFile is still loaded by systemd as root.
4. Install `deploy/lisp-canary-identity.conf` in the active unit's `.service.d/`.
   Keep the unit's existing filesystem/cgroup/syscall sandbox. It remains the
   same unit and listening port, so the backup service needs no renaming.
5. Install `deploy/lisp-rate-limit.conf` in Nginx's http-context conf.d, and
   `lisp.micutu.com` as the Lisp vhost. The existing host Cloudflare real-IP and
   origin allow map are prerequisites; never replace global tunnel settings.
   Remove the old shared robots alias, injected analytics and duplicate CSP.
6. Install `deploy/lisp-logrotate` in `/etc/logrotate.d/lisp-lab` and dry-run
   logrotate. Do not force a production rotation just to test it.
7. Rotate the session signing secret in the root-only environment file. Keep
   the auth password unless intentionally rotating it too; no credentials are
   printed. Run `nginx -t`, daemon-reload, restart **only** lisp-canary, and
   reload Nginx after its syntax check passes.
8. Verify public health, HTML, local JS/CSS, catalog, `/learn`, robots/sitemap,
   and that private API requests are denied. Check effective CSP, cookie flags,
   active UID, no-new-privileges, resource limits and recent service errors.
   Authenticated/exploit/DoS checks belong to the isolated test instance.

## SEO

Only `/` and `/learn` appear in the sitemap. The configured public origin drives
canonical links and social metadata; Host input cannot change them. Login and
workspace are noindex, and authenticated APIs always require a session. A public
lesson page has actual Lisp-rendered content without requiring a JS renderer.
The URL-fragment share feature does not create indexable duplicate paths.

Canonical and sitemap behavior follows
[Google's developer guide](https://developers.google.com/search/docs/fundamentals/get-started-developers)
and [JavaScript SEO guidance](https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics).
Search Console submission, ranking and crawler access are not guaranteed or
configured by this repository.

The application sends `Cache-Control: no-store, no-transform`. The latter
prevents edge HTML modifications (including automatic analytics and JavaScript
Detections injection) that conflict with the local-script CSP. Origin security
headers remain intact; WAF/origin-allow rules are unchanged. See Cloudflare's
[automatic analytics setup](https://developers.cloudflare.com/web-analytics/get-started/)
and [JavaScript Detections behavior](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/javascript-detections/).

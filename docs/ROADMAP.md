# Lisp Lab — product plan

Updated: 2026-11-04. Keep the application and execution engine in Common Lisp;
use a small browser client without a frontend build pipeline.

## Stage 1 — restore the security boundary

- Replace host `eval`, compilation and macro expansion with a bounded Lisp
  interpreter. Explicit primitives, lexical closures, cooperative fuel/time,
  bounded parsing, numbers, collections and output. No host symbol resolution.
- Regression coverage for the two confirmed sandbox escapes, reader attacks,
  recursive allocation, redefinition of primitives and trailing input.
- Strict HTTP methods, body limits before parameter decoding, CSRF on login and
  logout, no caching of private responses, bounded login throttling, trusted
  proxy handling and structured errors.
- Atomic, locked persistence; preserve and migrate existing function definitions.

## Stage 2 — make a useful learning product

- Public Lisp playground with a separate, smaller budget and rate limits.
- Server-owned examples, short lessons and automatically checked challenges.
- Parameterized saved functions, search, edit, run and delete in the admin library.
- Evaluation output, timing and step counts; supported-language reference and
  interactive expression-tree inspector without execution.
- A new responsive interface, keyboard shortcuts, light/dark theme, local drafts,
  history, personal snippets, export/import and shareable URL fragments.
- Accessible controls, visible network failures and useful empty states.

## Stage 3 — verify and ship

- Exercise the real HTTP server and a browser at desktop and mobile sizes.
- Run security regressions in isolation; no exploit tests against production.
- Back up state, restart only the Lisp service, verify the public origin and
  document rollback. Keep commits separate and use the existing human identity.
- Finish with metadata, canonical links, sitemap/robots, CI and operator docs.

## Next releases (proposals, not implemented promises)

- More lessons: recursion, association lists, symbolic algebra, text processing.
- A step-through evaluator built on interpreter events, extending the shipped
  S-expression tree; comparison of recursive and iterative solutions.
- Reproducible notebooks containing prose, code cells and immutable results.
- Curated daily challenges with opt-in local streaks; no account required.
- A structured data explorer and plotting of bounded numerical sequences.
- Anonymous share storage only after moderation, quotas, retention and isolated
  workers exist. URL fragments provide sharing without server storage today.
- OIDC/passkeys, separate users and private libraries before multi-user accounts.
- Native Common Lisp only in disposable workers with separate identities,
  namespaces, filesystem/network isolation and process/cgroup resource caps.
- A locked Lisp dependency distribution, SBOM and dependency-update workflow.

Avoid public native evaluation, arbitrary package installation, filesystem APIs,
remote fetches, public persistent uploads and unmoderated galleries.

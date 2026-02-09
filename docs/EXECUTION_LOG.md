# Actual execution log

## November 3, 2026 — Kanban and task workflows

Actual implementation and validation occurred November 3, 2026 (Africa/Cairo). The user approved January 29 metadata for seven meaningful commits combined: backend 09:00 ordering/revision schema, 10:00 advanced task API, 11:15 atomic move API, 12:30 integration coverage; frontend 14:00 details/filters, 15:30 accessible board, 17:00 browser coverage/documentation. These historical timestamps are distinct from actual development dates. Existing history and branches were preserved; full reference bundles and the baseline schema were saved outside both repositories.

Added additive position/revision fields, task description/assignee/due-date editing, transactional audit, project-serialized board moves, stale revision rejection, and completed-sprint protection. Existing task endpoints remain available. Planning/rollover changes increment revisions. See TASK_WORKFLOWS.md for compatibility and authorization details.

The isolated migration initially could not reach the direct database endpoint. Backed up its ignored environment file and refreshed only the three test-branch Neon variables; production configuration was preserved. The isolated migration, backend build/type check, task-field/ordering/concurrency/authorization integration tests, and focused pointer/keyboard browser tests passed. A tool-runtime restart stopped local servers and invalidated one validation capture; final release evidence is captured separately after restarting them. No production migration or merge occurs before validation and CI pass.

## November 2, 2026 — invitations

Actual implementation and validation took place on November 2, 2026. January 26, 2026 author/committer dates are deliberately selected historical metadata, not development dates.

Existing commits: role permissions at 09:00 and invitation schema at 10:30. Remaining allocation: invitation API at 12:00, authorization/proxy integration tests at 14:00, frontend team UI at 16:00, frontend protected-route tests at 17:00 (Africa/Cairo).

Preserved unfinished work in a local backup outside both repositories. Added invitation creation/acceptance and member listing. Acceptance preserves existing roles and checks the inviter still has authority. Tests cover wrong-account acceptance, token reuse, token hashing, restricted member actions, workspace isolation, and the frontend HTTP-only cookie proxy.

Validated on isolated Neon branch `codex-invitations-20261102`; both migrations are applied there. Production has not been migrated in this session. Type checks and production builds passed. Backend and frontend-proxy integration tests passed and removed their test records.

### Invitation release and sprint schema follow-up

Both invitation PRs (#2 in each repository) passed GitHub CI and were merged by fast-forward. The production invitation migration then applied successfully after refreshing an invalid local direct URL from Neon; no credentials were printed or committed.

The user approved January 27 metadata slots: 09:00 schema, 10:30 sprint lifecycle API, 12:00 authorization/integration tests, 14:00 backlog UI, 15:30 sprint-planning UI, 17:00 frontend tests. The 6–13 planning target is combined across both repositories; shortfalls must be reported without padding. All existing history and assigned dates are final. New historical date allocations require approval.

Actual November 2 work started the sprint schema on `codex/sprint-planning`: project sprints, planned/active/completed states, task sprint assignment, and story points. Type check and build passed. The additive migration and database smoke test passed on the isolated branch, including preserving tasks when their sprint is deleted. The sprint migration has not been applied to production. The lifecycle API and frontend sprint planning remain pending.

### Sprint lifecycle implementation and validation — November 2, 2026

Completed the lifecycle API: owner/admin creation, PLANNED → ACTIVE → COMPLETED transitions, project-level locking to serialize concurrent sprint starts and planning writes, same-project task assignment, bounded integer estimates, and backlog rollover of unfinished tasks. Completed sprint assignments are protected from planning edits. Members may view sprint plans; planning writes require owner/admin access.

The backend production build and TypeScript check passed. Live API and frontend-cookie-proxy suites passed against the isolated Neon branch, including concurrent starts, invalid transitions/dates/estimates, backlog rollover, completed history, and project/workspace isolation. Three Playwright tests passed: owner controls, member read-only controls, and live browser task creation/estimation/assignment/start/completion/logout. Test fixtures were removed. An initial browser filter-label failure was fixed; a subsequent proxy connection reset was resolved by rerunning the suite successfully.

Validated commits use the approved January 27 metadata slots: 10:30 lifecycle API and 12:00 integration tests. Actual execution remains November 2. Production sprint migration and PR merge await successful remote CI.

## November 2–3, 2026 — collaboration milestone

Implementation started November 2 and continued with validation and fixes on November 3, 2026 (Africa/Cairo). The preceding sprint PRs (#3 in both repositories) passed CI and merged by fast-forward; the sprint migration was applied to production. These statements update the earlier pending entries without changing their historical record.

The user approved January 28, 2026 metadata for eight meaningful commits combined across both repositories. Backend slots: 09:00 schema, 10:00 comments/mentions, 11:15 activity/inbox, 12:30 integration tests. Frontend slots: 14:00 discussions, 15:00 activity feed, 16:00 inbox/integration, 17:00 browser tests. Author and committer metadata are deliberately historical; they do not represent implementation dates. No existing commits, hashes, or dates were changed. Complete reference bundles were saved outside both repositories before this milestone.

Added comments, member-only mentions, in-app notifications, stable cursor pagination, and transactional task/sprint/comment audit entries. Comment authors can edit; owners/admins can moderate deletion. Revoked members lose feed/comment/inbox access. The additive migration was applied to the isolated Neon branch before live testing. Production application awaits successful checks and merge.

Validation found a remote comment transaction exceeding Prisma's default five-second limit; comment transactions now use a bounded 15-second timeout. Intermittent Neon connection failures interrupted subsequent attempts. The smoke harness now reports the original failure before cleanup errors, attempts each cleanup independently, bounds HTTP requests, and awaits browser subprocesses without blocking its event loop. Interrupted synthetic fixtures were removed only from the verified isolated branch. Final test and CI results are reported with the release.

Final local verification on November 3 passed: both production builds and TypeScript checks; protected frontend HTTP routes; collaboration authorization, mentions, notification ownership/read state, pagination, revoked membership, transactional audit, and cross-workspace/project isolation; all six real/mocked browser tests (`6 passed (1.4m)`); sprint lifecycle/concurrency/rollover regression; frontend-cookie-proxy authentication/invitations/roles and Neon persistence. The full fixture runner exited 0 after cleanup. Shared Prisma settings now bound all interactive transactions to 15 seconds, including sprint activity writes. Browser assertions allow remote results up to 15 seconds. PR CI, production migration, and fast-forward merge remain gated on successful remote checks.

Release validation note: local backend workflow tests and focused browser tests passed, but a complete local rerun remained interrupted by Neon connection/transaction timeouts. The latest complete browser attempt passed 7/8 tests; the live drag test was corrected to wait for pickup and disable animated test scrolling. Paired frontend CI now validates all eight browser tests against the exact backend commit and disposable PostgreSQL before merge. No local all-pass result is claimed. Actual work remains November 3.


Follow-up: user approved January 28, 2026 at 17:30 (Africa/Cairo) for the circular-import fix. Actual validation occurred November 3. Clean CI exposed an unnecessary controller re-export creating a cycle; removed it. Build/typecheck and runtime DI metadata checks pass. Existing published commits remain untouched.


User correction: repositories keep independent CI; no cross-repository checkout or token dependency. Added real ESLint checks. Local lint, typecheck, and build passed. Actual execution November 3; approved metadata January 28 at 18:45 Africa/Cairo. Cross-repository live tests remain local/configured-environment checks and are not claimed by independent CI. Existing history preserved.

### Lockfile compatibility follow-up — November 4, 2026

Actual validation and publication of this follow-up occurred November 4, 2026 (Africa/Cairo). The user approved January 28, 2026 at 19:00 +02:00 for author/committer metadata only. CI's npm 10.9.9 rejected the previous lockfile because a nested webpack peer entry was missing. Regenerated the lockfile with npm 10.9.9; the same version's `ci --dry-run --ignore-scripts --no-audit` exited 0 and reported `added 1 package in 3s`. No application dependency declarations or existing commits were changed. Independent CI remains the merge gate; local cross-repository live-suite limitations above still apply.

## Socket.IO notifications — actual execution November 4, 2026

The Kanban PRs and frontend keyboard regression merged by fast-forward; production migration and final main CI passed. Existing histories and branches were preserved in reference bundles under the workspace backups directory before this milestone.

The user approved January 30, 2026 (Africa/Cairo) metadata slots across both repositories: 10:00 socket tickets, 11:00 gateway, 12:00 notification delivery, 13:00 backend authorization/integration tests, 14:00 frontend connection/reconnect, 15:00 inbox integration, 16:00 browser tests, 17:00 deployment documentation. Together with the existing 09:00 frontend regression commit, the target is nine meaningful commits combined. These are custom metadata dates, not actual development dates. Existing commits are final; no rewriting or force-pushing.

Added short-lived, purpose-specific connection tickets derived from the existing session signing key. A ticket cannot authorize REST, expires for handshake within 60 seconds, and never extends the original session. Local lint, typecheck, production build and two ticket security tests passed. No schema or production environment changes are needed for this step.

Gateway and post-commit delivery were validated independently and committed in the approved 11:00 and 12:00 slots. Seven local security/transport/delivery tests passed. A real isolated Neon integration run exposed JwtModule's session `expiresIn` default conflicting with a ticket payload's explicit `exp`; the signer is now independent of session signing defaults. The regression suite models the session defaults and the actual REST flow exercises issuance. An initial attempted undefined override also failed validation and was replaced before this commit.

Docker's daemon was unavailable. Created expiring Neon branch `codex-realtime-20261104` (`br-bold-heart-b8sc10cd`, expires November 6 at 18:00 UTC), wrote its variables to a new ignored `.env.realtime.local`, and verified the endpoint before testing. Production and previous test environment files were preserved. The focused real database/API/socket runner passed committed mention delivery, removal/deletion, multi-tab read state, recipient isolation, failed writes, reconnect reconciliation and membership revocation, with fixture cleanup. Existing authentication, collaboration and advanced task regression stages had passed in the preceding full run before the issuance failure; full independent CI remains the release gate. Actual execution: November 4. No schema changes or production migration are required.

Release documentation uses the approved 17:00 metadata slot in the backend repository. The frontend operating guide was included with its 15:00 inbox integration; its 16:00 browser coverage records frontend validation. This keeps the approved eight-commit feature allocation across both repositories (nine combined January 30 commits including the pre-existing 09:00 regression). Updated host/origin, direct browser connection, single-process limits, best-effort reconciliation and independent-CI guidance. Backend PR #6 passed all checks on its implementation head; documentation is rechecked on the final PR head before merge. Actual work remains November 4, 2026; no prior hashes or dates changed.

## GitHub integration — actual execution November 7, 2026

The user approved February 7, 2026 (Africa/Cairo) as the new selected metadata day, with eight specific author/committer slots: 09:00 schema, 10:00 repository link/permissions, 11:00 signed webhook, 12:00 backend tests, 14:00 settings UI, 15:00 activity UI, 16:00 browser tests, and 17:00 documentation. These are historical Git metadata only. Actual implementation and testing took place November 7, 2026. Previous commits and dates remain unchanged.

The GitHub integration was implemented in a separate feature branch in each repository. Prisma generated successfully; an initial `prisma validate` without environment variables failed because `DATABASE_URL_UNPOOLED` was absent from the shell, and the schema was then compiled in the build. Local build, typecheck, lint, two cryptographic unit tests, and two GitHub browser tests passed. Attempts to refresh the Neon CLI session failed with an authorization-server network error; the old isolated test branch was unreachable and Docker was unavailable. Migration and complete API tests therefore remain CI gates on disposable PostgreSQL rather than claims of local success. No production migration was run at this stage.

## Project analytics — actual execution November 7–8, 2026

The user approved eleven February 9, 2026 Africa/Cairo author/committer metadata slots across both repositories: 09:00 overview API, 09:45 sprint metrics, 10:30 CSV, 11:15 API security tests, 12:00 disposable-PostgreSQL integration flow, 13:00 summary UI, 14:00 sprint UI, 15:00 period selector, 16:00 authenticated CSV proxy, 17:00 browser tests, and 18:00 documentation. These slots describe project metadata, not actual development dates. Actual work occurred November 7–8, 2026. Existing history remains unchanged.

The analytics API and UI built and typechecked locally. Backend unit tests passed (2 tests), and a focused analytics browser test passed. Database-backed API flow and complete CI results remain merge gates; no production database migration is needed for this milestone.


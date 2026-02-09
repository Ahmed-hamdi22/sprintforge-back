# SprintForge architecture

SprintForge uses independent `back` (NestJS/Prisma) and `front` (Next.js App Router) repositories. The backend owns authorization, data access, and business rules. Browser → Next.js HTTP-only-cookie proxy → NestJS → Prisma → Neon PostgreSQL. Database credentials remain server-only.

## Delivery status

- Completed: independent repositories, Neon/Prisma, authentication, workspaces, projects, tasks, roles, invitations, team UI, sprint planning/lifecycle, comments/mentions, transactional activity logs, and personal notification inbox.
- Completed: persisted Kanban ordering, pointer/touch and keyboard moves, advanced task details/filters, revision conflict protection, and authorization/browser regression coverage.
- Current release: Socket.IO notification hints with scoped handshake tickets, server-selected recipient rooms, membership-aware post-commit delivery, cross-tab read state, reconnect reconciliation, and session-expiry handling. Each repository keeps independent CI.
- Current milestone: GitHub repository linking, signed webhooks, deduplicated pull request/issue/push activity, and project-scoped access. See `docs/GITHUB.md`.
- Current milestone: project task metrics, recent sprint totals, reporting periods, and authorized CSV export. See `docs/ANALYTICS.md`.
- Next: security review, performance work, and deployment preparation. Each requires a separately validated milestone and approved metadata allocation before commits.

The task board keeps `TODO`, `IN_PROGRESS`, and `DONE`. Sprint planning remains owner/admin-only; members can edit task details and move cards. Project locks serialize planning and task writes; revisions detect stale task edits and moves. Audit and inbox persistence use database transactions. Socket.IO sends content-free invalidation hints; the existing authorized REST inbox remains canonical. The current transport supports one backend process. Multiple replicas require a tested shared adapter/broker; best-effort hints reconcile on reconnect/focus/manual refresh.

## Delivery workflow and dates

Initial setup executed November 1, 2026; subsequent implementation dates are recorded in each repository's `docs/EXECUTION_LOG.md`. Selected historical author/committer timestamps are assigned only with user approval and are distinct from actual execution. Existing shared history remains final. Use feature branches, meaningful Conventional Commits, PRs, passing builds/tests and CI, and fast-forward merges that preserve hashes and assigned dates. The planning target is 6–13 meaningful commits combined across both repositories per selected workday, without padding.

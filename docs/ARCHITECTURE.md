# SprintForge architecture

SprintForge uses independent `back` (NestJS/Prisma) and `front` (Next.js App Router) repositories. The backend owns authorization, data access, and business rules. Browser → Next.js HTTP-only-cookie proxy → NestJS → Prisma → Neon PostgreSQL. Database credentials remain server-only.

## Delivery status

- Completed: independent repositories, Neon/Prisma, authentication, workspaces, projects, tasks, roles, invitations, team UI, sprint planning/lifecycle, comments/mentions, transactional activity logs, and personal notification inbox.
- Current milestone: persisted Kanban ordering, pointer/touch and keyboard moves, task details/assignment/due dates, filters, conflict protection, authorization tests, and browser regression coverage.
- Next: Socket.IO notifications with authenticated recipient rooms, membership-aware delivery, reconnect reconciliation, and multiple-instance deployment considerations.
- Then: GitHub repository linking and webhook verification; advanced analytics/reporting; security review, performance work, and deployment preparation. Each requires a separate validated milestone and approved metadata allocation before commits.

The task board keeps `TODO`, `IN_PROGRESS`, and `DONE`. Sprint planning remains owner/admin-only; members can edit task details and move cards. Project locks serialize planning and task writes; revisions detect stale task edits and moves. Audit and inbox persistence use database transactions. Real-time transport will build on the existing inbox rather than recreating notifications.

## Delivery workflow and dates

Initial setup executed November 1, 2026; subsequent implementation dates are recorded in each repository's `docs/EXECUTION_LOG.md`. Selected historical author/committer timestamps are assigned only with user approval and are distinct from actual execution. Existing shared history remains final. Use feature branches, meaningful Conventional Commits, PRs, passing builds/tests and CI, and fast-forward merges that preserve hashes and assigned dates. The planning target is 6–13 meaningful commits combined across both repositories per selected workday, without padding.

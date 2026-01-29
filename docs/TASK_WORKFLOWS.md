# Task workflows and Kanban

Task creation accepts `title`, `description`, `priority`, `assigneeId`, and `dueAt`. Task updates accept these fields plus `status` and optional `expectedRevision`. Titles contain 2–200 trimmed characters, descriptions at most 10,000, and assignees must be current workspace members. Explicit null clears description, assignee, or due date. Dates are ISO dates/timestamps; the UI uses UTC calendar dates. Non-nullable fields reject null.

All members can edit tasks and use the board. Existing owner/admin-only sprint planning remains separate. Task responses contain `position`, `revision`, and safe assignee identity without password data. Tasks are ordered by position with deterministic creation/ID tie breakers. The additive migration preserves the previous newest-first order within existing columns and does not recreate task records.

`PATCH /projects/:projectId/tasks/:taskId/move` accepts:

```json
{ "status": "IN_PROGRESS", "beforeTaskId": null, "expectedRevision": 3 }
```

Null/omitted `beforeTaskId` appends; otherwise it inserts before a task in the destination column of the same project. A successful response returns the canonical `{ tasks }` board. Stale revisions return 409; clients refresh and retry explicitly. The new editor always sends a revision. The existing task PATCH retains optional revision support for older clients; those clients do not receive stale-write protection unless they send it.

Task creation, updates, moves, and sprint planning serialize using the same project row lock. A move applies shifted positions/revisions in one parameterized SQL update and writes its audit event in the same transaction. No-op task edits do not generate audit noise. Planning changes and sprint rollover increment task revisions. Completed-sprint tasks cannot change status or be directly reordered; metadata edits remain available. Foreign-project anchors, inaccessible tasks, invalid assignees, and revoked memberships are rejected.

The frontend provides a task editor, priority/assignee/overdue filters, pointer/touch drag handles, keyboard pickup/move/drop/cancel, screen-reader announcements, and status menus. Filters disable drag handles so hidden tasks do not make ordering ambiguous. Moves remain in their original position until the server succeeds; failures retain the board and offer refresh. Task editor failures preserve entered fields. Socket.IO delivery, GitHub integration, and analytics remain subsequent milestones.

Run `npm run build`, `npm run typecheck`, and `npm test` against a running API on an isolated database. CI migrates disposable PostgreSQL and runs authorization, ordering, stale/concurrent move, assignee validation, completed history, and existing collaboration/sprint tests. The backend fixture runner can also invoke frontend Playwright tests using `FRONTEND_E2E_ROOT`; live fixtures are removed in `finally`.

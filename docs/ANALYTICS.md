# Project analytics and CSV reports

Any current workspace member can open the selected project's analytics panel. The backend checks project membership for every report and CSV request. The frontend uses its existing HTTP-only session cookie proxy; database access remains in NestJS.

- `GET /projects/:projectId/analytics?window=7d|30d|90d` returns current task totals by status and priority, story point totals, newly created tasks in the chosen period, currently done tasks updated in the period, and overdue open tasks. The default period is 30 days.
- `GET /projects/:projectId/analytics/sprints` returns the newest 12 sprints with task and point totals. It reports the tasks currently assigned to each sprint, not a frozen historical sprint snapshot.
- `GET /projects/:projectId/analytics/export.csv` downloads current project tasks with ID, title, status, priority, points, and timestamps. It omits descriptions, emails, and other private data. Fields are quoted and spreadsheet formula prefixes are escaped. The response is private and `no-store`.

The panel shows loading, error and empty states, accessible status bars, a period selector, and a CSV download. The selected period affects the `created` and `recentlyUpdatedDone` counters; current status, priority, points, and overdue counts remain all-time snapshots. `recentlyUpdatedDone` means a task is currently done and was updated in the period. It is not an exact completion timestamp. Sprint counts likewise reflect current assignments; historical velocity snapshots would require a dedicated immutable event model.

Validate with backend `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test:analytics`, and `npm test` against a disposable PostgreSQL database. Frontend independent CI runs build, typecheck, lint, HTTP tests, and browser controls. The browser analytics fixture checks period changes and a CSV download; backend CI checks the real API and project authorization.

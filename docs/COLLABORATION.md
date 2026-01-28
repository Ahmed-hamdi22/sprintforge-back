# Comments, activity, and notifications

All routes require the existing bearer session. Comments and activity require current workspace membership; tasks must belong to the requested project. Comment text is plain text, trimmed, nonempty, and at most 5,000 characters.

| Route | Behavior |
| --- | --- |
| `GET/POST /projects/:projectId/tasks/:taskId/comments` | List or create task comments; body `{ body, mentionUserIds?: string[] }` |
| `PATCH /projects/:projectId/tasks/:taskId/comments/:commentId` | Author-only edit with the same body; omitted mentions are retained |
| `DELETE /projects/:projectId/tasks/:taskId/comments/:commentId` | Author or workspace owner/admin moderation |
| `GET /workspaces/:workspaceId/activity` | Append-only task, sprint, and discussion activity |
| `GET /notifications?unread=true` | Recipient-owned inbox and accessible unread count; omit/false to include read items |
| `PATCH /notifications/:id/read` | Required `{ read: boolean }` |
| `PATCH /notifications/read-all` | Mark the caller's accessible unread notifications read |

List routes accept `limit` (1–50; default 20) and an opaque `cursor`, returning `items` and `nextCursor`. Ordering uses creation time and ID. Invalid or inaccessible cursors fail with 400. Comments include server-authorized `canEdit`/`canDelete` flags.

Mentions accept up to 20 unique current workspace member IDs. Each non-self mention produces one in-app notification per comment/recipient; editing text does not duplicate it. Removing a mention or deleting its comment removes the related notification. Revoked membership hides that workspace's notifications and prevents reads or read-state writes.

Mutations write audit entries in the same database transaction. Comment transactions have a bounded 15-second timeout to accommodate remote database round trips. Activity summaries describe task, planning, sprint lifecycle, and comment changes without copying comment bodies. Existing activity is not backfilled. There are no public activity editing/deletion routes; workspace deletion cascades its records. This milestone delivers in-app notifications with manual/focus refresh; email delivery and realtime subscriptions are not included.

## Verification

Use an isolated Neon branch and apply migrations with the direct URL. Runtime Prisma retains the pooled connection. Never commit environment files.

```powershell
$env:DOTENV_CONFIG_PATH='.env.test.local'
$env:PORT='4100'
node -r dotenv/config dist/main.js
# In another terminal, direct API suite:
$env:DOTENV_CONFIG_PATH='.env.test.local'
$env:API_URL='http://localhost:4100'
npm test
# With the built frontend on port 3100 proxying to that API:
$env:FRONTEND_URL='http://localhost:3100'
$env:FRONTEND_E2E_ROOT='C:\Users\Royal\Desktop\sprintforge\front'
node -r dotenv/config scripts/smoke.cjs
```

The fixture runner removes its users/workspace, including comments, notifications, and activity, in `finally`. CI migrates a disposable PostgreSQL database and runs the API suite without Neon secrets. Browser tests include role-specific controls, failed submissions, escaped comment text, inbox state, real mentions, authentication, and sprint regression coverage.

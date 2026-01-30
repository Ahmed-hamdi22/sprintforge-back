# SprintForge backend

NestJS REST API with Prisma and the existing Neon Postgres project. `neon.ts` declares Postgres only. The linked production branch is stored in ignored `.neon`; credentials are in ignored `.env.local`.

## Local development

```bash
npm install
npm run db:generate
neon deploy
npm run db:migrate
npm run dev
```

Set `JWT_SECRET` to a long random value in `.env.local`. Prisma uses pooled `DATABASE_URL` for runtime traffic and direct `DATABASE_URL_UNPOOLED` for migrations.

`npm run build` compiles the API. `node scripts/smoke.cjs` exercises API and Neon read/write against a running server and removes its test records.

## API implemented

- `POST /auth/register`, `POST /auth/login`
- `GET/POST /workspaces`
- `GET/POST /workspaces/:id/projects`
- `GET/POST /projects/:id/tasks`
- `PATCH /projects/:projectId/tasks/:taskId`

Workspace scoped requests verify membership. Roles, invitations, sprint planning, task comments, activity logs, mention notifications, and authenticated Socket.IO updates are implemented. See `docs/COLLABORATION.md` for collaboration APIs and [realtime transport setup](docs/REALTIME.md) for connection tickets, post-commit delivery, authorization and the single-process hosting requirement. Analytics and GitHub integration remain planned in `docs/ARCHITECTURE.md`.

Run `npm run build`, `npm run typecheck`, and `npm run lint` before opening a PR. After building, `npm run test:realtime` runs Node-based transport/security tests. Run `npm test` with the API and an isolated test database for the full integration suite. Independent CI provides disposable PostgreSQL and needs no frontend checkout or cross-repository token.

See `docs/GIT_WORKFLOW.md` for branch, commit, PR, and date conventions.

Tasks support descriptions, teammate assignment, due dates, priority, revision checks, and persisted Kanban ordering. See `docs/TASK_WORKFLOWS.md` for the move API, concurrency rules, and tests.

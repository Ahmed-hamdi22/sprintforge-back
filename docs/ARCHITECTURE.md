# SprintForge architecture

SprintForge uses two independent Git repositories: `back` (NestJS REST API) and `front` (Next.js App Router). The backend owns all data access and business rules. The frontend calls it over HTTP; browser code never receives a database connection string.

## Core data flow

Browser → Next.js UI → NestJS controllers → services → Prisma → Neon PostgreSQL.

Authentication uses short lived JWT access tokens. Workspace membership is checked on every workspace scoped operation. The initial implementation covers registration, login, workspaces, projects, and tasks. Socket.IO and external integrations are later milestones.

## Delivery milestones

1. Initialize independent repositories, Neon, Prisma schema, basic API, frontend shell, and API connection.
2. Add workspace/team membership, roles, projects, and authorization tests.
3. Add task workflows, Kanban, sprint planning, and dashboards.
4. Add collaboration, notifications, analytics, real time events, and GitHub integration.
5. Run security review, browser workflows, CI, production builds, and deployment preparation.

Each milestone requires working builds and tests before expansion. The actual implementation date is November 1, 2026; the historical planning window in the brief is not used as commit metadata.

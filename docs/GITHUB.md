# GitHub repository integration

SprintForge links one GitHub repository to each project. Workspace owners and admins can connect or disconnect a repository. Every current workspace member can read its connection name and recorded activity; outsiders cannot. The connection does not grant SprintForge access to GitHub APIs or write to the repository.

## Connect a repository

1. Open the project in SprintForge, expand **GitHub integration**, and enter `owner/repository`.
2. Copy the generated secret immediately. It appears only in the successful connection response. The API stores only authenticated AES-GCM ciphertext, encrypted with a key derived from `JWT_SECRET`. Keep this application key stable across backend instances and deployments.
3. In that GitHub repository, create a repository webhook. Set the Payload URL to `https://YOUR_BACKEND_HOST/github/webhook`, content type `application/json`, secret to the generated value, and subscribe to **Pushes**, **Issues**, and **Pull requests**. The backend must have a public HTTPS URL. A repository administrator must perform this step in GitHub; SprintForge cannot create a webhook without GitHub authorization.
4. Use GitHub's delivery view to send a test ping. SprintForge accepts a signed ping without adding an activity row. Open a pull request, issue, or push a commit to confirm the activity appears; use **Refresh GitHub activity** in the dashboard.

The endpoint checks `X-Hub-Signature-256` against the unmodified request body before recording anything. `X-GitHub-Delivery` uniquely identifies a delivery, so GitHub retries do not duplicate events. Only linked repository payloads are accepted. The stored event contains a short title, action, generated GitHub URL, and receipt time; full payloads and secrets are not stored. The event list is paginated and read through the authenticated Next.js cookie proxy.

If the secret is lost, disconnect and reconnect the repository, then update the webhook secret in GitHub. Disconnecting deletes the recorded GitHub events for that project. If `JWT_SECRET` changes, existing encrypted webhook secrets cannot be read; reconnect affected repositories. `JWT_SECRET` is also used for normal app sessions, so rotate it through the application's regular session procedure.

## API and validation

- `GET/POST/DELETE /projects/:projectId/github`: inspect, connect, disconnect. `POST` returns the secret once and has `Cache-Control: no-store`.
- `GET /projects/:projectId/github/events?cursor=...`: member-readable page of events.
- `POST /github/webhook`: public signed delivery endpoint; no browser session is accepted here.
- Run `npm run db:generate`, `npm run db:migrate`, `npm run build`, `npm run typecheck`, `npm run lint`, `npm run test:github`, then `npm test` against a disposable PostgreSQL database and running API. CI uses its own PostgreSQL 17 service and checks the same flow.

GitHub's [signature validation guide](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries) describes the `sha256=` header. Its [webhook event guide](https://docs.github.com/en/webhooks/webhook-events-and-payloads) documents delivery IDs and event payloads. This integration currently records opened/reopened/closed pull requests and issues plus branch pushes. It does not synchronize historical GitHub events, mutate SprintForge tasks, or manage GitHub credentials.

# Knowledge OS Development

- This is the public Knowledge OS project. Keep it independently runnable. Work only with reviewed public source, local assets and synthetic examples. Keep personal notes, exports, secrets, private implementation details and unreviewed screenshots outside this repository.
- Inspect the working tree first and preserve local changes. Keep the reference in `apps/demo` runnable with `npm run demo` on 4173. Run `npm run verify` for the reference and fixtures. The production app in `apps/web` uses Next.js, React, strict TypeScript and its own IndexedDB store. Use the root npm workspace and lockfile.
- A blank Personal workspace opens first in production. Domain Knowledge is optional. Connected shows Personal plus selected subjects. Each note has one home and durable ID. Restrict both endpoints before deriving edges, backlinks, counts, snippets, suggestions and scoped exports. Hiding a note never deletes it.
- First validate a person linked to a dated memory through save, reload, Timeline, search, graph and backlinks. Include a keyboard-accessible list route. Test migration and recovery without touching real user profiles. Run applicable checks before reporting results and distinguish reference checks from production checks.
- Keep project history scoped to this edition. Do not add external services, deploy, or publish later changes without authorization.

## Production workflow

- Run `npm ci` at the repository root for a clean install. Use `npm run web` on port 3010 or `npm run build` and `npm run start` on 3110. Browser storage belongs to each origin separately.
- Run `npm run typecheck`, `npm run lint`, `npm run test:web` and `npm run build`. Run `npm run test:e2e` against the build in disposable Chrome profiles. Run `npm run bench:browser` separately because both commands use 3190.
- Preserve the root fixtures, local font and notices. The web build generates the icons, font copy and service worker. Verify first use of a large JSON review offline, cancellation, lost worker recovery, retry after a write failure and undo. Confirm that hidden subjects and their links survive a full backup and stay out of visible exports.
- Stage reviewed source paths explicitly. Leave caches, browser profiles, logs, generated assets and personal files out of Git and deployment inputs. For an authorized deployment, serve the production web app at its own origin and check that a new profile starts empty in Personal.

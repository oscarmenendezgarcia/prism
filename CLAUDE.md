# Prism — Project Rules

## Design Skills

When making UI/UX decisions, use these skills in order of scope:

| Skill | When to use |
|-------|-------------|
| `ui-ux-pro-max` | Screen-level design — new screens, layout, user flows |
| `design-taste-frontend` | Component-level decisions — visual hierarchy, spacing, Tailwind classes |
| `emil-design-eng` | Polish — animations, micro-interactions, invisible details, "does this feel right?" |

**Do not use:** `minimalist-ui` (warm pastel palette — conflicts with dark theme), `high-end-visual-design` (marketing/agency aesthetic — wrong context for a tool UI).

---

## Design System (MANDATORY)

Every UI task MUST use the design system defined in `frontend/tailwind.config.js` and `frontend/src/index.css`.

- **Tokens:** `frontend/tailwind.config.js` — MD3 color, spacing, radius, shadow
- **Shared components:** `frontend/src/components/shared/` — Button, Badge, Modal, Toast, ContextMenu

### Rules

1. **Tailwind CSS only** — no inline styles. Tokens: `bg-surface`, `bg-surface-elevated`, `text-primary`, `text-text-primary`, `text-text-secondary`, `border-border`. **Light is the default** («B · Papel», Oscar 22/12); dark is the same design with other values (`html.dark` in `index.css`), chosen in *Settings*, in the account menu (light, dark or system). Every colour is a token, so both themes come from one class.

2. **Reuse shared components:**
   - `<Button variant="primary|secondary|ghost|danger|icon">`
   - `<Badge type="task|research|done">`
   - `<Modal>` — handles portal, backdrop, Escape key, focus trap
   - Toasts: `useAppStore.getState().showToast(message, 'success'|'error')`

3. **Before adding a new component**, check `frontend/src/components/` for existing ones.

4. **Fonts already loaded** at the top of `frontend/src/index.css`: DM Sans, JetBrains Mono, Material Symbols Rounded (the class is still `material-symbols-outlined`). No duplicate imports. The import stays in a layer: outside one, Google's 24px icon rule beats every `text-*` utility.

5. **No `style={{}}` attributes** — use Tailwind arbitrary values (`w-[480px]`) instead; a colour goes through a token (`bg-col-review`, `bg-harness-codex`, `shadow-card-working`), never a bare hex.

6. **«B · Papel»** (the look since 22/12): white and airy; columns with no box, only a dot of colour; a card is paper with a soft shadow, a green line while an agent works and amber while it waits for you; the active space is the page title. Type is DM Sans. The detail keeps the «A · Biblioteca» structure with this skin.

7. **No `vh` or `h-screen`** (the build refuses them): on a phone they count what the browser's bars cover, and what is that tall ends up under them. Use `dvh`, or `%` of a layer that covers the window. Look at phone screens at the height the bars leave: 772px on a 440×956 iPhone.

---

## Starting the app

```bash
# Production (serves built frontend from dist/)
node server.js        # → http://localhost:3000

# Development (Vite HMR + proxy to backend)
node server.js &
cd frontend && npm run dev   # → http://localhost:5173
```

The first run prints a link to create the admin account (the code is also in `<dataDir>/setup-code`). `prism reset-password <email>` prints a link if the only admin forgets theirs.

---

## Accounts and permissions

- What each role may do, for every route, is in `src/utils/permissions.js`. What is not listed: anyone reads, only an admin writes. A new route that writes stays closed until opened there.
- Who signs something comes from the session: `readActor(req)`. Never from the request.
- External agents (any harness) act with an agent token (`kind: 'agent'` in `api_tokens`), as its member and never above `member`, limited by `agentMayRequest`; they hold an issue with a lease (`src/services/claims.js`, `docs/agent-contract.md`). `readWorker(req)` says which agent, `readActor(req)` still the member.
- Agents act with a token per run (`createRunToken`), limited by `runMayRequest`. Whatever people wrote goes into prompts through `untrusted()`.
- Tests use `tests/helpers/server.js`, whose server runs without accounts (`auth: false`, only from code). Tests of accounts and roles start a real one: see `tests/permissions.test.js`.

---

## Stack

- **Backend:** Node.js native HTTP (no framework) — `server.js`
- **Persistence:** SQLite — `data/prism-2.db` (via `better-sqlite3`), managed by `src/services/store.js`. `prism.db` is of a 1.x, never touched, or of 2.0.0-beta.1, opened where it is: `src/utils/databaseFile.js` decides.
- **Frontend:** React 19 + TypeScript + Tailwind CSS v4 + Vite + Zustand (`frontend/`)
- **Build output:** `dist/` (served by backend in production)
- **Frontend tests:** `cd frontend && npm test` (Vitest + React Testing Library)
- **Backend tests:** `npm test` (Node.js `node:test` runner)

## Test Rules

> ⚠️ **CRITICAL — Never run test commands as background tasks (`run_in_background: true`).**
> Session compaction kills background processes mid-run; the run stalls with no output and no error.
> Always run `npm test`, `npm run test:report`, and `node --test` **synchronously (foreground)**.
> For long-running test suites, use `npm run test:report` which emits a compact summary instead of raw TAP output.

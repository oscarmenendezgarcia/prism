# Contributing to Prism

Thanks for your interest in contributing.

## Before you start

- Open an issue before working on a significant change — it avoids duplicate effort and lets us align on approach
- For small fixes (typos, docs, obvious bugs) you can go straight to a PR

## Setup

**Prerequisites:** Node.js ≥ 20. `better-sqlite3` is compiled when no prebuilt binary fits your
platform: see [`docs/installation.md`](docs/installation.md#node-gyp-errors-while-installing).

```bash
git clone https://github.com/oscarmenendezgarcia/prism.git
cd prism
npm install                  # also builds the frontend into dist/
node server.js               # → http://localhost:3000, with its data in ./data
```

To work on the frontend, with the server running, in another terminal:

```bash
cd frontend
npm run dev                  # → http://localhost:5173, reloads as you edit
```

How it is built: [`docs/architecture.md`](docs/architecture.md).

## Making changes

1. Fork the repo and create a branch: `git checkout -b feature/your-thing`
2. Make your changes
3. Run the tests:
   ```bash
   npm test                    # backend
   cd frontend && npm test     # frontend
   ```
4. Open a PR against `main` — squash merge is used, so keep the PR focused

## Design system

UI changes must follow the design system defined in `frontend/tailwind.config.js` and `frontend/src/index.css`. No inline styles — Tailwind tokens only. See `CLAUDE.md` for the full rules.

## Reporting bugs

Use the [bug report template](https://github.com/oscarmenendezgarcia/prism/issues/new?template=bug_report.md).

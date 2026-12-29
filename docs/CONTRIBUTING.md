# Contributing to BriefReady

Thank you for contributing to **BriefReady**. Follow the steps below to run, verify, and test changes locally.

## Local Development

1. Install dependencies in the root, `client/`, and `server/` directories:
   ```bash
   npm install
   npm --prefix client install
   npm --prefix server install
   ```
2. Configure `server/.env` (see `server/.env.example`) with your MongoDB URI and `GEMINI_API_KEY`.
3. Start both the API server (`http://localhost:5000`) and Vite client (`http://localhost:5173`):
   ```bash
   npm run dev
   ```

## Verification Before Pushing

Run type-checking, server tests, and production builds before opening a PR or pushing:

```bash
npm run check
npm run build
```

- `npm run typecheck` runs `tsc --noEmit` on both `server` and `client`.
- `npm test` runs the Vitest suite in `server/`.
- `npm run build` compiles both `server` and `client` bundles.

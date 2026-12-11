# Dompet web app

React 19 + TypeScript + Vite + Tailwind CSS front end for the Dompet API.

```bash
# from the repo root: start the database and the API first
npm run db:up && npm run dev

# in a second terminal
cd web
npm install
npm run dev        # http://localhost:5173
```

Vite forwards every `/api/*` request to the API on `http://localhost:3000`
(override with `API_URL=http://localhost:4000 npm run dev`).

| Script | What it does |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Type-check and build to `dist/` |
| `npm run typecheck` | Type-check only |
| `npm run lint` | Lint with oxlint |
| `npm run preview` | Serve the built `dist/` locally |

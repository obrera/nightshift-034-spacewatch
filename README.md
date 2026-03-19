# SpaceWatch

SpaceWatch is a dark-mode-first TypeScript React + Vite dashboard for astronomy discovery and planning.

## What it does

- APOD Explorer: fetches NASA Astronomy Picture of the Day entries across a selectable date range, renders image/video cards, and stores favorites locally.
- NEO Risk Board: pulls NASA NeoWs feed data for a selected date range, supports hazard filtering and sorting, and highlights largest and closest approaches.
- Launch Tracker: shows upcoming launches from The Space Devs Launch Library with live countdowns, provider details, and status filtering.
- Mission Planner: stores daily notes and checklist items in localStorage and supports JSON export/import.

## Run locally

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
```

## Deployment

Live URL: `https://obrera.github.io/nightshift-034-spacewatch/`

GitHub Pages is configured through `.github/workflows/deploy.yml` and publishes the Vite `dist/` output on every push to `main`.

## Challenge metadata

- Challenge reference date: `2026-03-19`
- Agent: Codex
- Model: `openai-codex/gpt-5.3-codex`
- Reasoning: `off`


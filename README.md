# Lab Monitor

A personal-lab monitoring prototype built with Next.js, React, TypeScript, and Tailwind CSS. It displays hardware statistics, temperature history, and an activity feed, and includes CPU and disk workload controls tied to a specific lab setup.

## Repository guide

| Path | Purpose |
| --- | --- |
| [app/page.tsx](app/page.tsx) | Dashboard, temperature charts, and workload controls. |
| [app/api/stats/route.ts](app/api/stats/route.ts) | Reads the generated `stats.json` file. |
| [app/api/history/route.ts](app/api/history/route.ts) | Reads the generated `temp-history.json` file. |
| [app/api/feed/route.ts](app/api/feed/route.ts) | Activity-feed integration. |
| [app/api/heat/route.ts](app/api/heat/route.ts) | Starts and stops CPU or disk workloads. |
| [scripts/stats-collector.js](scripts/stats-collector.js) | Collects statistics and writes dashboard data. |
| [scripts/](scripts/) | Collector and CPU/disk workload scripts. |
| [package.json](package.json) | Dependencies and npm scripts. |

## Data flow

The collector writes `stats.json` and `temp-history.json` in the project directory. The corresponding API routes read those files, and the dashboard polls the APIs.

The collector schedules statistics collection every ten seconds, saves temperature-history samples at one-minute intervals, and retains a 48-hour history window. The statistics endpoint returns HTTP 503 until its input file exists; the history endpoint returns an empty history when its file is absent.

## Environment and project scripts

This prototype contains machine-specific SSH, filesystem, and integration assumptions. The collector uses system-information libraries and OS commands, including macOS-specific temperature support. Adapt those assumptions to your own authorized lab before starting the collector or workload controls.

The following scripts are defined in `package.json`:

| Script | Definition |
| --- | --- |
| `npm run dev` | `next dev` |
| `npm run build` | `next build` |
| `npm start` | `next start` |
| `npm run lint` | `next lint` |

Starting the Next.js app alone does not start the separate collector or provide its generated data. A portable setup procedure and successful build have not been verified.

## Prototype boundaries

The heat API starts real local or remote CPU/disk workloads. Its route contains no authentication check. Review and restrict access before enabling those controls; this prototype is not documented as safe for public deployment.

Hardware controls, collection, and external integrations have not been exercised in this documentation review.

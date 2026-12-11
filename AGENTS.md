<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Reglas Master del Proyecto

- **Selectores con buscador obligatorio**: Todo `<select>` o selector de opciones en formularios y filtros del sistema (productos, ingredientes, clientes, cuentas bancarias, métodos de pago, categorías, ubicaciones, roles, compañías, etc.) debe usar el componente reutilizable `SearchableSelect` (`src/components/searchable-select.tsx`) con buscador integrado para filtrar opciones al escribir, evitando `<select>` nativos sin búsqueda.
- **Selectores de tasa de cambio (BCV/USD y BCV/EURO)**: Todo campo o input de `Tasa de cambio (Bs./$)` en el sistema debe ser un `SearchableSelect` que permita elegir entre la tasa oficial `BCV/USD` y `BCV/EURO` (obtenidas de `/api/exchange-rate`).

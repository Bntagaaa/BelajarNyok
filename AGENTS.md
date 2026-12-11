# BelajarNyok agent instructions

Maintain the existing React/Vite frontend, Cloudflare Worker API/MCP, and Supabase database. Do not rebuild the platform unnecessarily.

## Production
- Pages: https://belajarnyok.pages.dev ; Pages deployment branch: production (Git source branch: main).
- Worker: https://belajarnyok-mcp.belajarnyokk.workers.dev ; MCP: /mcp.
- Supabase project: djpkshpgkvuqqjljawzv ; schema: bny.
- Build production frontend with VITE_API_URL=https://belajarnyok-mcp.belajarnyokk.workers.dev.
- ALWAYS preserve remote Worker variables with wrangler deploy --keep-vars. Never overwrite PUBLIC_ORIGIN, FRONTEND_ORIGIN, SUPABASE_URL or SUPABASE_ANON_KEY inadvertently.
- Never commit or print service-role keys, passwords, API tokens or other credentials. Use scoped secrets.
- Use new migrations for schema changes; preserve authorization, RLS and existing data.
- Never apply production migrations without first reviewing `supabase db push --dry-run --remote` output and explicit user approval. Full-stack production deployment is manual; its apply input must remain unchecked for preview-only runs.
- Use `CLOUDFLARE_WORKER_API_TOKEN` only for Worker operations and `CLOUDFLARE_API_TOKEN` only for Pages operations. Keep these credentials separate.
- Worker deployments must use `wrangler deploy --keep-vars` to preserve dashboard-managed remote variables.

## Workflow
Inspect existing code; use a short ai/* branch and focused PR. Preserve existing functionality and responsive desktop/mobile layouts. Use Node.js 24, npm ci, npm test, npm run build and Playwright E2E. Use local/demo API for E2E; do not run destructive tests against production.
For frontend-only changes, deploy Pages without redeploying Worker or applying DB migrations. Backend/database changes require separate reviewed production deployment.
Production deployments must target Pages branch production. Verify deployment status and public routes after release; report unverified tests, blockers, and rollback options. Never claim deployment succeeded without evidence.
Use MCP/CMS for study content changes rather than source deployments when possible.

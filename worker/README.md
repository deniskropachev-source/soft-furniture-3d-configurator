# Lead API Worker

## Local setup
1. Install Node.js LTS and Wrangler.
2. Create a local D1 database and apply `worker/schema.sql`.
3. Configure the D1 binding from `wrangler.toml` using the local database ID.
4. Copy `.dev.vars.example` to `.dev.vars`; leave the Bitrix URL unset for safe intake-only testing.
5. Run `npx wrangler dev`.
6. Use `worker/smoke-tests.http` to test health, validation and idempotency.

## Production
Follow `docs/DEPLOY-LEAD-API.md`. Configure a production D1 database and set the Bitrix webhook as a Worker secret. Do not commit .dev.vars or credentials.

The API is not deployed by GitHub Pages. It requires a separately deployed Cloudflare Worker and D1 binding.

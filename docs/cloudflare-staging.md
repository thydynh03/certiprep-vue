# CertiPrep Cloudflare staging

The staging Pages project serves the built React application. Its Pages Functions forward API requests and WebSocket upgrades to the bound Worker on the Pages origin. The Worker uses the staging D1 database, private R2 bucket, and the SQLite-backed `CheckIn` and `Operations` Durable Objects. The staging build includes Workers Logs and sampled traces.

## Prerequisites

- Confirm the intended Cloudflare account and an unused CertiPrep staging project name. The examples use `certiprep-staging`. If it is unavailable, use a name such as `certiprep-<suffix>-staging`. Choose an existing staging project only after verifying its bindings and deployment source.
- Use Wrangler with the intended Cloudflare login or an account-scoped token already configured for the CLI. For initial resource creation the token needs **Workers Scripts Edit**, **Cloudflare Pages Edit**, **D1 Edit**, and **Workers R2 Storage Edit** on that account. A service binding needs Worker access. Keep credentials outside the project and omit them from command arguments and output. No DNS change is needed for the staging `pages.dev` hostname. [Workers permissions](https://developers.cloudflare.com/workers/authorization/workers/) · [API token permissions](https://developers.cloudflare.com/fundamentals/api/reference/permissions/)
- R2 must be active on the account. Cloudflare requires a verified email and a billing profile to activate the subscription. Workers Free has a 10 ms CPU limit per invocation. Use an existing Workers Paid account for this staging test because the current `scrypt` implementation can exceed that limit. Workers Paid starts at $5 per month before usage. Resolve subscriptions and billing with the account owner as a separate step. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [R2 setup](https://developers.cloudflare.com/r2/get-started/)

## Offline check

From the repository root in PowerShell:

```powershell
npm run build
$check = node deploy/prepare-cloudflare-staging.mjs --check | ConvertFrom-Json
$wrangler = 'wrangler@4.171.1'
$env:WRANGLER_SEND_METRICS = 'false'
npm exec --yes --package=$wrangler -- wrangler deploy --config $check.workerConfig --dry-run --outdir "$($check.release)/worker-check"
npm exec --yes --package=$wrangler -- wrangler pages functions build --cwd $check.pagesDir --outfile "$($check.release)/pages-check.mjs"
npm exec --yes --package=$wrangler -- wrangler d1 migrations apply $check.databaseName --config $check.workerConfig --local --persist-to "$($check.release)/d1-check"
```

The prep script packages current assets, Functions, Worker code and ordered SQL migrations into a fresh ignored directory under `test-results/`. The check uses dummy account and D1 IDs and a separate local migration store. It does not read the original SQLite database, import local user records, or create cloud resources.

The current Cloudflare `cf` release candidate requires a newer Node.js 24 patch release than the CertiPrep Windows workstation. Pages Direct Upload with Functions is supported by Wrangler, so the runbook pins a single compatible Wrangler release for both projects. [Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) · [Pages Functions deployment](https://developers.cloudflare.com/pages/functions/get-started/)

## Deploy synthetic staging

Run these only after the account, staging project and plan are confirmed. For an existing staging resource, verify it and reuse its identifier before running a creation command. The Pages project's production branch below refers only to the dedicated staging project.

```powershell
$env:CLOUDFLARE_ACCOUNT_ID = '<confirmed account ID>'
$env:WRANGLER_SEND_METRICS = 'false'
$wrangler = 'wrangler@4.171.1'
$project = 'certiprep-staging'

npm exec --yes --package=$wrangler -- wrangler whoami
npm exec --yes --package=$wrangler -- wrangler pages project list --json
npm exec --yes --package=$wrangler -- wrangler d1 list --json
npm exec --yes --package=$wrangler -- wrangler r2 bucket list

npm exec --yes --package=$wrangler -- wrangler pages project create $project --production-branch staging --force
npm exec --yes --package=$wrangler -- wrangler d1 create "${project}-db"
npm exec --yes --package=$wrangler -- wrangler r2 bucket create "${project}-reports"

npm run build
$stage = node deploy/prepare-cloudflare-staging.mjs --project $project --account-id $env:CLOUDFLARE_ACCOUNT_ID --database-id '<staging D1 UUID>' | ConvertFrom-Json
npm exec --yes --package=$wrangler -- wrangler d1 migrations apply $stage.databaseName --config $stage.workerConfig --remote
npm exec --yes --package=$wrangler -- wrangler deploy --config $stage.workerConfig
npm exec --yes --package=$wrangler -- wrangler pages deploy --cwd $stage.pagesDir --project-name $stage.pagesProject --branch staging --commit-dirty=true
```

The pinned Wrangler's Pages creation `--force` flag opts out of automatic delegation to Workers. Pages deploy reads `wrangler.json` from the supplied project directory. Keep the confirmed account ID in the shell for Pages commands. The Pages configuration rejects `account_id`, while the generated Worker configuration accepts it.

Use the URL reported by Pages. The Worker has its public development and preview URLs disabled. Keep the R2 public development URL disabled and leave the bucket without a public domain. Verify the Pages project uses `CERTIPREP_API` for the exact staging Worker and the Worker uses the confirmed staging D1 UUID. [Pages service bindings](https://developers.cloudflare.com/pages/functions/bindings/#service-bindings) · [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) · [R2 public access](https://developers.cloudflare.com/r2/buckets/public-buckets/)

For the shorter sample URL, pass `--pages-project certiprep` to the packaging script and Direct Upload the Pages project only. This keeps `certiprep-staging-api` and its staging storage bindings. The frontend hostname owns its own browser session cookie.

## Turnstile on credential forms

Create a Managed widget in Cloudflare Turnstile. Include both `certiprep.pages.dev` and `certiprep-staging.pages.dev` if both sample sites remain available. Pass the public sitekey as `--turnstile-site-key` to the staging packaging script. Put the private value in the API Worker's `TURNSTILE_SECRET_KEY` secret through the Cloudflare dashboard or an interactive Wrangler secret prompt. Publish the Worker with both bindings in the same release. Keep the private key outside repository files and command arguments. [Turnstile widget setup](https://developers.cloudflare.com/turnstile/get-started/widget-management/) · [Worker secrets](https://developers.cloudflare.com/workers/configuration/secrets/)

The Worker enforces verification before password checks on registration and login and validates the action and hostname. Exam, check-in, and account session requests use their existing rules. With neither key configured, the sample remains accessible without the widget. A partial configuration fails closed. Local browser tests mock the widget and server checks cover wrong hosts, wrong actions, missing proof and duplicate tokens.

## Staging smoke test

1. Open Pages and confirm `/healthz` returns `{"status":"ok","database":"d1"}`. Register a unique synthetic operator using the pattern `admin-staging-<random suffix>@example.test`. Choose the password in the browser. In that authenticated browser, open `/api/auth/session` and take the account UUID from `user.id`.
2. For a new staging database, generate and execute the first-admin promotion below. It targets just that synthetic account, records the audit event and revokes the prior candidate session. The verification query should return one active staging administrator. Sign back in as that operator.

   ```powershell
   $promotion = Join-Path $stage.release 'staging-admin.sql'
   node deploy/print-staging-admin-sql.mjs --user-id '<synthetic user UUID>' | Set-Content -Encoding utf8 $promotion
   npm exec --yes --package=$wrangler -- wrangler d1 execute $stage.databaseName --config $stage.workerConfig --remote --file $promotion
   ```

3. Use a separate synthetic candidate to check catalog, start and save progress, submit, and open results. Check the QR and WebSocket check-in on the staging hostname. Confirm admin can see the run, search the audit log, and export a private R2 report. Confirm a signed-in candidate receives HTTP 403 for the admin routes and the same report URL.
4. Check Workers Observability for unexpected errors and CPU limit events. Save the Pages URL, deployed Worker version, health response, and smoke results. Staging measurements do not establish production capacity.

If a staging release fails, restore the previous known Pages and Worker versions. Keep D1 migrations forward-compatible and correct a schema issue with another migration. A Durable Object class creation is part of the first Worker deployment and cannot be rolled back to a version before those classes existed. [Worker rollbacks](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/) · [Durable Object migrations](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)

## Verified staging release

- 2026-12-08 deployed [CertiPrep staging](https://certiprep-staging.pages.dev/) using Pages Direct Upload. Pages deployment prefix `0d1a2b26` and Worker version `f1f71097-ad3c-45ba-9a3f-1f0ee13c443c`.
- 2026-12-08 deployed [CertiPrep](https://certiprep.pages.dev/) as the primary sample URL with Pages deployment prefix `76074439`. The previous hostname remains available against the same staging Worker and D1 data. HTTPS health, shared sample identity and exam, submission, check-in, and the signed-in catalog on Chromium were verified at the new hostname.
- Remote D1 applied migrations `0001` and `0002`. The Standard R2 bucket's `r2.dev` public access is disabled. The API Worker is exposed through the Pages service binding.
- Smoke verification used synthetic accounts. HTTPS health returned D1, password verification passed, the 65-question exam opened with no answer leakage, answer save and grading passed, history was visible, WebSocket check-in transferred a synthetic photo, and Chromium verified the responsive administrator dashboard and private R2 download. A candidate received HTTP 403 when requesting the report.

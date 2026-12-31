---
name: rsl-gcp-docker-deployment
description: Make Retail Stock Ledger Docker-ready and deploy it to Google Cloud Run (with Secret Manager, Cloud Scheduler, optional Cloud SQL and Cloud Storage via S3-interop). Contains the Dockerfile template and the exact config changes. Use only when the owner decides to move hosting to GCP or needs a container build; the Dockerfile is intentionally NOT created until then.
---

# Docker + GCP Cloud Run

The app is host-agnostic ([ADR-0015](../../../docs/adr/0015-vercel-first-hosting.md)): standard `next build`,
DB/storage/email/auth behind adapters, no host-specific APIs. This skill only adds container
packaging and GCP wiring. **Write an ADR** ("Move hosting to GCP Cloud Run") before doing it for production.

## Inputs
GCP project id, region (e.g. `asia-south1`), domain, whether the DB stays on Supabase or moves to Cloud SQL, whether storage
moves to GCS.

## Step 1: Next.js standalone output (conditional, keeps Vercel unchanged)
In `next.config.ts`:
```ts
const nextConfig = {
  output: process.env.BUILD_TARGET === 'node' ? 'standalone' : undefined,
  // keep existing options
};
```

## Step 2: Add `Dockerfile` and `.dockerignore`
```dockerfile
# syntax=docker/dockerfile:1
FROM node:22-alpine AS base
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH NEXT_TELEMETRY_DISABLED=1
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV BUILD_TARGET=node
# NEXT_PUBLIC_* values are inlined at build time. No other variable is needed to build.
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL
RUN pnpm build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=8080 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
USER app
EXPOSE 8080
CMD ["node", "server.js"]
```
`.dockerignore`: `node_modules`, `.next`, `.vercel`, `.git`, `data`, `.env*`, `coverage`, `playwright-report`, `test-results`.
(Use the Node LTS version pinned in `.nvmrc` for both `FROM` lines.)

## Step 3: Local verification
```bash
docker build --build-arg NEXT_PUBLIC_SITE_URL=http://localhost:8080 -t rsl:local .
docker run --rm -p 8080:8080 --env-file .env.local -e NEXT_PUBLIC_SITE_URL=http://localhost:8080 rsl:local
curl http://localhost:8080/api/health
```
Login, POS sale and print must work.

## Step 4: GCP setup
```bash
gcloud config set project <PROJECT_ID>
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com cloudscheduler.googleapis.com cloudbuild.googleapis.com
gcloud artifacts repositories create rsl --repository-format=docker --location=<REGION>
# secrets (repeat per secret: DATABASE_URL, BETTER_AUTH_SECRET, CRON_SECRET, and the storage secret(s):
# SUPABASE_SECRET_KEY, or AWS_ACCESS_KEY_ID + AWS_SECRET_ACCESS_KEY)
printf '%s' "<value>" | gcloud secrets create DATABASE_URL --data-file=-
```

## Step 5: Build and deploy
`gcloud builds submit --tag` cannot pass `--build-arg`. Set the `NEXT_PUBLIC_SITE_URL` value as the `ARG` default in the
Dockerfile (it is not a secret), or build with a `cloudbuild.yaml` that passes it.
```bash
gcloud builds submit --tag <REGION>-docker.pkg.dev/<PROJECT_ID>/rsl/app:$(git rev-parse --short HEAD)
gcloud run deploy rsl --image <REGION>-docker.pkg.dev/<PROJECT_ID>/rsl/app:<sha> --region <REGION> \
  --allow-unauthenticated --port 8080 --memory 512Mi --cpu 1 --concurrency 80 --min-instances 0 --max-instances 5 \
  --set-env-vars APP_ENV=production,NEXT_PUBLIC_SITE_URL=https://<domain>,STORAGE_PROVIDER=supabase,SUPABASE_URL=https://<ref>.supabase.co,STORAGE_PRIVATE_BUCKET=rsl-private \
  --set-secrets DATABASE_URL=DATABASE_URL:latest,BETTER_AUTH_SECRET=BETTER_AUTH_SECRET:latest,CRON_SECRET=CRON_SECRET:latest,SUPABASE_SECRET_KEY=SUPABASE_SECRET_KEY:latest
```
- Set `APP_ENV=production`: without `VERCEL_ENV` it defaults to `local`.
- **Before going live, fix client IP detection:** `src/core/context/request-info.ts#getRequestInfo` trusts the first
  `x-forwarded-for` value. Cloud Run's front end appends to a client-supplied header, so read the value the trusted
  proxy added (or put a proxy in front that overwrites the header), else sign-in rate limits can be evaded (spec 09).
- DB on Supabase: `DATABASE_URL` = transaction pooler (6543) with `rsl_app.<ref>`.
- DB on Cloud SQL: follow `rsl-vendor-switch` (DB section) first. Connect via the Cloud SQL connector / private IP.
- Storage on GCS: create a bucket + HMAC key for a service account → `STORAGE_PROVIDER=s3`,
  `S3_ENDPOINT=https://storage.googleapis.com`, `S3_REGION=auto`, `S3_FORCE_PATH_STYLE=true`, `AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`. Copy objects with the `rsl-vendor-switch` storage steps.

## Step 6: Scheduled jobs
For each job in spec 10 §6 (cron routes take `GET`, as Vercel Cron does):
```bash
gcloud scheduler jobs create http rsl-cleanup --location <REGION> --schedule "0 4 * * *" --time-zone "Asia/Kolkata" \
  --uri "https://<domain>/api/cron/cleanup" --http-method GET --headers "Authorization=Bearer <CRON_SECRET>"
```
(Adjust schedules to the IST times listed in the spec.)

## Step 7: Domain, migrations, docs
- Map the domain: `gcloud beta run domain-mappings create --service rsl --domain <domain> --region <REGION>` (or use a load balancer).
- Run `pnpm db:migrate` with `DIRECT_DATABASE_URL` before switching traffic.
- Update `docs/spec/10-deployment-and-environments.md` (new hosting section) and `AGENTS.md` §7 (docker commands), add an ADR,
  write a change record, and record the cut-over in STATUS.md.

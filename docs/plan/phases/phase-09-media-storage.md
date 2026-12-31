# P09: Media and storage

- **Goal:** vendor-neutral object storage plus item images and attachments, controlled per org by entitlements.
- **Depends on:** P01 (T01–T03). T04 needs P02 (item image), P05 (bill photo), P07 (expense receipt).
- **Parallel:** T01–T03 can run on **lane B during W1** (while lane A does P02–P04). T04 runs after the needed phases are merged.
- **Read first:** [modules/media-and-storage.md](../../spec/modules/media-and-storage.md), ADR-0006, ADR-0015, [09-security.md](../../spec/09-security.md) (uploads)
- **Owned paths:** `src/core/storage`, `src/modules/media`, `src/components/shared/media`, `src/app/api/cron/**` (cleanup job only)

## Tasks

### P09-T01 Storage adapter
`StorageAdapter` interface, `supabase` implementation (Storage REST API over `fetch`, no `@supabase/*`; private bucket
`STORAGE_PRIVATE_BUCKET`), `s3` implementation (aws4fetch: presigned PUT/GET, HEAD, DELETE, COPY), `memory`, `none`,
factory `getStorage()` from env. Unit tests with `memory`. A manual verification script `scripts/storage-smoke.ts`
against the `supabase` provider (documents results). Cron jobs go in `vercel.json`.

### P09-T02 Media service
Schema `rsl_media_files` (+ custom migration adding the deferred `*_media_id` foreign keys that exist by then). `createUpload` (permission + entitlement per purpose + quota + content type/size allow-list),
`confirmUpload` (HEAD verify), `getMediaUrl`, `deleteMedia`. Cron job `cleanup` (stale pending, deleted objects).

### P09-T03 UI components
`MediaUploader` (client-side image compression ≤ 1600 px, progress, retry), `MediaImage` (signed URL, placeholder when disabled).

### P09-T04 Integrations
Item image (catalog item form + list thumbnail + POS search thumbnail), purchase bill attachment, expense receipt, store
logo on invoices. Everything is hidden behind `FeatureGate`. Platform org detail shows storage used.

## Acceptance criteria
- [ ] With `media.item_images=false`, no upload UI and the server rejects uploads (`FEATURE_DISABLED`).
- [ ] Quota exceeded → `LIMIT_REACHED`.
- [ ] Switching from `supabase` to an S3-compatible bucket (`STORAGE_PROVIDER=s3`, e.g. R2) works without code changes (documented test).

## Docs to update
modules/media-and-storage, 10-deployment (bucket and keys), 05 (entitlements if changed), 07 registry, STATUS, change records, CHANGELOG.

## Handoff notes
_(fill at end)_

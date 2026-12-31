# Module: Media and storage

**Folder:** `src/modules/media` (business) + `src/core/storage` (adapter) · **Phase:** 09 · **Level:** org

## 1. Purpose
Item images, purchase bill photos, expense receipts and store logos, all switchable per org by the super admin and stored
through a **vendor-neutral storage adapter** ([ADR-0006](../../adr/0006-storage-s3-compatible-adapter.md)).

## 2. Storage adapter (`src/core/storage`)
```ts
interface StorageAdapter {
  createUploadUrl(p: { key: string; contentType: string; maxBytes: number; expiresInSec: number }): Promise<{ url: string; headers: Record<string,string> }>;
  createDownloadUrl(p: { key: string; expiresInSec: number; fileName?: string }): Promise<string>;
  head(key: string): Promise<{ size: number; contentType: string } | null>;
  delete(key: string): Promise<void>;
  copy(fromKey: string, toKey: string): Promise<void>;
}
```
- `supabase` implementation calls the **Supabase Storage REST API with `fetch`** (no `@supabase/*` SDK), with
  `SUPABASE_URL`, `SUPABASE_SECRET_KEY` and the bucket `STORAGE_PRIVATE_BUCKET` (default `rsl-private`)
  ([ADR-0015](../../adr/0015-vercel-first-hosting.md)). The secret key has project-wide access: server-only, used only here.
  Verify in P09-T01 that signed upload URL lifetimes can meet the limit in [09-security.md](../09-security.md).
- `s3` implementation uses **aws4fetch** (SigV4 presigning, fetch-based). It works with: Supabase Storage S3 endpoint,
  Google Cloud Storage XML API with HMAC keys, Cloudflare R2 and AWS S3.
- `memory` implementation for tests. `none` (default) → every call throws `FEATURE_DISABLED`.
- Switching vendor = change `STORAGE_PROVIDER` and its env vars (+ copy objects with `rclone`). No code change.

## 3. Business rules
1. Upload flow: client asks `createUpload({ purpose, entityType, entityId, contentType, size })` → server checks
   permission `media.upload`, the entitlement for the purpose (`media.item_images` or `media.attachments`), and the quota
   `media.storage_mb` → inserts `rsl_media_files` (`pending`) → returns a presigned PUT URL → client uploads directly to
   storage → client calls `confirmUpload(id)` → server `head()` verifies size and type → `ready` → links it to the entity
   (e.g., `rsl_items.image_media_id`).
2. Object key: `org/<orgId>/<purpose>/<yyyy>/<mm>/<mediaId>.<ext>`. The bucket is **private**. Reads use short-lived signed URLs
   (`getMediaUrl`, 10 min), cached per request.
3. Allowed: images (jpeg/png/webp ≤ 5 MB, the client compresses to ≤ 1600 px before upload) and PDFs (≤ 5 MB) for attachments.
4. Deleting replaces the entity link and marks the media `deleted`. A cleanup job deletes objects for `deleted`/stale `pending` rows.
5. When an entitlement is turned **off**, existing images stay stored but are hidden. The UI shows placeholders and upload is disabled.

## 4. Tables
`rsl_media_files` (+ `image_media_id` / `attachment_media_id` / `logo_media_id` columns on entity tables).

## 5. Code map
| Concern | File |
|---|---|
| Adapter interface and factory | `src/core/storage/adapter.ts`, `src/core/storage/index.ts#getStorage` |
| Supabase implementation | `src/core/storage/supabase.ts` |
| S3 implementation | `src/core/storage/s3.ts` |
| Memory implementation | `src/core/storage/memory.ts` |
| Media services | `src/modules/media/service.ts` |
| UI | `src/components/shared/media/MediaUploader.tsx`, `MediaImage.tsx` |

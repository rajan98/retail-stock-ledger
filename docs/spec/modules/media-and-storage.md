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
- `s3` implementation uses **aws4fetch** (SigV4 presigning, fetch-based, so it works on Workers and Node). It works with:
  Supabase Storage S3 endpoint (now), Google Cloud Storage XML API with HMAC keys, Cloudflare R2 and AWS S3.
- `memory` implementation for tests. `none` → every call throws `FEATURE_DISABLED`.
- Switching vendor = change the `S3_*` env vars (+ copy objects with `rclone`). No code change.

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
| S3 implementation | `src/core/storage/s3.ts` |
| Memory implementation | `src/core/storage/memory.ts` |
| Media services | `src/modules/media/service.ts` |
| UI | `src/components/shared/media/MediaUploader.tsx`, `MediaImage.tsx` |

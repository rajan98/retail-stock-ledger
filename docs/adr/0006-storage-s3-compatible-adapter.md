# ADR-0006: Object storage through an S3-compatible adapter

- **Status:** Accepted
- **Date:** 2026-12-31
- **Related:** [modules/media-and-storage.md](../spec/modules/media-and-storage.md)

## Context
Images will be stored in a Supabase bucket now, with the option to move to GCP (or elsewhere) later, behind a feature flag.

## Decision
`StorageAdapter` interface with an `s3` implementation using **aws4fetch** (SigV4 presigned URLs over fetch). Supabase Storage
exposes an S3-compatible endpoint. GCS (XML API + HMAC keys), Cloudflare R2 and AWS S3 speak the same protocol. Clients
upload directly with presigned PUT URLs. The bucket is private and reads use short-lived signed URLs.

## Alternatives considered
| Option | Why not |
|---|---|
| Supabase Storage JS SDK | Vendor lock-in |
| `@aws-sdk/client-s3` | Large bundle and heavier on Workers. aws4fetch is enough for presign + simple calls |
| Proxy uploads through the app | Worker memory and CPU limits. Slower |

## Consequences
+ Vendor switch = env change + object copy (rclone).
− Some providers differ slightly (path style, region names). These are configured via `S3_FORCE_PATH_STYLE`/`S3_REGION`.

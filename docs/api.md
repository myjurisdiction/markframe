# Local HTTP API

Paths below include the Vite proxy prefix. All IDs are UUIDs. JSON requests use `Content-Type: application/json` unless specified. Successful reads and writes return 200 unless listed otherwise. Query the current document before writing. Document revisions begin at 1 and screenshot revisions begin at 0.

| Method and path | Request | Response |
|---|---|---|
| GET /api/health | — | `{status:"ok"}` |
| GET /api/documents | — | `{documents}` with ID, source key, title, revision and timestamps |
| GET /api/documents/:id | — | Document with Markdown and registered image occurrences, including display URLs. Markdown determines visible order |
| PUT /api/documents/:id | `{expectedRevision, markdown}` up to 5 million characters and 5 MiB JSON | Saved document with incremented revision |
| POST /api/documents/:id/assets | Multipart field `image`, one PNG or JPEG | 201 with occurrenceId, assetId, markdownSrc, displayUrl, altText, dimensions and mimeType. Insert the reference and save Markdown separately |
| GET /api/assets/:assetId | — | Original image bytes with detected media type |
| DELETE /api/documents/:id/occurrences/:occurrenceId | — | 204 for unused occurrence cleanup. A live reference returns 409 |
| GET /api/documents/:id/images/:occurrenceId/edits | — | Current editable state and edit revision |
| PUT /api/documents/:id/images/:occurrenceId/edits | `{expectedRevision, state}` using the edit revision and [image model](../shared/imageEdits.ts) | Saved state with new edit revision |
| DELETE /api/documents/:id/images/:occurrenceId/edits | Query parameter expectedRevision | Reset state with new edit revision |
| POST /api/documents/:id/versions | JSON object with optional expectedRevision and description of up to 160 characters | `{created, version}`, 201 for new and 200 for unchanged |
| GET /api/documents/:id/versions | — | `{versions, currentVersionId, currentHash, revision}` without snapshot bodies |
| GET /api/documents/:id/versions/:versionId | — | `{version, snapshot, html}` for read-only preview |
| POST /api/documents/:id/versions/:versionId/restore | `{expectedRevision, expectedHash}`. Include the list's currentHash as expectedHash to guard screenshot changes. Hash is optional | `{version, safety, document}` with new restoration, nullable safety checkpoint and refreshed document |
| POST /api/documents/:id/exports | `{expectedRevision}` | 202 with job and Location pointing to its status |
| GET /api/documents/:id/exports | — | `{jobs}` containing active jobs and up to ten recent terminal jobs |
| GET /api/exports/:jobId | — | Job identity, document ID and revision, status, attempts, queue position, timestamps, safe error fields and downloadAvailable |
| GET /api/exports/:jobId/download | — | Streamed application/pdf attachment. 409 until completed or if failed, 410 if the recorded output is unavailable |

See [job fields](../shared/exportJobs.ts) and [version fields](../shared/versions.ts). Job status progresses from pending through processing to completed or failed. An automatic transient retry can return to pending.

Handled application errors have the shape `{"error":{"code":"…","message":"…"}}`. Common responses include 400 for validation, 404 for missing resources or expired jobs, 409 for conflicting revisions, 413 for size limits, 415 for unsupported uploads, 422 for invalid version content, 429 for a full queue and 500 for unexpected failures. Preserve unsaved text before refreshing after a conflict. Never resubmit a stale draft with a newer revision without reconciling it.

The Markframe assignment gap analysis is approved.

We are now transitioning from the completed Lexical POC
to the actual product implementation.

Current branch:
feature/markdown-editor-mvp

Read AGENTS.md and inspect the current repository before
making changes.

Proceed with MVP Milestone 1:
Persistence and Runtime Asset Foundation.

APPROVED ARCHITECTURE

- Preserve React, TypeScript, Vite and Lexical.
- Preserve the existing MarkdownService and conversion logic.
- Use Node.js and Fastify for the backend.
- Use SQLite for durable document and asset metadata.
- Use the local filesystem for original image assets.
- No authentication or external cloud infrastructure.
- No Redis, distributed queues or microservices.

Select a suitable maintained SQLite integration compatible
with the current Node.js runtime. Explain the choice.

1. BACKEND FOUNDATION

Implement a minimal Fastify backend.

Requirements:

- TypeScript.
- Modular routes, services and database access.
- Request validation.
- Consistent error responses.
- Health endpoint.
- Configurable local storage directory.
- Graceful shutdown.

Configure frontend/backend communication appropriately.

Provide a single root development command that starts
the full application.

2. DATABASE AND DOCUMENT PERSISTENCE

Create the necessary SQLite schema for:

- Documents.
- Original image assets.
- Document image occurrences.

Document records must include:

- Stable document ID.
- Title.
- Canonical Markdown content.
- Revision number.
- Created and updated timestamps.

Store Markdown, not Lexical JSON, as the canonical
document representation.

Introduce schema initialization or lightweight migrations.

3. FIXTURE SEEDING

Use the existing three Trupeer sample documents and ten
image assets to initialize the backend.

Requirements:

- Preserve all original fixtures.
- Never modify or overwrite fixture files.
- Copy or register original image assets in durable storage.
- Create persistent document records.
- Preserve valid Markdown image references.
- Make seeding idempotent.
- Never overwrite user edits when the server restarts.
- Keep existing fixture-based regression tests working.

4. IMAGE ASSET FOUNDATION

Generalize the existing fixture-only image architecture
so it can support runtime assets in the next milestone.

Distinguish between:

- Original image asset identity.
- Image occurrence identity within a document.
- Canonical Markdown image reference.
- Browser-resolved display URL.

Image occurrence identities must remain stable across
editing, reordering, serialization and reload.

Do not derive persistent occurrence identity solely
from document order.

Multiple occurrences of the same original asset must
be able to support independent editing metadata later.

Original assets must remain immutable.

Implement the required backend asset retrieval and
frontend image resolution mechanisms.

Do not implement upload, drag-and-drop or clipboard
insertion UI in this milestone.

5. DOCUMENT API

Implement APIs for:

- Listing documents.
- Retrieving a document.
- Saving updated Markdown.
- Retrieving original image assets.

Use appropriate HTTP status codes and validation.

Implement revision-based protection against stale saves.

Prevent filesystem path traversal and accidental access
outside the configured asset directory.

6. FRONTEND INTEGRATION

Replace fixture-only runtime document loading with
backend-backed document loading.

Preserve the existing Lexical editor, document selector,
Markdown conversion and download functionality.

Implement:

- Loading documents from the backend.
- Debounced autosave.
- Per-document save coordination.
- Saving, saved and error indicators.
- Reload restoration.
- Document switching without losing pending edits.

Ensure:

- Older save requests cannot overwrite newer content.
- Initial editor hydration does not overwrite saved data.
- Failed saves do not silently discard the local draft.
- Pending changes are handled before switching documents.
- Users are warned before leaving with unsaved changes.
- The latest successfully saved state survives reloads
  and backend restarts.

Do not use browser memory as the primary persistence layer.

7. TESTING

Preserve all existing POC tests.

Add tests for:

- Database initialization.
- Idempotent fixture seeding.
- All three documents and ten assets being available.
- Document retrieval and updates.
- Markdown persistence.
- Revision conflict handling.
- Independent document state.
- Invalid document IDs.
- Invalid asset references.
- Failed save handling.
- Original fixture integrity.

Verify manually or through browser automation:

- Editing a document and refreshing the browser.
- Switching documents with pending edits.
- Restarting the backend and restoring saved work.
- Images rendering correctly after reload.
- Existing Markdown export functionality.

8. SCOPE CONSTRAINTS

Do not implement:

- Screenshot annotation tools.
- Fabric.js integration.
- PDF generation.
- Export queues.
- Version history.
- Authentication.
- Image insertion UI.

Avoid unrelated refactoring and preserve working POC
functionality.

9. COMPLETION CRITERIA

This milestone is complete when:

- The full application starts with one command.
- All three sample documents load from the backend.
- All ten original images render correctly.
- Edited Markdown persists in SQLite.
- Reloading and restarting restore saved documents.
- Document switching preserves independent changes.
- Stale saves cannot overwrite newer revisions.
- Existing Markdown downloads remain functional.
- Original fixtures remain unchanged.
- Tests, type checks and production build pass.

At completion report:

1. Architecture and dependency decisions.
2. Database schema.
3. API endpoints.
4. Files created and modified.
5. Persistence and autosave implementation.
6. Tests executed and results.
7. Known limitations.
8. Recommended manual verification steps.

Do not proceed to MVP Milestone 2 without approval.

Begin implementation now.

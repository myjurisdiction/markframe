# Markframe Assignment Gap Analysis

## Review Scope

This review covers the complete root `AGENTS.md`, the two-page Trupeer assignment PDF, the current POC source and tests, package manifest, README, Git branches, and repository status.

The assignment PDF is located at `fixtures/Markdown Editor Assignment - Trupeer.pdf`, rather than under `fixtures/markdown-editor-samples/` as specified in the request. It was extracted with macOS PDFKit because `pdftotext` and `pdfinfo` are unavailable. The current branch is `feature/markdown-editor-mvp`; it and `poc/lexical-markdown` point to POC commit `b596b53`.

No files were changed for this analysis. The worktree already had `AGENTS.md` marked modified; it was left untouched.

## Requirement Coverage

| Assignment requirement | Status | Current implementation |
|---|---|---|
| Single-surface rich Markdown editor | **Implemented for POC** | Lexical editor with CommonMark/GFM and Markdown shortcuts. |
| Headings, lists, links, quotes, inline/fenced code, tables | **Implemented for supplied fixtures** | Imported, edited, exported, and round-trip tested. Fenced language labels include XML, JSON, Go, SQL, and Bash. |
| Image display, relative paths, alt text | **Implemented for fixtures** | Custom inline image node resolves Vite fixture URLs and exports original relative Markdown paths. All ten supplied images are covered. |
| Upload, drag-and-drop, clipboard image insertion | **Missing** | Asset discovery is build-time and fixture-only. There is no runtime upload or insertion API. |
| Persist Markdown and restore after reload | **Missing** | Drafts are in memory per document. They survive switching, but reload or closing the browser loses edits. Download creates a separate Markdown file; it is not persistence. |
| Select an inline screenshot for editing | **Missing** | Images render inline, but there is no screenshot editing surface or selection workflow. |
| Shapes, text annotations, blur, crop, undo/redo | **Missing** | No screenshot-editing library or metadata model is present. Lexical history is registered for text editing; it does not implement screenshot edit history. |
| Preserve annotations/crops across reload and keep them editable | **Missing** | There is no annotation persistence or crop model. |
| PDF export for any document | **Missing** | No PDF renderer or export endpoint exists. |
| PDF pagination, selectable text, image sharpness, annotation/crop alignment | **Missing** | There is no PDF output to evaluate these requirements against. |
| Deterministic repeated exports | **Missing** | No export pipeline exists. |
| Asynchronous exports while editing continues | **Missing** | No export jobs or processing queue exist. |
| Handle 10+ concurrent exports safely | **Missing** | No job queue, worker limit, or browser resource management exists. |
| Bonus local version history | **Missing** | There is no user-facing version history or document revert workflow. |
| Trupeer visual style | **Partial / optional** | The POC has a basic custom editor workspace; it has not been polished to match Trupeer. |
| Submission setup and architecture documentation | **Partial** | `npm run dev` starts Vite only. The README describes backend services and folders that do not exist and says the command starts both frontend and backend. It needs correction for final submission. |

The POC tests cover Markdown conversion, fixture images, editing, in-session document switching, and download behavior. They do not cover image upload/paste/drop, reload persistence, screenshot editing, PDF output, or concurrent export jobs. Browser-level end-to-end interaction testing is also not configured.

## Reusable Implementation

- **`MarkdownEditor` and `editorExtensions`** — retain the Lexical editor and CommonMark/GFM integration.
- **`MarkdownService`** — keep as the Markdown conversion boundary; extend it for runtime assets and persisted documents.
- **`FixtureImageNode`** — use as the basis for a general image node. It currently expects references in the fixture catalog.
- **`TaskCheckboxNode`** — retain for GFM task rendering and state.
- **`DocumentDraftService`** — useful for in-session drafts, but replace or back it with persisted state for reload recovery.
- **`discoverFixtures`** — keep for validation and sample content. It cannot discover user uploads at runtime.
- **Existing tests and three fixtures** — keep as regression coverage through subsequent milestones.

## Recommended Architecture

Build on the existing Vite frontend and Lexical editor. For the complete assignment, add a small local Fastify backend, SQLite metadata, and filesystem storage for original uploaded images and generated PDFs. This supports durable local persistence and Playwright export without cloud services, authentication, or distributed infrastructure.

Suggested records:

- **Document:** stable ID, Markdown content, revision/version, and timestamps.
- **Image asset:** stable ID, owning document, relative Markdown path, MIME type, original dimensions, and storage location.
- **Image edit metadata:** image ID, original coordinate dimensions, crop rectangle, and individually identified annotations.
- **Export job:** immutable document revision/snapshot, status, output path, timestamps, and failure details.

Keep originals immutable. Store uploads under stable document-relative paths so Markdown remains portable. Store crop and annotation metadata separately from both the original asset and Markdown. Use original-image coordinates as the shared coordinate space for editing, persistence, and PDF rendering.

One implementation risk is that the POC maps images to records from the fixture catalog. User uploads need a general asset identity and resolver that works after reload, document switching, and export.

## Recommended Implementation Milestones

### 1. Persistence and runtime asset foundation

Add local document/image APIs, SQLite metadata, filesystem storage, and autosave/reload restoration. Define stable image IDs and document revisions. Preserve the fixture catalog and add tests for persistence and failed writes.

### 2. Image insertion

Add upload, drag-and-drop, and clipboard paste at the Lexical cursor. Preserve the insertion position across asynchronous uploads, validate type and size, and report progress or errors. Verify that failed uploads do not create broken Markdown references.

### 3. Non-destructive screenshot editing

Evaluate and integrate Fabric.js with an inline image selection workflow. Implement shapes, text, blur, crop, and undo/redo. Persist editable metadata separately and reconstruct the editing surface after reload. Test coordinate scaling against the 4K image and the very tall screenshot.

### 4. PDF rendering and pagination

Add Playwright rendering from a consistent document snapshot. Use selectable HTML text, composited image edits, and print CSS for page breaks, screenshot integrity, and heading keep-with-next behavior. Test sharpness, crop/annotation alignment, and text selection.

### 5. Asynchronous export and reliability

Add export job states and a bounded worker/browser-page pool. Exports should use immutable revisions so continued editing cannot change an in-progress job. Test repeat-export determinism, failure isolation, and at least ten simultaneous requests.

### 6. Product hardening and submission

Add clear autosave/upload/export states, recovery from errors, responsive polish, and acceptance testing. Update the README to match the actual architecture and provide a truthful one-command startup instruction and known limitations.

The POC already satisfies the Markdown baseline. The main implementation work is persistence and image ingestion, followed by non-destructive screenshot editing and the PDF pipeline. Implementation should begin only after approval of the proposed direction and first milestone.

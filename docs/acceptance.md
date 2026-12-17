# Assignment coverage

The read-only review began at `da4b0a8` against both pages of [the Trupeer assignment](../fixtures/Markdown%20Editor%20Assignment%20-%20Trupeer.pdf). The matrix includes final rerun evidence. Browser entries refer to automated Chromium scripts in tests/browser. Verified means the named case passed in the local environment. Partially verified identifies a narrower check or unresolved boundary. Not implemented denotes absent scope. Not applicable denotes an excluded requirement. Source paths below start under src or server. Test names without extensions refer to tests/*.test.ts.

| Requirement | Implementation | Evidence | Status | Boundary or follow-up |
|---|---|---|---|---|
| One rich surface, inline typing | editor/MarkdownEditor, editor/editorExtensions | browser/acceptance, markdownImport | Verified | Typed a heading shortcut in a paragraph |
| Headings, paragraphs, emphasis | services/MarkdownService | markdownImport | Verified | Fixture round trips |
| Ordered, unordered and nested lists | editor/editorExtensions | markdownImport | Verified | Includes indentation |
| Links and blockquotes | editor/editorExtensions | markdownImport, pdf | Verified | Unsafe print links removed |
| Inline and fenced code | services/MarkdownService | markdownImport | Verified | Includes language and table cells |
| Tables | editor/editorExtensions | markdownImport | Verified | GFM, no merged cells |
| Task checkboxes | editor/TaskCheckboxNode | markdownImport | Verified | Individual toggle and serialization |
| Cursor placement and upload | services/ImageIngestionService | imageIngestion, persistence | Verified | Multiple delayed files |
| Drag/drop and clipboard paste | editor/ImageInsertionPlugin | imageIngestion, browser/acceptance | Partially verified | Synthetic browser events passed. Check native clipboard and file manager |
| Markdown persistence and reload | App, services/DocumentService | persistence, browser/versions | Verified | Saved content only, unload warning during autosave |
| Select in-document screenshot | editor/ImageNodeView | browser/acceptance | Verified | Mouse and Enter |
| Rectangles, ellipses, arrows | screenshot/FabricScreenshotCanvas | pdf, versions, browser/acceptance | Verified | Drew all three, moved and deleted a rectangle after reload |
| Text content and style | screenshot/ScreenshotEditorModal | versions, pdf, browser/acceptance | Partially verified | Saved text and style. Tiny canvases and font wrapping still need visual review |
| Blur and crop | screenshot/ScreenshotRenderer | pdf, browser/versions | Verified | Actual blur pixels, crop and reset. Blur is reversible |
| Undo and redo | screenshot/imageEditHistory | imageEditModel, browser/versions | Verified | Per editing session |
| Editable metadata, originals and reload | services/ImageEditService, services/AssetService | persistence, versions, browser/acceptance | Verified | Failed metadata fetch withheld pixels until retry |
| Selectable, copyable PDF text | pdf/markdown, pdf/print | pdf | Verified | Text extraction, reader-specific clipboard spacing needs manual review |
| No split images or orphaned headings | pdfPrint, pdf/print | pdf | Verified | A4 fixtures and stress layout, exceptionally large blocks may fragment |
| Sharp tall and 4K screenshots | pdfPrint | pdf | Verified | Embedded pixel dimensions and page bounds |
| Annotation, blur and crop placement | screenshot/ScreenshotRenderer | pdf | Partially verified | Pixel probes, no claim of identical Fabric font metrics |
| Repeated unchanged exports | pdf/PdfExportService | pdf | Verified | Page counts, text and raster hashes on one host |
| Background creation, status and download | routes/exports, editor/PdfExports | exports, browser/pdf | Verified | Missing files and symlinks returned 410 |
| Ten concurrent requests and worker bound | exports/ExportQueue | exports, browser/acceptance | Verified | Ten real PDFs downloaded, peak two processing, typed during work |
| Failure isolation, retry and restart | exports/ExportWorker, exports/ExportJobService | exports | Verified | Interrupted states simulated on reopened SQLite |
| Supplied documents and assets | services/FixtureSeeder | fixtureDiscovery, persistence, pdf | Verified | Three documents and ten images |
| Optional local manual versions and complete snapshots | services/VersionService | versions | Verified | No periodic checkpoints |
| Read-only preview, image and Markdown restoration | editor/VersionHistory | versions, browser/versions | Verified | Asset files must remain |
| Annotation and crop restoration, continued editing | services/VersionService | browser/versions, versions | Verified | Original coordinates retained |
| Safety, append-only history and restoration source | services/VersionService | versions | Verified | Includes failed transaction rollback |
| Optional Trupeer design language | styles.css | browser/acceptance | Partially verified | Original styling reviewed at 1366 and 390 px, no brand equivalence claim |
| One-command startup and tradeoffs | package.json, README | isolated npm ci and two dev starts | Verified | Node 24.15 on macOS |
| Repository link and submission | Git origin | local Git inspection | Partially verified | Remote configured. Publication and evaluator access unverified |
| Authentication and cloud infrastructure | Excluded by brief | assignment p. 1 | Not applicable | Single trusted local user |

## Review before changes at da4b0a8

1. Keep the existing SQLite transactions, detached job snapshots and append-only checkpoints. The image-reference regex can mistake fenced examples for live assets. Screenshot edits have separate revisions. Do not change the 650 ms autosave or turn it into a version scheduler.
2. Hide originals until edit metadata resolves. Avoid stale preview races. Constrain drafts to source bounds. Review discarded upload errors, missing downloads and interrupted file handling.
3. Preserve UUID paths, realpath containment, bound SQL, HTML escaping and the Chromium resource allowlist. Restrict development-server exposure of storage and bound decoded upload dimensions. Deployment on an untrusted network is outside scope.
4. Avoid redrawing the entire source or retaining extra blur buffers. Earlier 100-export sampling showed two workers and a peak summed RSS of 1,168 MiB including shared pages. This is a finite observation, not a leak guarantee.
5. Replace milestone labels and duplicate statuses, review narrow screens and keyboard navigation. Rewrite setup and API guidance. Earlier POC reports are historical.

## Final automated evidence

The [README commands](../README.md#verify) passed in the development workspace and in an isolated copy with a fresh dependency tree. The browser installation command succeeded using the available Playwright cache. This exercise did not provision a fresh operating system.

| Exercise | Observed result |
|---|---|
| Vitest | 74 tests passed across 10 files. Includes Markdown samples, editor ingestion, database failures, revision checks, image state, rendering, jobs and versions |
| TypeScript and Vite | Typecheck and build succeeded. Largest minified JS chunk about 853 kB. Vite issued its size warning |
| PDF browser | Save gating, editing while pending, recovery and download passed |
| Versions browser | Pending save, deduplication, historical pixels, read-only preview, safety, restore, reload, undo/redo and document isolation passed |
| Acceptance browser | Three guides, ten decoded images, typed shortcut, 4K upload, all drawing tools, crop, failed edit save and retry, metadata failure and retry, reload, restore and continued editing passed |
| HTTP burst during editing | Ten simultaneous submissions, ten distinct IDs, ten completed downloads. Peak observed processing count two. Editor accepted typing while jobs ran. The new text persisted and was absent from the first captured PDF |
| Disconnected save | Deliberately aborted PUT produced an error badge. Database retained the previous text. Switching away and back preserved the draft. Editing after reconnect saved it |
| Startup | Two launches with the same isolated storage returned identical document IDs and ten decoded screenshots. Vite rejected direct SQLite access with 403 |
| UI review | Reviewed automated captures of the desktop workspace, 4K and tall editors, annotations and a 390 × 844 viewport. No horizontal page overflow in the narrow check |

### Integrity and failure review

- SQLite integrity and foreign-key checks passed on a test workspace. Reopening and seeding preserve existing records. Schema definitions include indexes for occurrence and edit lookup, job claim, expiry, and version content. The composite restoration key constrains the source to the same document.
- The exact test in `versions.test.ts` saved V1–V3, restored V1 as V4, edited into V5, restored V3 as V6, checked earlier snapshots and reconstructed V5 as V7. Tests cover rollback on safety or restoration failure, missing assets, stale state, concurrent requests, deleted occurrences and independent in-flight exports.
- Upload tests cover unsupported content, deceptive MIME labels, oversize uploads, incomplete PNGs, invalid pixel sizes, failed insertion and document switching. Two intentional uploads receive separate identities. An interrupted OS transfer and power loss during a disk write remain untested.
- Export tests exercise FIFO claims, backpressure, context cancellation, loss and retry limits, interrupted states on restart, partial cleanup, expiry and missing outputs. Recovery uses simulated interrupted records. The concurrency exercises establish finite batch behavior. There is no sustained-load memory guarantee.
- Security review covered bound SQL values, revision checks, path containment, generated filenames, upload constraints, Markdown sanitization, renderer request interception and version validation. The workspace assumes trusted local access. No authentication, independent penetration test or exhaustive secret scan is implied.

## Manual evaluation sequence

1. Start with a fresh storage directory. Type a heading and list, toggle a task, wait for the saved badge and reload. Check Tab navigation and focus visibility.
2. Try file selection, native clipboard paste and an OS file drop at different caret positions. Check ordering, undo and redo. Switch documents while a large upload is pending.
3. Save a baseline. Annotate the 4K logs, blur a row and crop. Save edits, reload and move the annotation. Reset the crop. Check text wrapping near edges at different zoom levels.
4. Save a second version, make an uncheckpointed edit and restore the first. Inspect the safety checkpoint and restoration source. Restore the safety version and continue editing.
5. Export the tall guide and keep typing. Download the PDF, inspect headings and complete images page by page, then copy a paragraph, a table cell and indented code into a plain text editor. Repeat an unchanged export and compare visually.
6. Restart the server and verify history and recent downloads. Try the same workflow with a narrow window and keyboard navigation. Screen-reader, touch and cross-platform PDF reader behavior require separate checks.

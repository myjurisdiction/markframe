MVP Milestone 1: Persistence and Runtime Asset Foundation
has been completed and approved.

Proceed with MVP Milestone 2: Image Insertion.

Current branch:
feature/markdown-editor-mvp

Read AGENTS.md and inspect the current repository.

Understand the existing:

- Lexical editor architecture.
- Custom image node implementation.
- MarkdownService.
- Backend document and asset APIs.
- SQLite schema.
- Filesystem storage.
- Asset and image occurrence identity.
- Autosave and revision management.

Reuse existing infrastructure wherever possible.
Do not recreate functionality from Milestone 1.

==================================================

1. # OBJECTIVE

Complete the image insertion requirements from the
Trupeer assignment.

Users must be able to insert images anywhere in the
document through:

1. File upload.
2. Drag-and-drop.
3. Clipboard paste.

Inserted images must be persisted, serialized into
Markdown and restored correctly after reload.

================================================== 2. BACKEND IMAGE UPLOAD
==================================================

Implement or extend the existing asset API to support
runtime image uploads.

Requirements:

- Accept multipart/form-data image uploads.
- Associate uploaded images with the correct document.
- Support PNG and JPEG images at minimum.
- Validate actual image content, not just file extensions
  or client-provided MIME types.
- Validate configurable file-size limits.
- Generate safe, unique storage filenames.
- Preserve the original image bytes and resolution.
- Extract and persist original image dimensions.
- Persist asset metadata in SQLite.
- Store original images in the configured filesystem
  storage directory.
- Prevent path traversal and filename collisions.
- Clean up partially stored files if persistence fails.
- Return consistent API error responses.

Use the existing stable asset and occurrence model.

Do not overwrite existing original image assets.

Return sufficient information for the frontend to
construct an image node, including:

- Asset ID.
- Image occurrence ID, where appropriate.
- Canonical Markdown reference.
- Display URL.
- Original width and height.
- MIME type.

Reuse the existing asset retrieval endpoint.

================================================== 3. SHARED FRONTEND IMAGE INGESTION
==================================================

Create a reusable image ingestion service or plugin.

All three insertion mechanisms must use the same
validation, upload and insertion workflow.

The shared workflow should:

1. Identify the target document.
2. Capture the intended insertion position.
3. Validate the selected image.
4. Upload the image to the backend.
5. Receive the persistent image reference.
6. Construct or update the Lexical image node.
7. Serialize the updated document through MarkdownService.
8. Trigger the existing autosave mechanism.

Avoid duplicating upload logic across components.

Provide clear upload and failure states.

================================================== 4. FILE PICKER INSERTION
==================================================

Add an Insert Image action to the editor toolbar.

Requirements:

- Open a native file picker.
- Accept supported image formats.
- Preserve the editor selection before opening the picker.
- Insert the uploaded image at the intended cursor position.
- Restore appropriate editor focus after insertion.
- Handle file-picker cancellation without changing the
  document.
- Support inserting multiple selected images in order
  if this can be implemented without unnecessary complexity.

Do not append images to the end of the document unless
that is the intended insertion position.

================================================== 5. DRAG-AND-DROP INSERTION
==================================================

Implement image insertion through external file drops.

Requirements:

- Accept supported image files dragged from the OS.
- Determine the intended insertion position from
  the drop location within the editor.
- Insert images at the drop position.
- Provide appropriate drag-over feedback.
- Prevent unintended browser navigation when dropping
  supported image files.
- Preserve the order of multiple dropped images.
- Reject unsupported files gracefully.

Do not interfere with existing Lexical text dragging,
selection or internal document interactions.

================================================== 6. CLIPBOARD IMAGE PASTE
==================================================

Implement image insertion through clipboard paste.

Requirements:

- Detect image files in ClipboardEvent.clipboardData.
- Support screenshots copied directly to the clipboard.
- Support PNG and JPEG clipboard image data.
- Insert pasted images at the active editor selection.
- Upload clipboard images through the shared ingestion
  pipeline.
- Generate a reasonable filename for unnamed clipboard
  images.

Important:

- Ordinary text paste must continue working.
- Markdown and rich-text paste must not be broken.
- Only intercept paste events when supported image
  content is being handled.
- Prevent duplicate insertion caused by multiple
  clipboard event handlers.

================================================== 7. CURSOR AND ASYNCHRONOUS INSERTION
==================================================

Image uploads are asynchronous.

Do not assume that the user's current selection after
upload completion is the original insertion position.

Implement a reliable strategy to preserve insertion
positions while users continue editing.

Consider using temporary upload placeholder nodes
or another robust Lexical-compatible anchoring mechanism.

Requirements:

- Preserve the intended insertion location.
- Allow users to continue editing during upload.
- Replace a successful upload placeholder with the
  persisted image node.
- Remove or clearly mark failed upload placeholders.
- Do not serialize unresolved placeholders into
  canonical persisted Markdown.
- Handle multiple concurrent image uploads.
- Preserve insertion order.
- Do not insert an image into the wrong document if
  the user switches documents during upload.
- Do not restore an image that the user deleted
  while its upload was pending.

Keep the implementation simple but reliable.

================================================== 8. IMAGE NODE AND MARKDOWN COMPATIBILITY
==================================================

Reuse or extend the existing custom image node.

The image node must distinguish between:

- Original image asset identity.
- Stable image occurrence identity.
- Canonical Markdown reference.
- Browser-resolved display URL.
- Alt text.
- Original image dimensions.

Requirements:

- Uploaded and fixture images should use a consistent
  document image model.
- Persistent occurrence IDs must survive reload,
  serialization and image reordering.
- Multiple occurrences of the same underlying asset
  must remain independently identifiable.
- Preserve original image resolution.
- Render images responsively.
- Maintain image aspect ratio.
- Do not embed Base64 image data in Markdown.
- Do not persist temporary blob URLs.
- Do not serialize browser-specific display URLs.

All uploaded images must serialize into valid Markdown
using the persistent reference defined by our existing
backend architecture.

Do not break existing fixture image references.

================================================== 9. PERSISTENCE AND AUTOSAVE INTEGRATION
==================================================

Integrate image insertion with the persistence
architecture implemented in Milestone 1.

Requirements:

- Persist the asset before saving a Markdown reference
  that depends on it.
- Trigger autosave after successful image insertion.
- Ensure document revision handling remains correct.
- Ensure image references survive browser reload.
- Ensure uploaded images survive backend restarts.
- Ensure switching documents does not lose inserted images.
- Prevent failed uploads from creating broken references.
- Preserve the last successfully saved document state.

Do not introduce a second document persistence mechanism.

================================================== 10. USER EXPERIENCE
==================================================

Provide a minimal but polished image insertion experience.

Include:

- Insert Image toolbar action.
- Upload progress or loading feedback.
- Clear drag-and-drop feedback.
- Visible upload errors.
- Appropriate editor focus restoration.
- Responsive image rendering.

Do not block the entire document editor while an image
is uploading.

Avoid unnecessary UI complexity.

================================================== 11. AUTOMATED TESTING
==================================================

Preserve all existing POC and Milestone 1 tests.

Add focused tests covering:

Backend:

- Valid PNG upload.
- Valid JPEG upload.
- Unsupported file rejection.
- Invalid image content rejection.
- Oversized file rejection.
- Unique asset identity.
- Correct image metadata.
- Successful asset retrieval.
- Upload failure cleanup.
- Persistence after backend restart.

Frontend and editor:

- Image insertion at the intended position.
- Markdown serialization of uploaded images.
- Image reference restoration after re-import.
- Preservation of alt text.
- Multiple image insertion order.
- Document isolation.
- Failed upload handling.
- Document switching during an upload.
- Ordinary text paste regression.
- Existing fixture compatibility.

Use existing testing infrastructure wherever possible.

Add browser-level tests or provide explicit manual
verification instructions for interactions that cannot
be adequately tested with the current environment.

================================================== 12. SCOPE CONSTRAINTS
==================================================

Do not implement:

- Screenshot annotations.
- Fabric.js integration.
- Blur tools.
- Cropping tools.
- Annotation undo/redo.
- PDF generation.
- Export queues.
- Version history.
- Authentication.
- External cloud storage.

These belong to subsequent milestones.

Do not modify the original Trupeer fixtures.

Do not introduce unrelated refactoring.

Do not unnecessarily change the existing dependency
versions or Markdown conversion pipeline.

================================================== 13. COMPLETION CRITERIA
==================================================

Milestone 2 is complete when:

1. Users can insert images using the file picker.
2. Users can insert images through drag-and-drop.
3. Users can paste clipboard screenshots.
4. Images appear at their intended document positions.
5. Uploading images does not block document editing.
6. Uploaded image assets are persisted in the backend.
7. Markdown contains valid persistent image references.
8. Uploaded images survive browser reload.
9. Uploaded images survive backend restart.
10. Upload failures do not corrupt document content.
11. Document switching does not mix uploaded images.
12. All three original fixtures continue working.
13. Existing and newly added tests pass.
14. TypeScript checks pass.
15. Production build succeeds.
16. Original fixture files remain unchanged.

================================================== 14. COMPLETION REPORT
==================================================

At completion, provide:

1. Implementation summary.
2. Files created and modified.
3. Dependencies added and justification.
4. Backend API changes.
5. Image ingestion architecture.
6. Cursor preservation strategy.
7. Asset and occurrence identity handling.
8. Persistence integration.
9. Tests executed and actual results.
10. Known limitations.
11. Detailed manual testing instructions.

Do not proceed to MVP Milestone 3:
Non-destructive Screenshot Editing.

Begin implementation now.

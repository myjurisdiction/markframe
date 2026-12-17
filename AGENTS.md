# AGENTS.md — Markframe

## 1. Project Context

Markframe is a standalone Markdown and Screenshot Editor developed as part of the Trupeer technical assessment.

It enables users to:

1. Create and edit documents using a single-surface WYSIWYG Markdown editor.
2. Insert and edit screenshots directly inside documents.
3. Export documents as high-quality PDFs.
4. Preserve document content and image edits across application reloads.

The goal is to build a focused, reliable and polished product rather than maximize the number of features.

Prioritize:

- Product quality and user experience.
- Correctness and reliability.
- Maintainable architecture.
- Non-destructive image editing.
- Consistent document rendering.
- Resource-efficient PDF generation.

Avoid unnecessary infrastructure and premature abstractions.

## 2. Assignment Requirements

The implementation must satisfy three primary functional areas.

### 2.1 Markdown Editor

- Provide a single-surface rich-text editing experience.
- Markdown formatting must be applied inline as users type.
- Support headings, paragraphs, ordered and unordered lists, links, blockquotes, inline code, fenced code blocks and tables.
- Support image insertion anywhere in a document at the current cursor position.
- Support image insertion through:
  - File upload.
  - Drag and drop.
  - Clipboard paste.
- Persist documents as Markdown.
- Restore saved work after application reloads.

The editor should feel like a modern documentation tool rather than a raw Markdown editor with a separate preview pane.

### 2.2 Screenshot Editor

Users must be able to select any screenshot inside a document and edit it without leaving the editor.

Required tools:

- Shapes.
- Text annotations.
- Blur.
- Crop.
- Undo and redo.

Image editing must be non-destructive.

When a document is reopened:

- Every annotation must remain individually movable.
- Existing annotations must remain editable.
- Annotations must be removable.
- Crops must remain adjustable.
- Crops must be resettable.
- Original image assets must remain preserved.

Image editing metadata and original image assets must be stored separately.

### 2.3 PDF Download

Users must be able to export any document as a PDF.

PDF output must satisfy:

- Screenshots must never split across pages.
- Headings must not be orphaned at the bottom of a page.
- High-resolution screenshots must remain sharp.
- Text must remain selectable and copyable.
- Annotations and crops must appear at exactly the same positions as in the editor.
- Repeated exports of an unchanged document must produce visually and structurally identical PDFs.

PDF generation must be asynchronous.

Users must be able to continue editing while an export is processing.

The export system must support at least 10 simultaneous export requests without crashing or significantly degrading the editor.

## 3. Existing POC: Validated Baseline

The Lexical Markdown POC has been completed on the `poc/lexical-markdown` branch.

The current development branch should build upon that implementation.

### Existing Technology Stack

- React.
- TypeScript.
- Vite.
- Lexical 0.54.0.
- @lexical/mdast.
- CommonMark and GFM extensions.
- Vitest.

### Existing Capabilities

- Single-surface Lexical editor.
- Markdown import and export.
- Headings and inline formatting.
- Lists and nested lists.
- Links and blockquotes.
- Inline and fenced code blocks.
- Tables.
- GFM task checkboxes.
- Custom image nodes.
- Relative image reference preservation.
- Three supplied Markdown fixtures.
- Ten supplied image assets.
- Per-document in-memory draft management.
- Markdown download.
- Automated Markdown round-trip tests.

### Existing Services and Components

- `MarkdownService.ts`
- `DocumentDraftService.ts`
- `FixtureImageNode.tsx`
- `TaskCheckboxNode.tsx`
- `MarkdownEditor.tsx`
- `editorExtensions.ts`
- `discoverFixtures.ts`

Inspect the actual repository before making changes.

Do not unnecessarily replace, duplicate or rewrite working POC functionality.

Preserve the existing fixture compatibility and tests.

## 4. Reference Fixtures

The original Trupeer sample assets are located under:

`fixtures/markdown-editor-samples/`

They contain three Markdown documents and ten associated images.

Treat these files as read-only.

Requirements:

1. Preserve original filenames and relative references.
2. Do not modify or overwrite original fixtures.
3. Continue testing against all three documents.
4. Preserve existing image ordering and positioning.
5. Include the high-resolution and unusually tall screenshots in visual testing.
6. Verify all image references resolve correctly.

The supplied assignment PDF is the primary source of product requirements.

Do not infer requirements that contradict the assignment.

## 5. Engineering Architecture

Use a modular architecture with clear boundaries between:

- Document management.
- Markdown conversion.
- Image asset management.
- Screenshot editing.
- Persistence.
- PDF rendering.
- Asynchronous export processing.

Keep business logic separate from React components.

### Core Architecture Principles

1. Markdown is the canonical document representation.
2. Lexical EditorState is the runtime editing representation.
3. Original image assets must remain immutable.
4. Image-editing metadata must be independently persisted.
5. Rendered image previews must be derived from source assets and editing metadata.
6. PDF generation must operate on a consistent document snapshot.
7. Editing and exporting must not interfere with each other.
8. Document and image references must remain valid after reload.

Prefer small, well-defined services over large components that combine unrelated responsibilities.

## 6. Markdown Editor Requirements

Maintain the existing Lexical implementation.

Preserve support for:

- Headings.
- Paragraphs.
- Bold and italic formatting.
- Links.
- Ordered and unordered lists.
- Nested lists.
- Blockquotes.
- Inline code.
- Fenced code blocks.
- Tables.
- GFM task checkboxes.
- Images.

### Markdown Editing Behaviour

- Markdown shortcuts must transform into rich-text formatting.
- Editing must happen directly inside the document.
- Avoid a separate Markdown source and preview layout.
- Preserve document structure during import and export.
- Handle keyboard navigation and selection consistently.

### Image Insertion

Implement:

- File upload.
- Drag-and-drop.
- Clipboard paste.

Images must be inserted at the current cursor position.

Handle asynchronous uploads without losing the intended insertion position.

Provide appropriate loading, success and failure feedback.

Do not insert broken image references when uploads fail.

Validate file types and reasonable size limits.

## 7. Image Asset Management

Separate original assets from their editing metadata.

Use a consistent image identity across:

- Lexical nodes.
- Markdown references.
- Image storage.
- Screenshot editing.
- PDF rendering.

An image record should contain the information necessary to identify the original asset and its editing state.

Do not permanently modify original image files during annotation or cropping.

Avoid storing Base64 image data inside Markdown documents.

Choose an appropriate local persistence strategy after inspecting the existing application architecture.

No external cloud storage is required for this assignment.

## 8. Screenshot Editing Architecture

The screenshot editor must integrate with the existing Markdown editor.

Users must be able to open an image editor by selecting an inline image.

Evaluate an appropriate image-editing library, such as Fabric.js, before implementation.

### Required Tools

- Rectangle and other relevant shapes.
- Text annotations.
- Blur regions.
- Cropping.
- Undo.
- Redo.

### Non-destructive Editing

Maintain structured editing metadata independently from the source image.

The metadata should support:

- Annotation identity.
- Annotation type.
- Position and dimensions.
- Styling properties.
- Text content.
- Blur-region geometry.
- Crop coordinates.
- Editing history where required.

Annotations must remain individually editable after document reload.

Cropping must preserve enough original image information to allow adjustment and reset.

Blur regions must reliably obscure the underlying content in exported output while retaining editable blur metadata.

### Coordinate Consistency

Define a consistent coordinate system for:

- Original image dimensions.
- Displayed image dimensions.
- Annotation positions.
- Crop coordinates.
- Exported PDF dimensions.

Ensure scaling and resizing do not change annotation alignment.

## 9. Persistence Requirements

The application must preserve document content and screenshot edits across browser reloads.

The assignment permits local persistence and does not require external cloud infrastructure or authentication.

Choose the simplest reliable architecture that satisfies the requirements.

Evaluate:

- Local backend with filesystem storage.
- IndexedDB.
- A lightweight embedded database.
- Other appropriate local persistence mechanisms.

Do not introduce unnecessary distributed infrastructure.

### Persistence Responsibilities

Persist:

- Markdown document content.
- Image assets.
- Image-editing metadata.
- Crop information.
- Annotation properties.
- Document-to-image relationships.

Ensure document and image updates remain consistent.

Handle interrupted saves and failed operations gracefully.

Avoid losing the last successfully saved document state.

## 10. PDF Generation Architecture

PDF export is a critical part of the assignment.

Evaluate a reliable rendering approach, including Playwright where appropriate.

### PDF Requirements

- Selectable and copyable text.
- Sharp high-resolution screenshots.
- Correct annotation rendering.
- Correct crop rendering.
- Consistent typography and layout.
- No screenshot splitting across pages.
- No orphaned headings.
- Predictable margins and page dimensions.

Use appropriate print CSS and pagination rules.

Consider:

- `break-inside: avoid`.
- Heading keep-with-next behaviour.
- Image sizing constraints.
- Font loading.
- Deterministic rendering.
- High-resolution image handling.

Do not flatten the entire document into a single image.

Preserve selectable document text.

### Deterministic Exports

Exporting an unchanged document repeatedly must produce visually and structurally identical output.

Use a consistent document snapshot and rendering configuration.

Account for asynchronous font and image loading before producing the PDF.

## 11. Asynchronous Export Processing

PDF generation must not block the editor.

When a user requests an export:

1. Capture a consistent document snapshot.
2. Create an export job.
3. Process the job independently.
4. Report its status.
5. Make the PDF available when complete.

Support:

- Pending jobs.
- Processing jobs.
- Completed jobs.
- Failed jobs.
- Error reporting.
- Download availability.

### Concurrency and Resource Management

The system must handle at least ten simultaneous export requests.

Consider:

- Bounded job queues.
- Controlled worker concurrency.
- Browser/page resource management.
- Cleanup after completion.
- Failure isolation.
- Memory consumption.
- Retry behaviour where appropriate.

One failed export must not crash the application or affect other export jobs.

Do not create an unnecessarily complex distributed job-processing system for this assignment.

## 12. User Experience and Product Quality

The application should feel like a focused, polished documentation product.

Prioritize:

- Intuitive editing.
- Clear navigation.
- Responsive layouts.
- Immediate editing feedback.
- Autosave status.
- Upload progress.
- Screenshot editing controls.
- Undo/redo feedback.
- Export progress and error states.
- Clear recovery from failed operations.

The Trupeer design language is an optional enhancement.

Prioritize core functional correctness before visual polish.

## 13. Testing and Quality Assurance

Use automated tests and manual validation.

### Markdown Tests

- All three sample documents load.
- All supported Markdown structures survive round-tripping.
- Image references remain valid.
- New image insertion works through upload, paste and drag-and-drop.

### Screenshot Editing Tests

- Annotations can be created.
- Annotations can be moved.
- Annotations can be edited.
- Annotations can be deleted.
- Blur regions render correctly.
- Crops can be adjusted and reset.
- Undo and redo work.
- Image edits survive reload.

### Persistence Tests

- Documents survive reloads.
- Image assets remain available.
- Editing metadata is restored.
- Document and image references remain consistent.
- Failed saves do not silently lose work.

### PDF Tests

- Screenshots are not split across pages.
- Headings are not orphaned.
- Text remains selectable.
- High-resolution images remain sharp.
- Crops and annotations match the editor.
- Repeated exports are deterministic.
- At least ten simultaneous export requests are handled safely.

### Engineering Checks

Before completing a milestone:

- Run automated tests.
- Run TypeScript checks.
- Run the production build.
- Review the Git diff.
- Verify original fixtures remain unchanged.
- Report known limitations.

Never claim functionality works without verification.

## 14. Development Workflow for Coding Agents

Before starting any implementation:

1. Read this AGENTS.md file.
2. Inspect the existing repository.
3. Understand the completed POC architecture.
4. Review relevant assignment requirements.
5. Identify existing reusable services and components.
6. Identify technical risks.
7. Propose an implementation plan.
8. Define acceptance criteria.

For significant architectural changes, present the plan and wait for approval.

### Implementation Rules

- Use TypeScript throughout.
- Prefer existing dependencies when appropriate.
- Avoid unnecessary packages.
- Verify library APIs against installed versions.
- Keep changes narrowly scoped.
- Avoid unrelated refactoring.
- Preserve existing working tests.
- Do not modify original fixtures.
- Do not overengineer.
- Explain important architectural tradeoffs.

Implement in independently testable milestones.

After each milestone, report:

1. What was implemented.
2. Files created or modified.
3. Architectural decisions.
4. Tests executed.
5. Test results.
6. Known limitations.
7. Recommended next steps.

Wait for review before expanding into the next major scope.

## 15. Prioritization

Follow this priority order:

### P0 — Mandatory functionality

- Markdown editor.
- Image upload, drag-and-drop and clipboard paste.
- Document persistence.
- Non-destructive screenshot editing.
- Shapes, text, blur and crop.
- Undo and redo.
- PDF generation.
- PDF pagination and selectable text.
- Asynchronous exports.
- Safe concurrent export processing.

### P1 — Product hardening

- Error recovery.
- Resource management.
- Responsive design.
- Improved editing experience.
- Export progress and status.
- Performance optimization.

### P2 — Optional enhancements

- Local version history.
- Trupeer-inspired visual design refinements.

Do not prioritize optional enhancements over mandatory requirements.

## 16. Submission Requirements

The final repository must include:

- Clear installation instructions.
- A single-command application startup workflow.
- Architecture and implementation documentation.
- A short description of key architectural decisions and tradeoffs.
- Known limitations and future improvements.

The submitted application must be runnable and demonstrable without external cloud configuration or authentication.

---

**Final engineering principle:**

Build a focused, reliable product that demonstrates strong engineering judgment.

Correctness, consistency, persistence and user experience are more important than adding features that are not required by the assignment.

# Markframe

## Current implementation

The current branch contains the Lexical Markdown editor and MVP Milestone 1 document persistence foundation. Documents are stored as Markdown in SQLite; original sample images are copied into local storage and served by the Fastify API. Screenshot annotation, image insertion and PDF export remain future milestones.

**A Markdown-first document editor with non-destructive screenshot editing and asynchronous PDF exports.**

Markframe is a lightweight document creation tool that brings Markdown editing, screenshot annotation and PDF generation into a single workspace.

The goal is to make technical documentation and visual guides easier to create, edit, maintain and share without switching between multiple tools.

## ✨ Overview

Creating technical documentation often involves multiple disconnected workflows: writing content, capturing screenshots, annotating images, maintaining documentation and exporting everything into a shareable format.

Markframe brings these workflows together.

Write documents using a rich Markdown editing experience, insert screenshots directly into your content, annotate images without modifying the original assets, and export the complete document as a high-quality PDF.

## 🚀 Core Features

### 1. Markdown Editor

- Single-surface WYSIWYG Markdown editing.
- Headings, lists, links, blockquotes and code blocks.
- Markdown tables.
- Image insertion through file upload, drag-and-drop and clipboard paste.
- Automatic document persistence.

### 2. Screenshot Editor

- Edit screenshots directly within the document.
- Add rectangles, circles, arrows and text annotations.
- Blur sensitive information.
- Crop and adjust screenshots.
- Undo and redo editing operations.
- Non-destructive image editing with independently editable annotations.
- Preserve editing metadata across document reloads.

### 3. PDF Export

- High-quality PDF generation.
- Selectable and copyable document text.
- Consistent screenshot rendering and annotation positioning.
- Intelligent page-break handling.
- Preserve image sharpness, including high-resolution screenshots.
- Asynchronous PDF generation without interrupting document editing.
- Concurrent export processing.

## 🏗️ Architecture

Markframe follows a modular frontend/backend architecture.

| Layer                 | Technology              |
| --------------------- | ----------------------- |
| Frontend              | React, TypeScript, Vite |
| Markdown editor       | Lexical                 |
| Screenshot editing    | Fabric.js               |
| Backend               | Node.js, Fastify        |
| Database              | SQLite                  |
| File storage          | Local filesystem        |
| PDF generation        | Playwright              |
| Background processing | Bounded job queue       |

### Non-destructive Image Editing

Original image assets are preserved independently from their editing metadata.

Annotations, blur regions and crop configurations are stored as structured data rather than permanently applied to the original image.

This allows screenshots to be reopened and edited without losing their previous modifications.

### Asynchronous PDF Generation

PDF exports are handled independently from the document editing experience.

When an export is requested, the application captures a document snapshot and creates an export job. Background workers process queued jobs and make the generated PDF available once processing completes.

Bounded concurrency helps prevent simultaneous export requests from exhausting application resources.

## 📁 Project Structure

```text
markframe/
├── src/                 # React editor, fixture regression helpers, services
├── server/              # Fastify routes, SQLite schema, persistence services
├── tests/               # Vitest editor, fixture and persistence tests
├── fixtures/            # Read-only Markdown samples and original images
├── storage/              # Local SQLite database and immutable asset copies (ignored)
└── package.json
```

## ⚙️ Getting Started

### Prerequisites

- Node.js (LTS)
- npm

### Installation

```bash
git clone <repository-url>
cd markframe
npm install
```

### Start the application

```bash
npm run dev
```

The application will start the frontend and backend development servers.

Refer to the application logs for their local URLs.
The local database and copied images are stored under `storage/` by default. Set `MARKFRAME_STORAGE_DIR` to use another directory.

## 🧪 Engineering Priorities

The project prioritizes:

- Consistent document state and persistence.
- Non-destructive image editing.
- Reliable annotation coordinate transformations.
- Deterministic document rendering.
- Isolated asynchronous export jobs.
- Controlled concurrency and resource management.
- Maintainable and extensible architecture.

## 🛣️ Development Roadmap

- [x] Single-surface Markdown editor.
- [x] Markdown document persistence.
- [ ] Image upload, drag-and-drop and clipboard support.
- [ ] Non-destructive screenshot annotations.
- [ ] Crop, blur and undo/redo.
- [ ] Image editing persistence.
- [ ] High-quality PDF export.
- [ ] Intelligent PDF pagination.
- [ ] Asynchronous export processing.
- [ ] Concurrent export handling.
- [ ] Automated testing and documentation.

## 💡 Design Philosophy

Markframe is built around three principles:

1. **Simplicity:** A focused writing and documentation experience without unnecessary complexity.
2. **Preservation:** Original images and document content should remain recoverable and editable.
3. **Reliability:** Saving, editing and exporting should behave consistently, even under demanding workloads.

---

Built with React, TypeScript and a little engineering curiosity.

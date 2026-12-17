import type { PdfExportService } from "../pdf/PdfExportService";
import { createReadStream } from "node:fs";
import type { FastifyInstance } from "fastify";
import { ApiError, DocumentService } from "../services/DocumentService";
import { AssetService } from "../services/AssetService";
import { ImageEditService } from "../services/ImageEditService";

const idPattern =
  "^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$";
const DEFAULT_MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

export async function registerApiRoutes(
  app: FastifyInstance,
  service: DocumentService,
  assets: AssetService,
  exports: PdfExportService,
  imageEdits: ImageEditService,
  maxUploadBytes = DEFAULT_MAX_UPLOAD_BYTES,
) {
  app.post<{ Params: { id: string }; Body: { expectedRevision: number } }>(
    "/api/documents/:id/pdf",
    {
      schema: {
        params: {
          type: "object", required: ["id"],
          properties: { id: { type: "string", pattern: idPattern } },
        },
        body: {
          type: "object", required: ["expectedRevision"], additionalProperties: false,
          properties: { expectedRevision: { type: "integer", minimum: 1 } },
        },
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const { pdf, revision } = await exports.generate(id, request.body.expectedRevision);
      return reply.type("application/pdf")
        .header("Cache-Control", "no-store")
        .header("Content-Disposition", `attachment; filename="markframe-${id}-r${revision}.pdf"`)
        .send(pdf);
    },
  );
  app.get("/api/health", async () => ({ status: "ok" }));
  app.get("/api/documents", async () => ({ documents: service.list() }));
  app.get<{ Params: { id: string } }>(
    "/api/documents/:id",
    {
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: { id: { type: "string", pattern: idPattern } },
          additionalProperties: false,
        },
      },
    },
    async (request) => service.get(request.params.id),
  );
  app.get<{ Params: { id: string; occurrenceId: string } }>(
    "/api/documents/:id/images/:occurrenceId/edits",
    {
      schema: {
        params: {
          type: "object",
          required: ["id", "occurrenceId"],
          properties: {
            id: { type: "string", pattern: idPattern },
            occurrenceId: { type: "string", pattern: idPattern },
          },
          additionalProperties: false,
        },
      },
    },
    async (request) => imageEdits.get(request.params.id, request.params.occurrenceId),
  );
  app.put<{
    Params: { id: string; occurrenceId: string };
    Body: { expectedRevision: number; state: unknown };
  }>(
    "/api/documents/:id/images/:occurrenceId/edits",
    {
      schema: {
        params: {
          type: "object",
          required: ["id", "occurrenceId"],
          properties: {
            id: { type: "string", pattern: idPattern },
            occurrenceId: { type: "string", pattern: idPattern },
          },
          additionalProperties: false,
        },
        body: {
          type: "object",
          required: ["expectedRevision", "state"],
          properties: {
            expectedRevision: { type: "integer", minimum: 0 },
            state: { type: "object" },
          },
          additionalProperties: false,
        },
      },
    },
    async (request) => imageEdits.save(
      request.params.id,
      request.params.occurrenceId,
      request.body.expectedRevision,
      request.body.state,
    ),
  );
  app.delete<{
    Params: { id: string; occurrenceId: string };
    Querystring: { expectedRevision: number };
  }>(
    "/api/documents/:id/images/:occurrenceId/edits",
    {
      schema: {
        params: {
          type: "object",
          required: ["id", "occurrenceId"],
          properties: {
            id: { type: "string", pattern: idPattern },
            occurrenceId: { type: "string", pattern: idPattern },
          },
          additionalProperties: false,
        },
        querystring: {
          type: "object",
          required: ["expectedRevision"],
          properties: { expectedRevision: { type: "integer", minimum: 0 } },
          additionalProperties: false,
        },
      },
    },
    async (request) => imageEdits.reset(
      request.params.id,
      request.params.occurrenceId,
      request.query.expectedRevision,
    ),
  );
  app.put<{
    Params: { id: string };
    Body: { expectedRevision: number; markdown: string };
  }>(
    "/api/documents/:id",
    {
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: { id: { type: "string", pattern: idPattern } },
          additionalProperties: false,
        },
        body: {
          type: "object",
          required: ["expectedRevision", "markdown"],
          properties: {
            expectedRevision: { type: "integer", minimum: 1 },
            markdown: { type: "string", maxLength: 5_000_000 },
          },
          additionalProperties: false,
        },
      },
    },
    async (request) =>
      service.save(
        request.params.id,
        request.body.expectedRevision,
        request.body.markdown,
      ),
  );
  app.post<{ Params: { id: string } }>(
    "/api/documents/:id/assets",
    {
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: { id: { type: "string", pattern: idPattern } },
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      service.get(request.params.id)
      if (!request.isMultipart()) {
        throw new ApiError(415, "multipart_required", "Upload an image using multipart/form-data.")
      }

      let file
      try {
        file = await request.file({
          limits: { files: 1, fields: 0, parts: 1, fileSize: maxUploadBytes },
        })
        if (!file) throw new ApiError(400, "missing_image", "No image file was provided.")
        const content = await file.toBuffer()
        if (file.fieldname !== "image") {
          throw new ApiError(400, "invalid_upload_field", 'The multipart file field must be named "image".')
        }
        const uploaded = await assets.createUploadedImage(request.params.id, file.filename, content)
        return reply.code(201).send(uploaded)
      } catch (error) {
        if (error instanceof app.multipartErrors.RequestFileTooLargeError) {
          throw new ApiError(413, "image_too_large", `Image exceeds the ${maxUploadBytes} byte upload limit.`)
        }
        if (
          error instanceof app.multipartErrors.FilesLimitError ||
          error instanceof app.multipartErrors.FieldsLimitError ||
          error instanceof app.multipartErrors.PartsLimitError
        ) {
          throw new ApiError(413, "upload_parts_exceeded", "Upload one image file without additional form fields.")
        }
        if (error instanceof ApiError) throw error
        throw error
      }
    },
  )
  app.delete<{ Params: { id: string; occurrenceId: string } }>(
    "/api/documents/:id/occurrences/:occurrenceId",
    {
      schema: {
        params: {
          type: "object",
          required: ["id", "occurrenceId"],
          properties: {
            id: { type: "string", pattern: idPattern },
            occurrenceId: { type: "string", pattern: idPattern },
          },
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      assets.discardUnreferencedOccurrence(request.params.id, request.params.occurrenceId)
      return reply.code(204).send()
    },
  )
  app.get<{ Params: { id: string } }>(
    "/api/assets/:id",
    {
      schema: {
        params: {
          type: "object",
          required: ["id"],
          properties: { id: { type: "string", pattern: idPattern } },
          additionalProperties: false,
        },
      },
    },
    async (request, reply) => {
      const { path, mimeType } = await assets.getAssetPath(request.params.id);
      return reply
        .type(mimeType)
        .header("cache-control", "public, max-age=31536000, immutable")
        .send(createReadStream(path));
    },
  );
}

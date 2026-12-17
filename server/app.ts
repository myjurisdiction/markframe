import { registerVersionRoutes } from "./routes/versions";
import { VersionService } from "./services/VersionService";
import { ExportJobService } from "./exports/ExportJobService";
import { ExportQueue } from "./exports/ExportQueue";
import { exportConfig, type ExportConfig } from "./exports/config";
import type { Renderer } from "./exports/ExportWorker";
import { registerExportRoutes } from "./routes/exports";
import { PdfExportService } from "./pdf/PdfExportService";
import Fastify from "fastify";
import multipart from "@fastify/multipart";
import { registerApiRoutes } from "./routes/api";
import { ApiError, DocumentService } from "./services/DocumentService";
import { AssetService } from "./services/AssetService";
import { ImageEditService } from "./services/ImageEditService";
import type Database from "better-sqlite3";

export async function createApp(
  database: Database.Database,
  storageDirectory: string,
  logger = true,
  maxUploadBytes = 15 * 1024 * 1024,
  options: { config?: ExportConfig; renderer?: Renderer } = {},
) {
  const app = Fastify({ logger });
  app.register(multipart, {
    limits: { files: 1, fields: 0, parts: 1, fileSize: maxUploadBytes },
  });
  app.setErrorHandler((error, _request, reply) => {
    // Fastify rejects malformed JSON and oversized bodies before route validation.
    const apiError = error instanceof ApiError ? error
      : error instanceof Error && "statusCode" in error && error.statusCode === 413
        ? new ApiError(413, "request_too_large", "Request exceeds the size limit.")
        : error instanceof Error && "statusCode" in error && error.statusCode === 400
          ? new ApiError(400, "invalid_request", "Request validation failed.")
          : null;
    const validationError =
      typeof error === "object" &&
      error !== null &&
      "validation" in error &&
      Boolean(error.validation);
    const statusCode = apiError?.statusCode ?? (validationError ? 400 : 500);
    const code =
      apiError?.code ??
      (validationError ? "invalid_request" : "internal_error");
    if (statusCode >= 500) app.log.error(error);
    return reply
      .status(statusCode)
      .send({
        error: {
          code,
          message:
            apiError?.message ??
            (validationError
              ? "Request validation failed."
              : "An internal error occurred."),
        },
      });
  });
  const assets = new AssetService(database, storageDirectory);
  await registerApiRoutes(
    app,
    new DocumentService(database),
    assets,
    new ImageEditService(database),
    maxUploadBytes,
  );
  const jobs = new ExportJobService(
    database,
    storageDirectory,
    options.config ?? exportConfig(),
  );
  const queue = new ExportQueue(
    jobs,
    options.renderer ?? new PdfExportService(assets),
  );
  app.addHook("onClose", async () => queue.close());
  registerExportRoutes(app, jobs, queue);
  registerVersionRoutes(app, new VersionService(database, storageDirectory));
  return app;
}

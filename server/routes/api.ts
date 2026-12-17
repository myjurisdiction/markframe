import { realpathSync, readFileSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { FastifyInstance } from "fastify";
import { ApiError, DocumentService } from "../services/DocumentService";

const idPattern =
  "^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$";

export async function registerApiRoutes(
  app: FastifyInstance,
  service: DocumentService,
  storageDirectory: string,
) {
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
      const asset = service.getAsset(request.params.id);
      let path: string;
      try {
        const root = realpathSync(resolve(storageDirectory, "assets"));
        path = realpathSync(resolve(root, asset.storage_name));
        const rel = relative(root, path);
        if (isAbsolute(rel) || rel === ".." || rel.startsWith(`..${sep}`))
          throw new ApiError(
            404,
            "asset_not_found",
            "Image asset was not found.",
          );
      } catch (error) {
        if (error instanceof ApiError) throw error;
        throw new ApiError(
          404,
          "asset_not_found",
          "Image asset was not found.",
        );
      }
      return reply
        .type(asset.mime_type)
        .header("cache-control", "public, max-age=31536000, immutable")
        .send(readFileSync(path));
    },
  );
}

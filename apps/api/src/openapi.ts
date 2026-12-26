import { z } from "zod";
import {
  tripCreateSchema,
  tripUpdateSchema,
  expenseSchema,
  chatSchema,
  invitationSchema,
  ingestionSchema,
} from "@tripai/validation";
const bodySchemas: Record<string, z.ZodType> = {
  "post /trips": tripCreateSchema,
  "patch /trips/{id}": tripUpdateSchema,
  "post /trips/{id}/expenses": expenseSchema,
  "patch /trips/{id}/expenses/{expenseId}": expenseSchema,
  "post /trips/{id}/chat": chatSchema,
  "post /trips/{id}/invitations": invitationSchema,
  "post /admin/knowledge": ingestionSchema,
};
const routes: Record<string, string[]> = {
  "/health": ["get"],
  "/ready": ["get"],
  "/recommendations": ["get"],
  "/invitations/{token}/accept": ["post"],
  "/trips/{id}/collaborators/{member}": ["delete"],
  "/admin/users/{id}/action": ["post"],
  "/admin/destinations/{id}": ["patch"],
  "/admin/feature_flags/{id}": ["patch"],
  "/admin/content_reports/{id}": ["patch"],
  "/admin/knowledge_documents/{id}": ["delete"],
  "/reports": ["post"],
  "/config": ["get"],
  "/destinations": ["get"],
  "/auth/me": ["get"],
  "/auth/profile": ["patch"],
  "/auth/account": ["delete"],
  "/auth/avatar": ["post"],
  "/trips": ["get", "post"],
  "/trips/{id}": ["get", "patch", "delete"],
  "/trips/{id}/generate": ["post"],
  "/trips/{id}/versions": ["get"],
  "/trips/{id}/warnings": ["get"],
  "/trips/{id}/optimize": ["post"],
  "/trips/{id}/context": ["get"],
  "/trips/{id}/expenses": ["get", "post"],
  "/trips/{id}/expenses/{expenseId}": ["patch", "delete"],
  "/trips/{id}/comments": ["get", "post"],
  "/trips/{id}/collaborators": ["get"],
  "/trips/{id}/invitations": ["post"],
  "/trips/{id}/votes": ["post"],
  "/trips/{id}/documents": ["get", "post"],
  "/trips/{id}/documents/{documentId}": ["get", "delete"],
  "/trips/{id}/export/{format}": ["get"],
  "/trips/{id}/share": ["post", "delete"],
  "/trips/{id}/chat": ["get", "post"],
  "/jobs/{id}": ["get", "delete"],
  "/preferences": ["get", "put"],
  "/saved": ["get"],
  "/saved/{slug}": ["put"],
  "/notifications": ["get"],
  "/notifications/read": ["patch"],
  "/admin/overview": ["get"],
  "/admin/{resource}": ["get"],
  "/admin/knowledge": ["post"],
  "/public/{token}": ["get"],
  "/places": ["get"],
  "/nearby": ["get"],
  "/routes": ["post"],
  "/exchange": ["get"],
};
export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "TripAI API",
    version: "1.0.0",
    description:
      "Bearer Supabase authentication in production; isolated signed-cookie sessions in explicit demo mode. Full request contracts are in packages/validation. Money is always in integer minor units. PATCH trips requires revision; conflicts return 409.",
  },
  servers: [{ url: "/api/v1" }],
  security: [{ bearerAuth: [] }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths: Object.fromEntries(
    Object.entries(routes).map(([path, methods]) => [
      path,
      Object.fromEntries(
        methods.map((method) => [
          method,
          {
            summary: `${method.toUpperCase()} ${path}`,
            ...([
              "/health",
              "/ready",
              "/config",
              "/destinations",
              "/public/{token}",
            ].includes(path)
              ? { security: [] }
              : {}),
            ...(bodySchemas[`${method} ${path}`]
              ? {
                  requestBody: {
                    required: true,
                    content: {
                      "application/json": {
                        schema: z.toJSONSchema(
                          bodySchemas[`${method} ${path}`],
                        ),
                      },
                    },
                  },
                }
              : {}),
            parameters: [
              ...[...path.matchAll(/\{(\w+)\}/g)].map((m) => ({
                name: m[1],
                in: "path",
                required: true,
                schema: { type: "string" },
              })),
              ...(path.endsWith("/generate")
                ? [
                    {
                      name: "Idempotency-Key",
                      in: "header",
                      required: true,
                      schema: { type: "string", minLength: 8, maxLength: 120 },
                    },
                  ]
                : []),
            ],
            responses: {
              200: { description: "Successful response with data envelope" },
              201: { description: "Created resource" },
              202: { description: "Generation queued" },
              401: { description: "Authentication required" },
              403: { description: "Insufficient permission" },
              409: { description: "Revision conflict" },
              422: { description: "Validation failed" },
              503: { description: "Optional service unavailable" },
            },
          },
        ]),
      ),
    ]),
  ),
};

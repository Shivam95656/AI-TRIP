import { config } from "../config.ts";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import pino from "pino";
export const logger = pino({
  level: process.env.NODE_ENV === "test" ? "silent" : "info",
  redact: [
    "password",
    "token",
    "authorization",
    "cookie",
    "email",
    "body",
    "apiKey",
  ],
});
export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export const asyncRoute =
  (fn: RequestHandler): RequestHandler =>
  (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  if (res.headersSent) {
    res.end();
    return;
  }
  if (error?.type === "entity.parse.failed")
    error = new AppError(
      400,
      "INVALID_JSON",
      "Request body must be valid JSON.",
    );
  if (error?.type === "entity.too.large" || error?.code === "LIMIT_FILE_SIZE")
    error = new AppError(
      413,
      "FILE_TOO_LARGE",
      "The upload or request exceeds the allowed size.",
    );
  if (error?.name === "MulterError")
    error = new AppError(
      422,
      "INVALID_UPLOAD",
      "Upload a single supported file.",
    );
  const status =
    error instanceof ZodError
      ? 422
      : error instanceof AppError
        ? error.status
        : 500;
  if (status === 500)
    logger.error(
      {
        requestId: res.locals.requestId,
        errorType: error?.name,
        code: error?.code,
      },
      "Request failed",
    );
  if (status >= 500 && config.ERROR_WEBHOOK_URL?.startsWith("https://")) {
    void fetch(config.ERROR_WEBHOOK_URL, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(3000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "tripai-api",
        requestId: res.locals.requestId,
        errorType: error?.name,
        status,
        time: new Date().toISOString(),
      }),
    }).catch(() => logger.warn("Error monitoring delivery failed"));
  }
  res.status(status).json({
    error: {
      code:
        error instanceof ZodError
          ? "VALIDATION_ERROR"
          : error instanceof AppError
            ? error.code
            : "INTERNAL_ERROR",
      message:
        error instanceof ZodError
          ? error.issues
              .map((i) => `${i.path.join(".")}: ${i.message}`)
              .join("; ")
          : error instanceof AppError
            ? error.message
            : "Something went wrong. Please try again.",
      requestId: res.locals.requestId,
    },
  });
};

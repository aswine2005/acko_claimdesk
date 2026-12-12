export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function notFoundHandler(req, res, next) {
  next(new ApiError(404, "NOT_FOUND", "The requested resource was not found."));
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  if (err instanceof ApiError) {
    return res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
      request_id: req.id,
    });
  }

  if (err?.name === "AgentError" && Number.isInteger(err.status)) {
    return res.status(err.status).json({
      error: {
        code: err.code || "AGENT_ERROR",
        message: err.message || "The review copilot could not complete this request.",
      },
      request_id: req.id,
    });
  }

  if (err?.name === "MulterError") {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "One of the files is larger than the allowed size."
        : "The upload could not be processed.";
    return res.status(400).json({
      error: { code: "UPLOAD_ERROR", message },
      request_id: req.id,
    });
  }

  if (err?.type === "entity.too.large") {
    return res.status(413).json({
      error: { code: "PAYLOAD_TOO_LARGE", message: "The request body is too large." },
      request_id: req.id,
    });
  }

  console.error(`[${req.id || "-"}] Unhandled error:`, err);
  return res.status(500).json({
    error: {
      code: "INTERNAL_ERROR",
      message: "Something went wrong on our side. Please try again.",
    },
    request_id: req.id,
  });
}

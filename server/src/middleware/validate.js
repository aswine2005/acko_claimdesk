import { ApiError } from "../utils/errors.js";

export function validate(schema, source = "body") {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        path: issue.path.join(".") || source,
        message: issue.message,
      }));
      return next(
        new ApiError(
          400,
          "VALIDATION_ERROR",
          "Please check the highlighted fields.",
          details
        )
      );
    }
    req.validated = req.validated || {};
    req.validated[source] = result.data;
    if (source === "body") req.body = result.data;
    next();
  };
}

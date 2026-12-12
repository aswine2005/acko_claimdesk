import crypto from "node:crypto";

export function requestId(req, res, next) {
  req.id = req.get("x-request-id") || crypto.randomUUID();
  res.setHeader("X-Request-Id", req.id);
  next();
}

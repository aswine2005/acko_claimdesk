import rateLimit from "express-rate-limit";
import { env } from "../config/env.js";
import { ApiError } from "../utils/errors.js";

function limiter({ windowMs, limit, message }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skip: () => env.isTest,
    handler: (req, res, next) =>
      next(new ApiError(429, "RATE_LIMITED", message)),
  });
}

export const loginLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: "Too many sign-in attempts. Please wait a few minutes and try again.",
});

export const claimCreateLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  message: "You've filed several claims in a short time. Please contact the claims team.",
});

export const uploadLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: 60,
  message: "Too many uploads in a short time. Please try again later.",
});

export const agentReviewLimiter = limiter({
  windowMs: 10 * 60 * 1000,
  limit: 12,
  message: "The review copilot has run several times. Wait a few minutes before asking again.",
});

export const signupLimiter = limiter({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  message: "Too many accounts created from this connection. Please try again later.",
});

export const publicClaimLimiter = limiter({
  windowMs: 60 * 1000,
  limit: 60,
  message: "Too many claims submitted at once. Please slow down.",
});

export const globalLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  limit: 1200,
  message: "Too many requests. Please slow down.",
});

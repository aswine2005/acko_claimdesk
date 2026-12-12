import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";
import { env } from "../config/env.js";
import { ApiError } from "../utils/errors.js";

const ALLOWED = new Map([
  ["application/pdf", ".pdf"],
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
]);

export const MAX_FILES = 10;

const tmpDir = path.join(env.uploadDir, "tmp");
fs.mkdirSync(tmpDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, tmpDir),
  filename: (req, file, cb) => {
    const ext = ALLOWED.get(file.mimetype) || "";
    cb(null, `${crypto.randomUUID()}${ext}`);
  },
});

export const uploadDocuments = multer({
  storage,
  limits: {
    fileSize: env.maxUploadMb * 1024 * 1024,
    files: MAX_FILES,
  },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED.has(file.mimetype)) {
      return cb(
        new ApiError(
          400,
          "UNSUPPORTED_FILE_TYPE",
          "Only PDF, JPG or PNG documents are accepted."
        )
      );
    }
    cb(null, true);
  },
}).array("files", MAX_FILES);

function readMagic(filePath) {
  const fd = fs.openSync(filePath, "r");
  try {
    const buf = Buffer.alloc(8);
    fs.readSync(fd, buf, 0, 8, 0);
    return buf;
  } finally {
    fs.closeSync(fd);
  }
}

export function assertSafeFile(file) {
  const buf = readMagic(file.path);
  const isPdf = buf.subarray(0, 5).toString("ascii") === "%PDF-";
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  );
  if (!isPdf && !isJpeg && !isPng) {
    throw new ApiError(
      400,
      "INVALID_FILE_CONTENT",
      "One of the files is not a valid PDF, JPG or PNG."
    );
  }
}

export function removeQuietly(filePath) {
  try {
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch {
    // best effort cleanup
  }
}

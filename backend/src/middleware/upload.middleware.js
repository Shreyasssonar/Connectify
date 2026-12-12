import path from "node:path";
import multer from "multer";

export const MAX_FILE_SIZE = 25 * 1024 * 1024; // 25MB (video/image)
export const MAX_AUDIO_FILE_SIZE = 10 * 1024 * 1024; // 10MB (voice notes)
export const MAX_DOCUMENT_FILE_SIZE = 3 * 1024 * 1024; // 3MB (documents)

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
]);

const ALLOWED_VIDEO_MIMES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/ogg",
]);

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/x-wav",
  "audio/aac",
  "audio/x-m4a",
]);

const DOCUMENT_MIME_BY_EXT = {
  ".pdf": new Set(["application/pdf"]),
  ".doc": new Set(["application/msword"]),
  ".docx": new Set([
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ]),
  ".xls": new Set(["application/vnd.ms-excel"]),
  ".xlsx": new Set([
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ]),
  ".ppt": new Set(["application/vnd.ms-powerpoint"]),
  ".pptx": new Set([
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ]),
  ".txt": new Set(["text/plain"]),
  ".csv": new Set(["text/csv", "application/csv", "application/vnd.ms-excel"]),
};

const ALLOWED_DOCUMENT_MIMES = new Set(
  Object.values(DOCUMENT_MIME_BY_EXT).flatMap((set) => Array.from(set)),
);

export function normalizeMimeType(mimetype = "") {
  return String(mimetype).split(";")[0].trim().toLowerCase();
}

export function sanitizeFileName(originalName = "file") {
  const base = path.basename(String(originalName || "file"));
  const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, "_").replace(/^\.+/, "");
  return cleaned.slice(0, 180) || "file";
}

export function getMediaCategory(mimetype = "", originalName = "") {
  const base = normalizeMimeType(mimetype);
  if (ALLOWED_IMAGE_MIMES.has(base)) return "IMAGE";
  if (ALLOWED_VIDEO_MIMES.has(base)) return "VIDEO";
  if (ALLOWED_AUDIO_MIMES.has(base)) return "AUDIO";

  if (ALLOWED_DOCUMENT_MIMES.has(base)) {
    if (!originalName) return "FILE";
    const ext = path.extname(String(originalName)).toLowerCase();
    const expectedMimes = DOCUMENT_MIME_BY_EXT[ext];
    if (expectedMimes && expectedMimes.has(base)) {
      return "FILE";
    }
    return null;
  }

  return null;
}

export function validateUploadFile(file) {
  if (!file) {
    return { valid: false, error: "No file provided" };
  }

  const mimeType = normalizeMimeType(file.mimetype);
  const safeFileName = sanitizeFileName(file.originalname);
  const category = getMediaCategory(mimeType, safeFileName);

  if (!category) {
    return {
      valid: false,
      error:
        "Unsupported file type or mismatched extension. Allowed: images, videos, audio, and documents (PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, CSV).",
    };
  }

  const size = typeof file.size === "number" ? file.size : file.buffer?.length || 0;

  if (category === "FILE" && size > MAX_DOCUMENT_FILE_SIZE) {
    return {
      valid: false,
      error: "Document file exceeds the 3 MB limit.",
    };
  }

  if (category === "AUDIO" && size > MAX_AUDIO_FILE_SIZE) {
    return {
      valid: false,
      error: "Audio file exceeds the 10 MB limit.",
    };
  }

  if (size > MAX_FILE_SIZE) {
    return {
      valid: false,
      error: "File exceeds the 25 MB limit.",
    };
  }

  return { valid: true, category, mimeType, safeFileName, fileSize: size };
}

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    const category = getMediaCategory(file.mimetype, file.originalname);
    if (!category) {
      cb(
        new Error(
          "Unsupported file type or mismatched extension. Allowed: images, videos, audio, and documents up to 3 MB.",
        ),
      );
      return;
    }

    cb(null, true);
  },
});

export function handleSingleMediaUpload(req, res, next) {
  upload.single("media")(req, res, (err) => {
    if (!err) return next();
    const status = err.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    return res.status(status).json({ message: err.message || "Invalid media upload" });
  });
}

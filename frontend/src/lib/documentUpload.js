export const MAX_DOCUMENT_SIZE = 3 * 1024 * 1024; // 3 MB

export const DOCUMENT_ACCEPT = ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv";

const ALLOWED_DOCUMENT_MIMES_BY_EXT = {
  pdf: ["application/pdf"],
  doc: ["application/msword"],
  docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  xls: ["application/vnd.ms-excel"],
  xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ppt: ["application/vnd.ms-powerpoint"],
  pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  txt: ["text/plain"],
  csv: ["text/csv", "application/csv", "application/vnd.ms-excel"],
};

export function getFileExtension(fileName = "") {
  const parts = String(fileName).split(".");
  if (parts.length < 2) return "";
  return parts.pop().trim().toLowerCase();
}

export function formatFileSize(bytes = 0) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateDocumentFile(file) {
  if (!file) {
    return { valid: false, error: "No document selected." };
  }

  const ext = getFileExtension(file.name);
  const allowedMimes = ALLOWED_DOCUMENT_MIMES_BY_EXT[ext];
  if (!allowedMimes) {
    return {
      valid: false,
      error: "Unsupported document format. Allowed: PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, CSV.",
    };
  }

  if (file.type) {
    const normalizedType = file.type.split(";")[0].trim().toLowerCase();
    if (!allowedMimes.includes(normalizedType)) {
      return {
        valid: false,
        error: "File content type does not match its extension.",
      };
    }
  }

  if (file.size > MAX_DOCUMENT_SIZE) {
    return {
      valid: false,
      error: "Document exceeds the 3 MB maximum size limit.",
    };
  }

  return { valid: true, ext };
}

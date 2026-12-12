import { DOC_TYPES, REQUIRED_DOCUMENTS } from "@claimdesk/shared";

const DOC_ALIASES = {
  RC: "RC",
  REGISTRATION_CERTIFICATE: "RC",
  REGISTRATION: "RC",
  DL: "DRIVING_LICENCE",
  DRIVING_LICENSE: "DRIVING_LICENCE",
  DRIVERS_LICENCE: "DRIVING_LICENCE",
  DRIVERS_LICENSE: "DRIVING_LICENCE",
  LICENCE: "DRIVING_LICENCE",
  LICENSE: "DRIVING_LICENCE",
  ESTIMATE: "REPAIR_ESTIMATE",
  REPAIR_ESTIMATE: "REPAIR_ESTIMATE",
  QUOTE: "REPAIR_ESTIMATE",
  PHOTO: "PHOTOS",
  PHOTOS: "PHOTOS",
  IMAGES: "PHOTOS",
  FIR: "FIR",
  POLICE_FIR: "FIR",
  BOTH_KEYS: "BOTH_KEYS",
  KEYS: "BOTH_KEYS",
  OTHER: "OTHER",
};

/** Accepts strings or objects like {doc_type: "RC"} and normalises to DOC_TYPES. */
export function normalizeDocumentList(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  for (const item of value) {
    const raw =
      typeof item === "string"
        ? item
        : item?.doc_type || item?.type || item?.document_type || item?.name;
    if (!raw) continue;
    const key = String(raw).trim().toUpperCase().replace(/[\s-]+/g, "_");
    const normalized = DOC_ALIASES[key] || (DOC_TYPES.includes(key) ? key : null);
    if (normalized) seen.add(normalized);
  }
  return [...seen];
}

export function requiredDocuments(claimType) {
  return [...(REQUIRED_DOCUMENTS[claimType] || [])];
}

export function missingDocuments(claimType, providedDocuments) {
  const provided = new Set(normalizeDocumentList(providedDocuments));
  return requiredDocuments(claimType).filter((doc) => !provided.has(doc));
}

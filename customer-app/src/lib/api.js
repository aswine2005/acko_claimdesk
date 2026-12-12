const BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000").replace(
  /\/$/,
  ""
);

export const API_BASE = BASE;

export class ApiClientError extends Error {
  constructor(message, { code, status, details } = {}) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function api(path, { method = "GET", body, token, formData, signal } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload;
  if (formData) {
    payload = formData;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method,
      headers,
      body: payload,
      signal,
    });
  } catch (err) {
    if (err.name === "AbortError") throw err;
    throw new ApiClientError(
      "We couldn't reach the ClaimDesk service. Check your connection and try again."
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json") ? await response.json() : null;

  if (!response.ok) {
    const error = data?.error || {};
    if (response.status === 401) {
      window.dispatchEvent(new CustomEvent("claimdesk:unauthorized"));
    }
    throw new ApiClientError(error.message || "Something went wrong. Please try again.", {
      code: error.code,
      status: response.status,
      details: error.details,
    });
  }

  return data;
}

export function fieldError(details, field) {
  if (!Array.isArray(details)) return null;
  return details.find((d) => d.path === field)?.message || null;
}

export async function downloadFile(path, token, filename) {
  const response = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!response.ok) {
    let message = "The document could not be downloaded.";
    try {
      const data = await response.json();
      message = data?.error?.message || message;
    } catch {
      // ignore
    }
    throw new ApiClientError(message, { status: response.status });
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename || "document";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

window.OptiPixAPI = (() => {
  "use strict";

  const DEFAULTS = Object.freeze({
    timeoutMs: 60000, // image processing can be slow on free tiers
    healthTimeoutMs: 8000,
    retries: 1, // retry once on network failure or 502/503/504 (cold start)
    retryDelayMs: 2500
  });
  const RETRY_STATUS = new Set([502, 503, 504]);
  const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

  const getBaseUrl = () => {
    const cfg = window.OPTIPX_CONFIG || {};
    const localApi = LOCAL_HOSTS.has(window.location.hostname) ? "http://127.0.0.1:8000" : "";
    return String(cfg.API_BASE_URL || localApi).replace(/\/+$/, "");
  };

  const toNumber = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function formatBytes(bytes) {
    const num = Math.abs(toNumber(bytes));
    if (num === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB", "TB"];
    const i = Math.min(Math.max(Math.floor(Math.log(num) / Math.log(k)), 0), sizes.length - 1);
    return `${parseFloat((num / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
  }

  function extractFilename(disposition, fallback) {
    if (!disposition) return fallback;

    // RFC 5987: filename*=UTF-8''my%20file.webp (takes precedence)
    const encoded = disposition.match(/filename\*\s*=\s*[^']*'[^']*'([^;]+)/i);
    if (encoded && encoded[1]) {
      try {
        return decodeURIComponent(encoded[1].trim());
      } catch (_) {
        /* fall through to plain filename */
      }
    }

    const plain = disposition.match(/filename\s*=\s*"?([^";]+)"?/i);
    return plain && plain[1] ? plain[1].trim() : fallback;
  }

  // FastAPI returns `detail` as a string, an object, or a list of validation errors.
  function normalizeDetail(detail, fallback) {
    if (!detail) return fallback;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail)) {
      const msgs = detail.map((d) => (d && d.msg ? d.msg : String(d))).filter(Boolean);
      return msgs.length ? msgs.join("; ") : fallback;
    }
    if (typeof detail === "object" && detail.message) return String(detail.message);
    return fallback;
  }

  async function readError(response) {
    const fallback = `Server error (${response.status}${response.statusText ? " " + response.statusText : ""})`;
    try {
      const json = await response.json();
      return normalizeDetail(json && json.detail, fallback);
    } catch (_) {
      return fallback;
    }
  }

  // Fetch with a timeout that also honours a caller-supplied AbortSignal.
  async function fetchWithTimeout(url, init, timeoutMs, externalSignal) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onAbort = () => controller.abort();

    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener("abort", onAbort, { once: true });
    }

    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (err) {
      if (err && err.name === "AbortError") {
        const e = new Error(
          timedOut ? "The request timed out. Please try again." : "Request cancelled."
        );
        e.name = timedOut ? "TimeoutError" : "AbortError";
        throw e;
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener("abort", onAbort);
    }
  }

  /**
   * POST multipart form data to the image engine.
   * @param {string} endpoint e.g. "/compress"
   * @param {FormData} formData
   * @param {{signal?: AbortSignal, timeoutMs?: number, retries?: number}} [options]
   */
  async function postForm(endpoint, formData, options = {}) {
    const { signal, timeoutMs = DEFAULTS.timeoutMs, retries = DEFAULTS.retries } = options;
    const path = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
    const url = `${getBaseUrl()}${path}`;

    let response;
    for (let attempt = 0; ; attempt++) {
      try {
        response = await fetchWithTimeout(url, { method: "POST", body: formData }, timeoutMs, signal);
      } catch (err) {
        if (err.name === "AbortError" || err.name === "TimeoutError") throw err;
        if (attempt < retries) {
          await sleep(DEFAULTS.retryDelayMs);
          continue;
        }
        throw new Error(
          "Unable to reach the image engine. If hosted on a free tier, the backend may be waking up. Please retry in a few seconds."
        );
      }

      if (RETRY_STATUS.has(response.status) && attempt < retries) {
        await sleep(DEFAULTS.retryDelayMs);
        continue;
      }
      break;
    }

    if (!response.ok) throw new Error(await readError(response));

    const blob = await response.blob();
    const h = response.headers;
    const originalSize = toNumber(h.get("X-Original-Size"));
    const processedSize = toNumber(h.get("X-Processed-Size"), blob.size);

    // Prefer the server value; derive it if the header is missing or not exposed via CORS.
    let savedPercent = toNumber(h.get("X-Saved-Percent"), NaN);
    if (!Number.isFinite(savedPercent)) {
      savedPercent = originalSize > 0 ? ((originalSize - processedSize) / originalSize) * 100 : 0;
    }

    return {
      blob,
      objectUrl: URL.createObjectURL(blob),
      originalSize,
      processedSize,
      savedPercent: Math.round(savedPercent * 100) / 100,
      width: toNumber(h.get("X-Width")),
      height: toNumber(h.get("X-Height")),
      outputFormat: h.get("X-Output-Format") || "",
      filename: extractFilename(h.get("Content-Disposition"), "optimized-image")
    };
  }

  // Call when a result is no longer displayed to avoid leaking blob memory.
  function revokeObjectUrl(objectUrl) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  }

  async function checkHealth({ timeoutMs = DEFAULTS.healthTimeoutMs, signal } = {}) {
    try {
      const res = await fetchWithTimeout(
        `${getBaseUrl()}/health`,
        { cache: "no-store" },
        timeoutMs,
        signal
      );
      return res.ok;
    } catch (_) {
      return false;
    }
  }

  return Object.freeze({
    getBaseUrl,
    formatBytes,
    postForm,
    revokeObjectUrl,
    checkHealth
  });
})();

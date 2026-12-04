window.OptiPixAPI = (() => {
  const getBaseUrl = () => {
    const cfg = window.OPTIPX_CONFIG || {};
    const localApi = ["localhost", "127.0.0.1"].includes(window.location.hostname)
      ? "http://127.0.0.1:8000"
      : "";
    return (cfg.API_BASE_URL || localApi).replace(/\/+$/, "");
  };

  function formatBytes(bytes) {
    const num = Number(bytes) || 0;
    if (num === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(Math.abs(num)) / Math.log(k));
    return `${parseFloat((num / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
  }

  function extractFilename(disposition, fallback) {
    if (!disposition) return fallback;
    const match = disposition.match(/filename="?([^"]+)"?/i);
    return match && match[1] ? match[1] : fallback;
  }

  async function postForm(endpoint, formData) {
    const url = `${getBaseUrl()}${endpoint}`;
    let response;
    try {
      response = await fetch(url, {
        method: "POST",
        body: formData
      });
    } catch (err) {
      throw new Error(
        "Unable to reach the image engine. If hosted on a free tier, the backend may be waking up—please retry in a few seconds."
      );
    }

    if (!response.ok) {
      let detail = `Server error (${response.status})`;
      try {
        const json = await response.json();
        if (json && json.detail) detail = json.detail;
      } catch (_) {}
      throw new Error(detail);
    }

    const blob = await response.blob();
    const originalSize = Number(response.headers.get("X-Original-Size") || 0);
    const processedSize = Number(response.headers.get("X-Processed-Size") || blob.size);
    const savedPercent = Number(response.headers.get("X-Saved-Percent") || 0);
    const width = Number(response.headers.get("X-Width") || 0);
    const height = Number(response.headers.get("X-Height") || 0);
    const outputFormat = response.headers.get("X-Output-Format") || "";
    const filename = extractFilename(response.headers.get("Content-Disposition"), "optimized-image");

    return {
      blob,
      objectUrl: URL.createObjectURL(blob),
      originalSize,
      processedSize,
      savedPercent,
      width,
      height,
      outputFormat,
      filename
    };
  }

  async function checkHealth() {
    try {
      const res = await fetch(`${getBaseUrl()}/health`);
      return res.ok;
    } catch (_) {
      return false;
    }
  }

  return {
    getBaseUrl,
    formatBytes,
    postForm,
    checkHealth
  };
})();

window.OptiPixStudio = (() => {
  "use strict";

  const MAX_FILE_BYTES = 4 * 1024 * 1024;
  const MAX_BATCH = 15;
  const SUPPORTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
  const SUPPORTED_EXT = /\.(jpe?g|png|webp|avif)$/i;
  const CROP_CANVAS_MAX_W = 680;
  const MIN_CROP_PX = 4;

  const state = {
    mode: "compress", // compress | resize | convert | crop | social
    defaultFormat: "AUTO",
    files: [],
    results: [],
    downloadedResultIndices: new Set(),
    previewUrl: null,
    revision: 0,
    abortController: null,
    naturalWidth: 0,
    naturalHeight: 0,
    cropImage: null,
    cropBox: { x: 0, y: 0, w: 0, h: 0 },
    cropBoxBeforeDrag: null,
    isDraggingCrop: false,
    dragStart: { x: 0, y: 0 }
  };

  /* ---------- Small helpers ---------- */
  const $ = (id) => document.getElementById(id);
  const toast = (message, type = "info") => window.OptiPixUI?.showToast?.(message, type);
  const revoke = (url) => {
    if (url) URL.revokeObjectURL(url);
  };
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const formatSaved = (pct) => (pct >= 0 ? `-${pct}%` : `+${Math.abs(pct)}%`);
  const isSupported = (file) => SUPPORTED_TYPES.has(file.type) || SUPPORTED_EXT.test(file.name);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function triggerDownload(url, filename) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  /* ---------- Cleanup ---------- */
  function clearBrowserMedia() {
    state.revision += 1;
    state.abortController?.abort();
    state.abortController = null;

    new Set([state.previewUrl, ...state.results.map((r) => r.objectUrl)]).forEach(revoke);

    state.previewUrl = null;
    state.files = [];
    state.results = [];
    state.downloadedResultIndices.clear();
    state.naturalWidth = 0;
    state.naturalHeight = 0;
    state.cropImage = null;

    const fileInput = $("file-input");
    if (fileInput) fileInput.value = "";
    $("studio-workspace")?.classList.add("hidden");
    $("file-queue-list")?.replaceChildren();
    $("compare-before-img")?.removeAttribute("src");
    $("compare-after-img")?.removeAttribute("src");
    $("download-primary-btn")?.classList.add("hidden");
    $("download-all-btn")?.classList.add("hidden");
    $("progress-wrapper")?.classList.add("hidden");

    const canvas = $("crop-canvas");
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  function clearAfterDownload() {
    const revision = state.revision;
    window.setTimeout(() => {
      if (revision === state.revision) clearBrowserMedia();
    }, 1200);
  }

  function downloadResult(result) {
    const index = state.results.indexOf(result);
    if (index < 0) return;
    triggerDownload(result.objectUrl, result.filename);
    state.downloadedResultIndices.add(index);
    if (state.downloadedResultIndices.size === state.results.length) {
      clearAfterDownload();
      toast("Downloads started. Temporary images cleared from this page.", "success");
    }
  }

  /* ---------- ZIP (store-only, no dependencies) ---------- */
  function crc32(bytes) {
    if (!crc32.table) {
      crc32.table = new Uint32Array(256);
      for (let value = 0; value < 256; value += 1) {
        let entry = value;
        for (let bit = 0; bit < 8; bit += 1) {
          entry = (entry >>> 1) ^ (entry & 1 ? 0xedb88320 : 0);
        }
        crc32.table[value] = entry >>> 0;
      }
    }

    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc = (crc >>> 8) ^ crc32.table[(crc ^ byte) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  const safeZipName = (name) => String(name || "optimized-image").replace(/[\\/:*?"<>|]+/g, "_");

  async function createZipBlob(results) {
    const encoder = new TextEncoder();
    const bodyParts = [];
    const directoryParts = [];
    const names = new Map();
    let offset = 0;

    for (const result of results) {
      const bytes = new Uint8Array(await result.blob.arrayBuffer());
      const baseName = safeZipName(result.filename);
      const duplicateCount = (names.get(baseName) || 0) + 1;
      names.set(baseName, duplicateCount);
      const filename =
        duplicateCount === 1 ? baseName : baseName.replace(/(\.[^.]+)?$/, `_${duplicateCount}$1`);
      const name = encoder.encode(filename);
      const checksum = crc32(bytes);

      const localHeader = new Uint8Array(30 + name.length);
      const localView = new DataView(localHeader.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 0x0800, true); // UTF-8 names
      localView.setUint16(8, 0, true); // stored
      localView.setUint16(12, 0x21, true); // date: 1980-01-01
      localView.setUint32(14, checksum, true);
      localView.setUint32(18, bytes.length, true);
      localView.setUint32(22, bytes.length, true);
      localView.setUint16(26, name.length, true);
      localHeader.set(name, 30);
      bodyParts.push(localHeader, bytes);

      const directoryHeader = new Uint8Array(46 + name.length);
      const directoryView = new DataView(directoryHeader.buffer);
      directoryView.setUint32(0, 0x02014b50, true);
      directoryView.setUint16(4, 20, true);
      directoryView.setUint16(6, 20, true);
      directoryView.setUint16(8, 0x0800, true);
      directoryView.setUint16(12, 0, true);
      directoryView.setUint16(14, 0x21, true);
      directoryView.setUint32(16, checksum, true);
      directoryView.setUint32(20, bytes.length, true);
      directoryView.setUint32(24, bytes.length, true);
      directoryView.setUint16(28, name.length, true);
      directoryView.setUint32(42, offset, true);
      directoryHeader.set(name, 46);
      directoryParts.push(directoryHeader);
      offset += localHeader.length + bytes.length;
    }

    const directorySize = directoryParts.reduce((total, part) => total + part.length, 0);
    const endRecord = new Uint8Array(22);
    const endView = new DataView(endRecord.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(8, results.length, true);
    endView.setUint16(10, results.length, true);
    endView.setUint32(12, directorySize, true);
    endView.setUint32(16, offset, true);
    return new Blob([...bodyParts, ...directoryParts, endRecord], { type: "application/zip" });
  }

  /* ---------- Init ---------- */
  function init(options = {}) {
    state.mode = options.mode || "compress";
    state.defaultFormat = options.defaultFormat || "AUTO";

    const dropzone = $("dropzone");
    const fileInput = $("file-input");
    const qualitySlider = $("quality-slider");
    const qualityVal = $("quality-value");
    const formatSelect = $("format-select");
    const processBtn = $("process-btn");
    const downloadAllBtn = $("download-all-btn");
    const clearBtn = $("clear-btn");

    if (formatSelect && state.defaultFormat !== "AUTO") {
      formatSelect.value = state.defaultFormat;
    }

    if (qualitySlider && qualityVal) {
      qualitySlider.addEventListener("input", () => {
        qualityVal.textContent = `${qualitySlider.value}%`;
      });
    }

    // Aspect ratio lock for the resizer
    const widthInput = $("resize-width");
    const heightInput = $("resize-height");
    const lockRatio = $("maintain-aspect");
    const presetSelect = $("preset-select");

    if (widthInput && heightInput && lockRatio) {
      widthInput.addEventListener("input", () => {
        if (lockRatio.checked && state.naturalWidth > 0 && widthInput.value) {
          const ratio = state.naturalHeight / state.naturalWidth;
          heightInput.value = Math.max(1, Math.round(Number(widthInput.value) * ratio));
        }
      });
      heightInput.addEventListener("input", () => {
        if (lockRatio.checked && state.naturalHeight > 0 && heightInput.value) {
          const ratio = state.naturalWidth / state.naturalHeight;
          widthInput.value = Math.max(1, Math.round(Number(heightInput.value) * ratio));
        }
      });
    }

    if (presetSelect && widthInput && heightInput) {
      presetSelect.addEventListener("change", () => {
        const opt = presetSelect.selectedOptions[0];
        if (opt && opt.dataset.w && opt.dataset.h) {
          widthInput.value = opt.dataset.w;
          heightInput.value = opt.dataset.h;
          if (lockRatio) lockRatio.checked = false;
        }
      });
    }

    // Drag and drop
    if (dropzone && fileInput) {
      dropzone.addEventListener("click", (e) => {
        if (e.target.closest("button") || e.target.tagName === "INPUT") return;
        fileInput.click();
      });

      dropzone.addEventListener("keydown", (e) => {
        if ((e.key === "Enter" || e.key === " ") && e.target === dropzone) {
          e.preventDefault();
          fileInput.click();
        }
      });

      ["dragenter", "dragover"].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          dropzone.classList.add("dropzone-active");
        });
      });

      ["dragleave", "drop"].forEach((evt) => {
        dropzone.addEventListener(evt, (e) => {
          e.preventDefault();
          // Ignore dragleave fired when moving onto a child element (prevents flicker)
          if (evt === "dragleave" && dropzone.contains(e.relatedTarget)) return;
          dropzone.classList.remove("dropzone-active");
        });
      });

      dropzone.addEventListener("drop", (e) => {
        if (e.dataTransfer?.files?.length) {
          handleFiles(Array.from(e.dataTransfer.files));
        }
      });

      fileInput.addEventListener("change", () => {
        if (fileInput.files?.length) {
          handleFiles(Array.from(fileInput.files));
        }
      });
    }

    processBtn?.addEventListener("click", runProcessing);
    downloadAllBtn?.addEventListener("click", downloadAllAsZip);
    clearBtn?.addEventListener("click", clearBrowserMedia);

    if (state.mode === "crop") setupCropCanvas();
  }

  /* ---------- File intake ---------- */
  function handleFiles(incoming) {
    const valid = incoming.filter((f) => isSupported(f) && f.size <= MAX_FILE_BYTES);
    if (!valid.length) {
      toast("Choose JPG, PNG, WebP, or AVIF images up to 4 MB each.", "error");
      return;
    }

    const limit = state.mode === "crop" ? 1 : MAX_BATCH;
    if (valid.length < incoming.length) {
      toast("Some files were skipped. Use JPG, PNG, WebP, or AVIF images up to 4 MB.", "info");
    } else if (valid.length > limit) {
      toast(`Only the first ${limit} image${limit > 1 ? "s were" : " was"} added.`, "info");
    }

    clearBrowserMedia();
    state.files = valid.slice(0, limit);

    $("studio-workspace")?.classList.remove("hidden");

    const countEl = $("selected-count");
    if (countEl) {
      countEl.textContent = `${state.files.length} image${state.files.length > 1 ? "s" : ""} ready`;
    }
    $("download-all-btn")?.classList.add("hidden");

    // Primary preview
    const firstFile = state.files[0];
    const revision = state.revision;
    const origUrl = URL.createObjectURL(firstFile);
    state.previewUrl = origUrl;

    const imgObj = new Image();
    imgObj.onload = () => {
      if (revision !== state.revision) return;
      state.naturalWidth = imgObj.naturalWidth;
      state.naturalHeight = imgObj.naturalHeight;

      const dimEl = $("original-dimensions");
      if (dimEl) dimEl.textContent = `${state.naturalWidth} × ${state.naturalHeight} px`;

      const sizeEl = $("stat-original-size");
      if (sizeEl) sizeEl.textContent = window.OptiPixAPI.formatBytes(firstFile.size);

      const widthInput = $("resize-width");
      const heightInput = $("resize-height");
      if (widthInput && !widthInput.value) widthInput.value = state.naturalWidth;
      if (heightInput && !heightInput.value) heightInput.value = state.naturalHeight;

      const beforeImg = $("compare-before-img");
      const afterImg = $("compare-after-img");
      if (beforeImg) beforeImg.src = origUrl;
      if (afterImg && !state.results.length) afterImg.src = origUrl;

      if (state.mode === "crop") drawCropImage(imgObj);
    };
    imgObj.onerror = () => {
      if (revision !== state.revision) return;
      toast("This image could not be read. Try another file.", "error");
      clearBrowserMedia();
    };
    imgObj.src = origUrl;

    renderQueueList();
    // Auto-process for instant feedback; crop waits for the user to pick an area
    if (state.mode !== "crop") runProcessing();
  }

  /* ---------- Request building ---------- */
  function buildFormDataForFile(file) {
    const fd = new FormData();
    fd.append("file", file);

    const quality = $("quality-slider")?.value || "80";
    const lossless = $("lossless-toggle")?.checked ? "true" : "false";
    const format = $("format-select")?.value || state.defaultFormat || "AUTO";

    if (state.mode === "compress") {
      fd.append("quality", quality);
      fd.append("lossless", lossless);
      fd.append("output_format", format);
      return { endpoint: "/api/compress", formData: fd };
    }

    if (state.mode === "resize" || state.mode === "social") {
      const w = $("resize-width")?.value;
      const h = $("resize-height")?.value;
      const pct = $("resize-percent")?.value;
      const lock = $("maintain-aspect")?.checked ? "true" : "false";
      const preset = $("preset-select")?.value || "";
      const algo = $("resize-algo")?.value || "lanczos";

      if (preset) fd.append("preset", preset);
      if (pct) fd.append("percentage", pct);
      if (w) fd.append("width", w);
      if (h) fd.append("height", h);
      fd.append("maintain_aspect_ratio", lock);
      fd.append("algorithm", algo);
      fd.append("quality", quality);
      fd.append("output_format", format);
      return { endpoint: "/api/resize", formData: fd };
    }

    if (state.mode === "convert") {
      fd.append("target_format", format === "AUTO" ? "WEBP" : format);
      fd.append("quality", quality);
      fd.append("lossless", lossless);
      return { endpoint: "/api/convert", formData: fd };
    }

    if (state.mode === "crop") {
      fd.append("x", $("crop-x")?.value || "0");
      fd.append("y", $("crop-y")?.value || "0");
      fd.append("width", $("crop-w")?.value || String(state.naturalWidth));
      fd.append("height", $("crop-h")?.value || String(state.naturalHeight));
      fd.append("quality", quality);
      fd.append("output_format", format);
      return { endpoint: "/api/crop", formData: fd };
    }

    return { endpoint: "/api/compress", formData: fd };
  }

  /* ---------- Processing ---------- */
  async function runProcessing() {
    if (!state.files.length) return;

    // Cancel any run in flight so two runs never write into the same state
    state.abortController?.abort();
    const controller = new AbortController();
    state.abortController = controller;
    const revision = state.revision;
    const isStale = () => revision !== state.revision || controller.signal.aborted;

    const btn = $("process-btn");
    const progressWrap = $("progress-wrapper");
    const progressBar = $("progress-bar");
    const progressText = $("progress-text");

    if (btn) {
      btn.disabled = true;
      btn.setAttribute("aria-busy", "true");
      btn.classList.add("opacity-60");
    }
    progressWrap?.classList.remove("hidden");

    // Release previous outputs (prevents blob leaks on re-run)
    state.results.forEach((r) => revoke(r.objectUrl));
    state.results = [];
    state.downloadedResultIndices.clear();
    const afterImg = $("compare-after-img");
    if (afterImg && state.previewUrl) afterImg.src = state.previewUrl;

    let totalOrig = 0;
    let totalProc = 0;
    let failed = false;

    try {
      for (let i = 0; i < state.files.length; i++) {
        const file = state.files[i];
        if (progressText) {
          progressText.textContent = `Processing ${i + 1} of ${state.files.length}: ${file.name}`;
        }
        if (progressBar) {
          progressBar.style.width = `${Math.round(((i + 0.4) / state.files.length) * 100)}%`;
        }

        const { endpoint, formData } = buildFormDataForFile(file);
        const res = await window.OptiPixAPI.postForm(endpoint, formData, { signal: controller.signal });

        if (isStale()) {
          revoke(res.objectUrl);
          return;
        }

        state.results.push(res);
        totalOrig += file.size; // client value is always available (no CORS dependency)
        totalProc += res.processedSize;

        if (i === 0) updatePrimaryComparison(res);
        if (progressBar) {
          progressBar.style.width = `${Math.round(((i + 1) / state.files.length) * 100)}%`;
        }
      }

      updateSummaryStats(totalOrig, totalProc);
      renderQueueList();
      $("download-all-btn")?.classList.toggle("hidden", state.results.length < 2);
      toast("Optimization complete!", "success");
    } catch (err) {
      if (isStale() || err.name === "AbortError") return;
      failed = true;
      renderQueueList(); // show any partial results
      toast(err.message || "Processing failed.", "error");
    } finally {
      // Only the latest run may touch shared UI
      if (state.abortController === controller) {
        state.abortController = null;
        if (btn) {
          btn.disabled = false;
          btn.removeAttribute("aria-busy");
          btn.classList.remove("opacity-60");
        }
        if (progressText) progressText.textContent = failed ? "Failed" : "Complete";
      }
    }
  }

  function updatePrimaryComparison(res) {
    const afterImg = $("compare-after-img");
    if (afterImg) afterImg.src = res.objectUrl;

    const outDim = $("output-dimensions");
    if (outDim && res.width && res.height) {
      outDim.textContent = `${res.width} × ${res.height} px${res.outputFormat ? ` (${res.outputFormat})` : ""}`;
    }

    const dlBtn = $("download-primary-btn");
    if (dlBtn) {
      dlBtn.classList.remove("hidden");
      dlBtn.onclick = () => downloadResult(res);
    }
  }

  function updateSummaryStats(origBytes, procBytes) {
    const origEl = $("stat-original-size");
    const procEl = $("stat-processed-size");
    const savedEl = $("stat-saved-percent");

    if (origEl) origEl.textContent = window.OptiPixAPI.formatBytes(origBytes);
    if (procEl) procEl.textContent = window.OptiPixAPI.formatBytes(procBytes);

    if (savedEl) {
      const pct = origBytes > 0 ? Number((((origBytes - procBytes) / origBytes) * 100).toFixed(1)) : 0;
      savedEl.textContent = formatSaved(pct);
    }
  }

  /* ---------- Queue list (DOM APIs only, no innerHTML) ---------- */
  function renderQueueList() {
    const list = $("file-queue-list");
    if (!list) return;
    list.replaceChildren();

    state.files.forEach((file, idx) => {
      const res = state.results[idx];
      const row = el(
        "div",
        "flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700"
      );

      const left = el("div", "min-w-0 flex-1");
      const nameEl = el("p", "text-sm font-semibold truncate", file.name);
      nameEl.title = file.name;

      const meta = el("p", "text-xs text-slate-500 dark:text-slate-400");
      meta.append(`Original: ${window.OptiPixAPI.formatBytes(file.size)}`);
      if (res) {
        meta.append(" → ");
        meta.append(
          el(
            "span",
            "text-cyan-600 dark:text-cyan-400 font-semibold",
            window.OptiPixAPI.formatBytes(res.processedSize)
          )
        );
        meta.append(` (${formatSaved(res.savedPercent)})`);
      } else {
        meta.append(" • Pending");
      }

      left.append(nameEl, meta);
      row.appendChild(left);

      if (res) {
        const dl = el(
          "button",
          "px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white transition",
          "Download"
        );
        dl.type = "button";
        dl.addEventListener("click", () => downloadResult(res));
        row.appendChild(dl);
      }

      list.appendChild(row);
    });
  }

  async function downloadAllAsZip() {
    if (!state.results.length || state.results.length !== state.files.length) return;
    try {
      toast("Preparing a temporary ZIP in your browser...", "info");
      const zipUrl = URL.createObjectURL(await createZipBlob(state.results));
      triggerDownload(zipUrl, "optipix_optimized_images.zip");
      window.setTimeout(() => revoke(zipUrl), 1200);
      clearAfterDownload();
      toast("Download started. Temporary images cleared from this page.", "success");
    } catch (err) {
      toast(err.message || "Could not prepare the ZIP download.", "error");
    }
  }

  /* ---------- Interactive canvas cropper ---------- */
  function syncCropInputs() {
    const canvas = $("crop-canvas");
    const img = state.cropImage;
    if (!canvas || !img || !canvas.width || !canvas.height) return;

    const scaleX = img.naturalWidth / canvas.width;
    const scaleY = img.naturalHeight / canvas.height;
    const { x, y, w, h } = state.cropBox;
    const set = (id, value) => {
      const input = $(id);
      if (input) input.value = value;
    };
    set("crop-x", Math.round(x * scaleX));
    set("crop-y", Math.round(y * scaleY));
    set("crop-w", Math.max(1, Math.round(w * scaleX)));
    set("crop-h", Math.max(1, Math.round(h * scaleY)));
  }

  function setupCropCanvas() {
    const canvas = $("crop-canvas");
    if (!canvas) return;
    canvas.style.touchAction = "none"; // let pointer events drive the selection on touch screens

    // Map pointer position to canvas pixels (the canvas may be CSS-scaled)
    const toCanvasPoint = (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = rect.width ? canvas.width / rect.width : 1;
      const scaleY = rect.height ? canvas.height / rect.height : 1;
      return {
        x: clamp((e.clientX - rect.left) * scaleX, 0, canvas.width),
        y: clamp((e.clientY - rect.top) * scaleY, 0, canvas.height)
      };
    };

    canvas.addEventListener("pointerdown", (e) => {
      if (!state.cropImage) return;
      canvas.setPointerCapture(e.pointerId);
      state.isDraggingCrop = true;
      state.cropBoxBeforeDrag = { ...state.cropBox };
      state.dragStart = toCanvasPoint(e);
      state.cropBox = { x: state.dragStart.x, y: state.dragStart.y, w: 0, h: 0 };
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!state.isDraggingCrop) return;
      const cur = toCanvasPoint(e);
      state.cropBox = {
        x: Math.min(state.dragStart.x, cur.x),
        y: Math.min(state.dragStart.y, cur.y),
        w: Math.abs(cur.x - state.dragStart.x),
        h: Math.abs(cur.y - state.dragStart.y)
      };
      redrawCropOverlay();
      syncCropInputs();
    });

    const endDrag = () => {
      if (!state.isDraggingCrop) return;
      state.isDraggingCrop = false;
      // A plain click (tiny selection) restores the previous box instead of a 1px crop
      if (state.cropBox.w < MIN_CROP_PX || state.cropBox.h < MIN_CROP_PX) {
        state.cropBox = state.cropBoxBeforeDrag || state.cropBox;
        redrawCropOverlay();
        syncCropInputs();
      }
    };
    canvas.addEventListener("pointerup", endDrag);
    canvas.addEventListener("pointercancel", endDrag);
  }

  function drawCropImage(imgObj) {
    state.cropImage = imgObj;
    const canvas = $("crop-canvas");
    if (!canvas) return;

    const scale = Math.min(1, CROP_CANVAS_MAX_W / imgObj.naturalWidth);
    canvas.width = Math.round(imgObj.naturalWidth * scale);
    canvas.height = Math.round(imgObj.naturalHeight * scale);
    state.cropBox = {
      x: Math.round(canvas.width * 0.1),
      y: Math.round(canvas.height * 0.1),
      w: Math.round(canvas.width * 0.8),
      h: Math.round(canvas.height * 0.8)
    };
    redrawCropOverlay();
    syncCropInputs();
  }

  function redrawCropOverlay() {
    const canvas = $("crop-canvas");
    const img = state.cropImage;
    if (!canvas || !img) return;

    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(15, 23, 42, 0.52)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const { x, y, w, h } = state.cropBox;
    if (w < 1 || h < 1) return;

    // Redraw the selected region undimmed
    ctx.drawImage(
      img,
      (x / canvas.width) * img.naturalWidth,
      (y / canvas.height) * img.naturalHeight,
      (w / canvas.width) * img.naturalWidth,
      (h / canvas.height) * img.naturalHeight,
      x,
      y,
      w,
      h
    );
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);
  }

  return { init };
})();

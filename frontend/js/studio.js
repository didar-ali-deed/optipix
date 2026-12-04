window.OptiPixStudio = (() => {
  const state = {
    mode: "compress", // compress | resize | convert | crop | social
    defaultFormat: "AUTO",
    files: [],
    results: [],
    downloadedResultIndices: new Set(),
    previewUrl: null,
    revision: 0,
    naturalWidth: 0,
    naturalHeight: 0,
    cropBox: { x: 0, y: 0, w: 0, h: 0 },
    isDraggingCrop: false,
    dragStart: { x: 0, y: 0 }
  };

  function triggerDownload(url, filename) {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function clearBrowserMedia() {
    state.revision += 1;
    const urls = new Set([
      state.previewUrl,
      ...state.results.map((result) => result.objectUrl)
    ].filter(Boolean));
    urls.forEach((url) => URL.revokeObjectURL(url));

    state.previewUrl = null;
    state.files = [];
    state.results = [];
    state.downloadedResultIndices.clear();
    state.naturalWidth = 0;
    state.naturalHeight = 0;
    cropImageObj = null;

    const fileInput = document.getElementById("file-input");
    if (fileInput) fileInput.value = "";
    document.getElementById("studio-workspace")?.classList.add("hidden");
    document.getElementById("file-queue-list")?.replaceChildren();
    document.getElementById("compare-before-img")?.removeAttribute("src");
    document.getElementById("compare-after-img")?.removeAttribute("src");
    document.getElementById("download-primary-btn")?.classList.add("hidden");
    document.getElementById("download-all-btn")?.classList.add("hidden");
    document.getElementById("progress-wrapper")?.classList.add("hidden");
    const canvas = document.getElementById("crop-canvas");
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
      window.OptiPixUI.showToast("Downloads started. Temporary images cleared from this page.", "success");
    }
  }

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

  async function createZipBlob(results) {
    const encoder = new TextEncoder();
    const bodyParts = [];
    const directoryParts = [];
    const names = new Map();
    let offset = 0;

    for (const result of results) {
      const bytes = new Uint8Array(await result.blob.arrayBuffer());
      const baseName = result.filename || "optimized-image";
      const duplicateCount = (names.get(baseName) || 0) + 1;
      names.set(baseName, duplicateCount);
      const filename = duplicateCount === 1
        ? baseName
        : `${baseName.replace(/(\.[^.]+)?$/, `_${duplicateCount}$1`)}`;
      const name = encoder.encode(filename);
      const checksum = crc32(bytes);

      const localHeader = new Uint8Array(30 + name.length);
      const localView = new DataView(localHeader.buffer);
      localView.setUint32(0, 0x04034b50, true);
      localView.setUint16(4, 20, true);
      localView.setUint16(6, 0x0800, true);
      localView.setUint16(8, 0, true);
      localView.setUint16(12, 0x21, true);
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

  function init(options = {}) {
    state.mode = options.mode || "compress";
    state.defaultFormat = options.defaultFormat || "AUTO";

    const dropzone = document.getElementById("dropzone");
    const fileInput = document.getElementById("file-input");
    const qualitySlider = document.getElementById("quality-slider");
    const qualityVal = document.getElementById("quality-value");
    const formatSelect = document.getElementById("format-select");
    const processBtn = document.getElementById("process-btn");
    const downloadAllBtn = document.getElementById("download-all-btn");
    const clearBtn = document.getElementById("clear-btn");

    if (formatSelect && state.defaultFormat !== "AUTO") {
      formatSelect.value = state.defaultFormat;
    }

    if (qualitySlider && qualityVal) {
      qualitySlider.addEventListener("input", () => {
        qualityVal.textContent = `${qualitySlider.value}%`;
      });
    }

    // Aspect ratio lock listeners for Resizer
    const widthInput = document.getElementById("resize-width");
    const heightInput = document.getElementById("resize-height");
    const lockRatio = document.getElementById("maintain-aspect");
    const presetSelect = document.getElementById("preset-select");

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

    // Drag and Drop events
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

    if (processBtn) {
      processBtn.addEventListener("click", runProcessing);
    }

    if (downloadAllBtn) {
      downloadAllBtn.addEventListener("click", downloadAllAsZip);
    }

    if (clearBtn) {
      clearBtn.addEventListener("click", resetWorkspace);
    }

    if (state.mode === "crop") {
      setupCropCanvas();
    }
  }

  function handleFiles(incoming) {
    const maxFileBytes = 4 * 1024 * 1024;
    const valid = incoming.filter((f) => f.type.startsWith("image/") && f.size <= maxFileBytes);
    if (!valid.length) {
      window.OptiPixUI.showToast("Choose JPG, PNG, WebP, or AVIF images up to 4 MB each.", "error");
      return;
    }

    if (valid.length < incoming.length) {
      window.OptiPixUI.showToast("Some files were skipped. Images must be 4 MB or smaller.", "info");
    }

    clearBrowserMedia();
    state.files = state.mode === "crop" ? [valid[0]] : valid.slice(0, 15);

    const workspace = document.getElementById("studio-workspace");
    if (workspace) workspace.classList.remove("hidden");

    const fileCountEl = document.getElementById("selected-count");
    if (fileCountEl) {
      fileCountEl.textContent = `${state.files.length} image${state.files.length > 1 ? "s" : ""} ready`;
    }

    const batchBtn = document.getElementById("download-all-btn");
    if (batchBtn) {
      batchBtn.classList.add("hidden");
    }

    // Load primary preview
    const firstFile = state.files[0];
    const revision = state.revision;
    const origUrl = URL.createObjectURL(firstFile);
    state.previewUrl = origUrl;
    const imgObj = new Image();
    imgObj.onload = () => {
      if (revision !== state.revision) return;
      state.naturalWidth = imgObj.naturalWidth;
      state.naturalHeight = imgObj.naturalHeight;

      const dimEl = document.getElementById("original-dimensions");
      if (dimEl) dimEl.textContent = `${state.naturalWidth} × ${state.naturalHeight} px`;

      const sizeEl = document.getElementById("stat-original-size");
      if (sizeEl) sizeEl.textContent = window.OptiPixAPI.formatBytes(firstFile.size);

      const widthInput = document.getElementById("resize-width");
      const heightInput = document.getElementById("resize-height");
      if (widthInput && !widthInput.value) widthInput.value = state.naturalWidth;
      if (heightInput && !heightInput.value) heightInput.value = state.naturalHeight;

      const beforeImg = document.getElementById("compare-before-img");
      const afterImg = document.getElementById("compare-after-img");
      if (beforeImg) beforeImg.src = origUrl;
      if (afterImg) afterImg.src = origUrl;

      if (state.mode === "crop") {
        drawCropImage(imgObj);
      }
    };
    imgObj.src = origUrl;

    renderQueueList();
    // Auto-process single images for instant TinyPNG/Squoosh-like feedback
    if (state.mode !== "crop") {
      runProcessing();
    }
  }

  function buildFormDataForFile(file) {
    const fd = new FormData();
    fd.append("file", file);

    const quality = document.getElementById("quality-slider")?.value || "80";
    const lossless = document.getElementById("lossless-toggle")?.checked ? "true" : "false";
    const format = document.getElementById("format-select")?.value || state.defaultFormat || "AUTO";

    if (state.mode === "compress") {
      fd.append("quality", quality);
      fd.append("lossless", lossless);
      fd.append("output_format", format);
      return { endpoint: "/api/compress", formData: fd };
    }

    if (state.mode === "resize" || state.mode === "social") {
      const w = document.getElementById("resize-width")?.value;
      const h = document.getElementById("resize-height")?.value;
      const pct = document.getElementById("resize-percent")?.value;
      const lock = document.getElementById("maintain-aspect")?.checked ? "true" : "false";
      const preset = document.getElementById("preset-select")?.value || "";
      const algo = document.getElementById("resize-algo")?.value || "lanczos";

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
      const x = document.getElementById("crop-x")?.value || "0";
      const y = document.getElementById("crop-y")?.value || "0";
      const w = document.getElementById("crop-w")?.value || String(state.naturalWidth);
      const h = document.getElementById("crop-h")?.value || String(state.naturalHeight);
      fd.append("x", x);
      fd.append("y", y);
      fd.append("width", w);
      fd.append("height", h);
      fd.append("quality", quality);
      fd.append("output_format", format);
      return { endpoint: "/api/crop", formData: fd };
    }

    return { endpoint: "/api/compress", formData: fd };
  }

  async function runProcessing() {
    if (!state.files.length) return;

    const btn = document.getElementById("process-btn");
    const progressWrap = document.getElementById("progress-wrapper");
    const progressBar = document.getElementById("progress-bar");
    const progressText = document.getElementById("progress-text");

    if (btn) {
      btn.disabled = true;
      btn.classList.add("opacity-60");
    }
    if (progressWrap) progressWrap.classList.remove("hidden");

    state.results = [];
    let totalOrig = 0;
    let totalProc = 0;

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
        const res = await window.OptiPixAPI.postForm(endpoint, formData);
        state.results.push(res);
        totalOrig += res.originalSize;
        totalProc += res.processedSize;

        if (i === 0) {
          updatePrimaryComparison(res);
        }
        if (progressBar) {
          progressBar.style.width = `${Math.round(((i + 1) / state.files.length) * 100)}%`;
        }
      }

      updateSummaryStats(totalOrig, totalProc);
      renderQueueList();
      const downloadAllBtn = document.getElementById("download-all-btn");
      if (downloadAllBtn) downloadAllBtn.classList.toggle("hidden", state.results.length < 2);
      window.OptiPixUI.showToast("Optimization complete!", "success");
    } catch (err) {
      window.OptiPixUI.showToast(err.message || "Processing failed.", "error");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.classList.remove("opacity-60");
      }
      if (progressText) progressText.textContent = "Complete";
    }
  }

  function updatePrimaryComparison(res) {
    const afterImg = document.getElementById("compare-after-img");
    if (afterImg) afterImg.src = res.objectUrl;

    const outDim = document.getElementById("output-dimensions");
    if (outDim && res.width && res.height) {
      outDim.textContent = `${res.width} × ${res.height} px (${res.outputFormat})`;
    }

    const dlBtn = document.getElementById("download-primary-btn");
    if (dlBtn) {
      dlBtn.classList.remove("hidden");
      dlBtn.onclick = () => downloadResult(res);
    }
  }

  function updateSummaryStats(origBytes, procBytes) {
    const origEl = document.getElementById("stat-original-size");
    const procEl = document.getElementById("stat-processed-size");
    const savedEl = document.getElementById("stat-saved-percent");

    if (origEl) origEl.textContent = window.OptiPixAPI.formatBytes(origBytes);
    if (procEl) procEl.textContent = window.OptiPixAPI.formatBytes(procBytes);

    if (savedEl) {
      const pct = origBytes > 0 ? (((origBytes - procBytes) / origBytes) * 100).toFixed(1) : "0.0";
      savedEl.textContent = Number(pct) >= 0 ? `-${pct}%` : `+${Math.abs(Number(pct))}%`;
    }
  }

  function renderQueueList() {
    const list = document.getElementById("file-queue-list");
    if (!list) return;
    list.innerHTML = "";

    state.files.forEach((file, idx) => {
      const res = state.results[idx];
      const row = document.createElement("div");
      row.className =
        "flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700";

      const left = document.createElement("div");
      left.className = "min-w-0 flex-1";
      left.innerHTML = `
        <p class="text-sm font-semibold truncate">${file.name}</p>
        <p class="text-xs text-slate-500 dark:text-slate-400">
          Original: ${window.OptiPixAPI.formatBytes(file.size)}
          ${
            res
              ? ` → <span class="text-cyan-600 dark:text-cyan-400 font-semibold">${window.OptiPixAPI.formatBytes(res.processedSize)}</span> (${res.savedPercent >= 0 ? `-${res.savedPercent}%` : `+${Math.abs(res.savedPercent)}%`})`
              : " • Pending"
          }
        </p>
      `;
      row.appendChild(left);

      if (res) {
        const dl = document.createElement("button");
        dl.type = "button";
        dl.className =
          "px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-orange-500 hover:bg-orange-600 text-white transition";
        dl.textContent = "Download";
        dl.onclick = () => downloadResult(res);
        row.appendChild(dl);
      }

      list.appendChild(row);
    });
  }

  async function downloadAllAsZip() {
    if (!state.results.length || state.results.length !== state.files.length) return;
    try {
      window.OptiPixUI.showToast("Preparing a temporary ZIP in your browser...", "info");
      const zipUrl = URL.createObjectURL(await createZipBlob(state.results));
      triggerDownload(zipUrl, "optipix_optimized_images.zip");
      window.setTimeout(() => URL.revokeObjectURL(zipUrl), 1200);
      clearAfterDownload();
      window.OptiPixUI.showToast("Download started. Temporary images cleared from this page.", "success");
    } catch (err) {
      window.OptiPixUI.showToast(err.message || "Could not prepare the ZIP download.", "error");
    }
  }

  // Interactive HTML5 Canvas Cropper
  let cropImageObj = null;
  function setupCropCanvas() {
    const canvas = document.getElementById("crop-canvas");
    if (!canvas) return;

    const syncInputsFromBox = () => {
      if (!cropImageObj) return;
      const scaleX = cropImageObj.naturalWidth / canvas.width;
      const scaleY = cropImageObj.naturalHeight / canvas.height;
      const xEl = document.getElementById("crop-x");
      const yEl = document.getElementById("crop-y");
      const wEl = document.getElementById("crop-w");
      const hEl = document.getElementById("crop-h");
      if (xEl) xEl.value = Math.round(state.cropBox.x * scaleX);
      if (yEl) yEl.value = Math.round(state.cropBox.y * scaleY);
      if (wEl) wEl.value = Math.max(1, Math.round(state.cropBox.w * scaleX));
      if (hEl) hEl.value = Math.max(1, Math.round(state.cropBox.h * scaleY));
    };

    canvas.addEventListener("pointerdown", (e) => {
      const rect = canvas.getBoundingClientRect();
      state.isDraggingCrop = true;
      state.dragStart = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      state.cropBox = { x: state.dragStart.x, y: state.dragStart.y, w: 10, h: 10 };
    });

    canvas.addEventListener("pointermove", (e) => {
      if (!state.isDraggingCrop) return;
      const rect = canvas.getBoundingClientRect();
      const curX = Math.max(0, Math.min(canvas.width, e.clientX - rect.left));
      const curY = Math.max(0, Math.min(canvas.height, e.clientY - rect.top));
      state.cropBox = {
        x: Math.min(state.dragStart.x, curX),
        y: Math.min(state.dragStart.y, curY),
        w: Math.abs(curX - state.dragStart.x),
        h: Math.abs(curY - state.dragStart.y)
      };
      redrawCropOverlay();
      syncInputsFromBox();
    });

    window.addEventListener("pointerup", () => {
      state.isDraggingCrop = false;
    });
  }

  function drawCropImage(imgObj) {
    cropImageObj = imgObj;
    const canvas = document.getElementById("crop-canvas");
    if (!canvas) return;
    const maxW = 680;
    const scale = Math.min(1, maxW / imgObj.naturalWidth);
    canvas.width = Math.round(imgObj.naturalWidth * scale);
    canvas.height = Math.round(imgObj.naturalHeight * scale);
    state.cropBox = {
      x: Math.round(canvas.width * 0.1),
      y: Math.round(canvas.height * 0.1),
      w: Math.round(canvas.width * 0.8),
      h: Math.round(canvas.height * 0.8)
    };
    redrawCropOverlay();
    const xEl = document.getElementById("crop-x");
    const yEl = document.getElementById("crop-y");
    const wEl = document.getElementById("crop-w");
    const hEl = document.getElementById("crop-h");
    if (xEl) xEl.value = Math.round(imgObj.naturalWidth * 0.1);
    if (yEl) yEl.value = Math.round(imgObj.naturalHeight * 0.1);
    if (wEl) wEl.value = Math.round(imgObj.naturalWidth * 0.8);
    if (hEl) hEl.value = Math.round(imgObj.naturalHeight * 0.8);
  }

  function redrawCropOverlay() {
    const canvas = document.getElementById("crop-canvas");
    if (!canvas || !cropImageObj) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(cropImageObj, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(15, 23, 42, 0.52)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const { x, y, w, h } = state.cropBox;
    ctx.drawImage(
      cropImageObj,
      (x / canvas.width) * cropImageObj.naturalWidth,
      (y / canvas.height) * cropImageObj.naturalHeight,
      (w / canvas.width) * cropImageObj.naturalWidth,
      (h / canvas.height) * cropImageObj.naturalHeight,
      x,
      y,
      w,
      h
    );
    ctx.strokeStyle = "#f97316";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, w, h);
  }

  function resetWorkspace() {
    clearBrowserMedia();
  }

  return { init };
})();

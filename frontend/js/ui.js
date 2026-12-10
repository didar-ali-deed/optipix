window.OptiPixUI = (() => {
  "use strict";

  const THEME_KEY = "optipix-theme";
  const TOAST_MAX = 4;
  const TOAST_MS = { info: 4200, success: 4200, error: 6500 };
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /* ---------- Theme ---------- */
  // localStorage can throw (Safari private mode, blocked cookies), so never touch it unguarded.
  const readTheme = () => {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch (_) {
      return null;
    }
  };
  const writeTheme = (value) => {
    try {
      localStorage.setItem(THEME_KEY, value);
    } catch (_) {
      /* theme still applies for this session */
    }
  };

  function initTheme() {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const toggles = document.querySelectorAll("[data-theme-toggle]");

    const applyTheme = (isDark) => {
      root.classList.toggle("dark", isDark);
      toggles.forEach((btn) => btn.setAttribute("aria-pressed", String(isDark)));
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", isDark ? "#070709" : "#f4f5f7");
    };

    const saved = readTheme();
    applyTheme(saved === "dark" || (!saved && media.matches));

    toggles.forEach((btn) => {
      btn.addEventListener("click", () => {
        const isDark = !root.classList.contains("dark");
        applyTheme(isDark);
        writeTheme(isDark ? "dark" : "light");
      });
    });

    // Follow the OS setting until the user picks a theme explicitly
    media.addEventListener("change", (e) => {
      if (!readTheme()) applyTheme(e.matches);
    });

    // Keep multiple open tabs in sync
    window.addEventListener("storage", (e) => {
      if (e.key === THEME_KEY) applyTheme(e.newValue === "dark" || (!e.newValue && media.matches));
    });
  }

  /* ---------- Mobile navigation ---------- */
  function initMobileNav() {
    const btn = document.getElementById("mobile-menu-btn");
    const menu = document.getElementById("mobile-menu");
    if (!btn || !menu) return;

    if (!btn.hasAttribute("aria-controls")) btn.setAttribute("aria-controls", menu.id);

    const isOpen = () => !menu.classList.contains("hidden");
    const setOpen = (open) => {
      menu.classList.toggle("hidden", !open);
      btn.setAttribute("aria-expanded", String(open));
      btn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    };
    setOpen(isOpen());

    btn.addEventListener("click", () => setOpen(!isOpen()));

    // Close on link tap, outside click, or Escape
    menu.addEventListener("click", (e) => {
      if (e.target.closest("a")) setOpen(false);
    });
    document.addEventListener("click", (e) => {
      if (isOpen() && !menu.contains(e.target) && !btn.contains(e.target)) setOpen(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && isOpen()) {
        setOpen(false);
        btn.focus();
      }
    });
  }

  /* ---------- Toasts ---------- */
  function getToastContainer() {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className =
        "fixed bottom-5 right-5 left-5 sm:left-auto z-50 flex flex-col gap-2 sm:max-w-sm pointer-events-none";
      container.setAttribute("aria-live", "polite");
      container.setAttribute("aria-atomic", "false");
      document.body.appendChild(container);
    }
    return container;
  }

  function showToast(message, type = "info") {
    const text = String(message || "").trim();
    if (!text) return;

    const container = getToastContainer();

    // Skip exact duplicates already on screen and cap the stack
    if (Array.from(container.children).some((node) => node.textContent === text)) return;
    while (container.children.length >= TOAST_MAX) container.firstElementChild.remove();

    const colors = {
      info: "bg-slate-900 text-white border-slate-700",
      success: "bg-emerald-600 text-white border-emerald-500",
      error: "bg-rose-600 text-white border-rose-500"
    };

    const toast = document.createElement("div");
    toast.className = `pointer-events-auto cursor-pointer px-4 py-3 rounded-xl shadow-lg border text-sm font-medium transition-all duration-300 opacity-0 translate-y-2 ${colors[type] || colors.info}`;
    toast.setAttribute("role", type === "error" ? "alert" : "status");
    toast.textContent = text;
    container.appendChild(toast);

    // Two frames so the enter transition actually runs
    requestAnimationFrame(() =>
      requestAnimationFrame(() => toast.classList.remove("opacity-0", "translate-y-2"))
    );

    let timer = 0;
    const dismiss = () => {
      clearTimeout(timer);
      toast.classList.add("opacity-0", "translate-y-2");
      setTimeout(() => toast.remove(), 300);
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(dismiss, TOAST_MS[type] || TOAST_MS.info);
    };

    toast.addEventListener("click", dismiss);
    toast.addEventListener("mouseenter", () => clearTimeout(timer)); // pause while reading
    toast.addEventListener("mouseleave", schedule);
    schedule();
  }

  /* ---------- Before / after slider ---------- */
  function initCompareSlider(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const overlay = container.querySelector(".compare-overlay");
    const divider = container.querySelector(".compare-divider");
    if (!overlay || !divider) return;

    const MIN = 2;
    const MAX = 98;
    let dragging = false;
    let position = 50;
    let rafId = 0;
    let pendingX = null;

    divider.setAttribute("role", "slider");
    divider.setAttribute("tabindex", "0");
    divider.setAttribute("aria-label", "Before and after comparison");
    divider.setAttribute("aria-orientation", "horizontal");
    divider.setAttribute("aria-valuemin", String(MIN));
    divider.setAttribute("aria-valuemax", String(MAX));

    const setPosition = (pct) => {
      position = Math.max(MIN, Math.min(MAX, pct));
      overlay.style.clipPath = `inset(0 ${100 - position}% 0 0)`;
      divider.style.left = `${position}%`;
      divider.setAttribute("aria-valuenow", String(Math.round(position)));
      divider.setAttribute("aria-valuetext", `${Math.round(position)}% original`);
    };

    const updatePosition = (clientX) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      setPosition(((clientX - rect.left) / rect.width) * 100);
    };

    // Coalesce rapid pointermove events into one update per frame
    const queueUpdate = (clientX) => {
      pendingX = clientX;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (pendingX !== null) updatePosition(pendingX);
        pendingX = null;
      });
    };

    const endDrag = () => {
      dragging = false;
    };

    // Capture on the container so dragging keeps working outside it (no window listeners to leak)
    container.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      dragging = true;
      container.setPointerCapture(e.pointerId);
      divider.focus({ preventScroll: true });
      updatePosition(e.clientX);
    });
    container.addEventListener("pointermove", (e) => {
      if (dragging) queueUpdate(e.clientX);
    });
    container.addEventListener("pointerup", endDrag);
    container.addEventListener("pointercancel", endDrag);
    container.addEventListener("lostpointercapture", endDrag);

    divider.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 10 : 2;
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") setPosition(position - step);
      else if (e.key === "ArrowRight" || e.key === "ArrowUp") setPosition(position + step);
      else if (e.key === "Home") setPosition(MIN);
      else if (e.key === "End") setPosition(MAX);
      else return;
      e.preventDefault();
    });

    setPosition(position); // apply the initial 50% state to the DOM
  }

  /* ---------- Backend status badge ---------- */
  async function initBackendBadge() {
    const badge = document.getElementById("engine-status-dot");
    if (!badge || !window.OptiPixAPI) return;

    const render = (online) => {
      const label = online ? "Image Engine Online" : "Image Engine Standby (wakes on first upload)";
      badge.className = online
        ? "inline-block w-2.5 h-2.5 rounded-full bg-emerald-500"
        : "inline-block w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse";
      badge.title = label;
      badge.setAttribute("role", "img");
      badge.setAttribute("aria-label", label);
    };

    // Free-tier backends cold start: poll briefly so the dot turns green once it wakes
    for (let attempt = 0; attempt < 6; attempt++) {
      const online = await window.OptiPixAPI.checkHealth();
      render(online);
      if (online) return;
      await sleep(4000);
    }
  }

  /* ---------- Boot ---------- */
  function boot() {
    initTheme();
    initMobileNav();
    initCompareSlider("compare-viewer");
    initBackendBadge();
    window.lucide?.createIcons();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }

  return { showToast, initCompareSlider };
})();

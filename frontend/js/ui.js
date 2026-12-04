window.OptiPixUI = (() => {
  function initTheme() {
    const saved = localStorage.getItem("optipix-theme");
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    if (saved === "dark" || (!saved && prefersDark)) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }

    document.querySelectorAll("[data-theme-toggle]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const isDark = document.documentElement.classList.toggle("dark");
        localStorage.setItem("optipix-theme", isDark ? "dark" : "light");
      });
    });

  }

  function initMobileNav() {
    const btn = document.getElementById("mobile-menu-btn");
    const menu = document.getElementById("mobile-menu");
    if (btn && menu) {
      btn.addEventListener("click", () => {
        const isOpen = !menu.classList.contains("hidden");
        menu.classList.toggle("hidden", isOpen);
        btn.setAttribute("aria-expanded", String(!isOpen));
        btn.setAttribute("aria-label", isOpen ? "Open menu" : "Close menu");
      });
    }
  }

  function showToast(message, type = "info") {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm";
      document.body.appendChild(container);
    }

    const colors = {
      info: "bg-slate-900 text-white border-slate-700",
      success: "bg-emerald-600 text-white border-emerald-500",
      error: "bg-rose-600 text-white border-rose-500"
    };

    const toast = document.createElement("div");
    toast.className = `px-4 py-3 rounded-xl shadow-lg border text-sm font-medium transition-all duration-300 ${colors[type] || colors.info}`;
    toast.textContent = message;
    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add("opacity-0", "translate-y-2");
      setTimeout(() => toast.remove(), 300);
    }, 4200);
  }

  function initCompareSlider(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const overlay = container.querySelector(".compare-overlay");
    const divider = container.querySelector(".compare-divider");
    if (!overlay || !divider) return;

    let dragging = false;
    let position = 50;
    divider.setAttribute("role", "slider");
    divider.setAttribute("tabindex", "0");
    divider.setAttribute("aria-label", "Before and after comparison");
    divider.setAttribute("aria-orientation", "horizontal");
    divider.setAttribute("aria-valuemin", "2");
    divider.setAttribute("aria-valuemax", "98");
    divider.setAttribute("aria-valuenow", String(position));

    const setPosition = (pct) => {
      position = Math.max(2, Math.min(98, pct));
      overlay.style.clipPath = `inset(0 ${100 - position}% 0 0)`;
      divider.style.left = `${position}%`;
      divider.setAttribute("aria-valuenow", String(Math.round(position)));
    };

    const updatePosition = (clientX) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      setPosition(((clientX - rect.left) / rect.width) * 100);
    };

    divider.addEventListener("keydown", (e) => {
      const step = e.shiftKey ? 10 : 2;
      if (e.key === "ArrowLeft" || e.key === "ArrowDown") setPosition(position - step);
      else if (e.key === "ArrowRight" || e.key === "ArrowUp") setPosition(position + step);
      else if (e.key === "Home") setPosition(2);
      else if (e.key === "End") setPosition(98);
      else return;
      e.preventDefault();
    });

    divider.addEventListener("pointerdown", (e) => {
      dragging = true;
      divider.setPointerCapture(e.pointerId);
    });

    container.addEventListener("pointerdown", (e) => {
      dragging = true;
      updatePosition(e.clientX);
    });

    window.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      updatePosition(e.clientX);
    });

    window.addEventListener("pointerup", () => {
      dragging = false;
    });
  }

  async function initBackendBadge() {
    const badge = document.getElementById("engine-status-dot");
    if (!badge) return;
    const online = await window.OptiPixAPI.checkHealth();
    badge.className = online
      ? "inline-block w-2.5 h-2.5 rounded-full bg-emerald-500"
      : "inline-block w-2.5 h-2.5 rounded-full bg-amber-500 animate-pulse";
    badge.title = online ? "Image Engine Online" : "Image Engine Standby (wakes on first upload)";
  }

  document.addEventListener("DOMContentLoaded", () => {
    initTheme();
    initMobileNav();
    initCompareSlider("compare-viewer");
    initBackendBadge();
    if (window.lucide) window.lucide.createIcons();
  });

  return { showToast };
})();

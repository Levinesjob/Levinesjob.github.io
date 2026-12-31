/* 「再拆一层」公共三维交互图底盘 (viz3d_core.js)
 *
 * 统一封装：
 * - 深色 (#0b1114) / 纸面浅色 (#f8f7f2) 双主题 CSS 变量与切换
 * - 顶栏标题、步骤按钮条、?embed=1 自适应与 ?clean=1 无框截图模式
 * - 球面 Orbit + Shift/右键拖拽平移 + 滚轮缩放相机控制器
 * - 3D -> 2D 投影、HiDPI 矢量标注原语 (drawPill / drawModuleCard / drawArrow)
 * - 自动防重叠与术语自检接口：window.checkLabelOverlaps() / window.extractVisibleTerms()
 * - 确定性截帧契约：window.setStep(i) / window.setTheme(mode) / window.__VIZ_READY__ = true
 */
(function (global) {
  "use strict";

  const THEMES = {
    dark: {
      name: "dark",
      bg: "#0b1114",
      panel: "#11191e",
      panelAlt: "#162127",
      border: "rgba(182, 208, 200, 0.16)",
      ink: "#e8f1eb",
      muted: "#8ea69f",
      accent: "#5dc59e",
      accentBg: "rgba(93, 197, 158, 0.14)",
      amber: "#e5b673",
      amberBg: "rgba(229, 182, 115, 0.14)",
      blue: "#7cb4ea",
      red: "#e8806d",
      sceneBg: 0x0b1114,
      gridMain: 0x26383e,
      gridSub: 0x182529,
      pillBg: "rgba(11, 17, 20, 0.88)",
      pillBorder: "rgba(133, 210, 180, 0.36)",
    },
    light: {
      name: "light",
      bg: "#f8f7f2",
      panel: "#ffffff",
      panelAlt: "#f2f4f2",
      border: "rgba(22, 36, 32, 0.14)",
      ink: "#162420",
      muted: "#5f716b",
      accent: "#117a60",
      accentBg: "rgba(17, 122, 96, 0.10)",
      amber: "#b57214",
      amberBg: "rgba(200, 130, 36, 0.12)",
      blue: "#28588e",
      red: "#b53f2c",
      sceneBg: 0xf8f7f2,
      gridMain: 0xd0dad6,
      gridSub: 0xe6ece9,
      pillBg: "rgba(255, 255, 255, 0.94)",
      pillBorder: "rgba(17, 122, 96, 0.32)",
    },
  };

  function parseParams() {
    const q = new URLSearchParams(global.location.search || "");
    return {
      embed: q.get("embed") === "1",
      clean: q.get("clean") === "1",
      theme: q.get("theme") === "light" ? "light" : "dark",
      step: Number.isFinite(parseInt(q.get("step"), 10)) ? parseInt(q.get("step"), 10) : 0,
    };
  }

  function injectBaseStyles() {
    if (document.getElementById("viz3d-core-style")) return;
    const st = document.createElement("style");
    st.id = "viz3d-core-style";
    st.textContent = `
      :root {
        --vz-bg: #0b1114; --vz-panel: #11191e; --vz-panel-alt: #162127;
        --vz-border: rgba(182,208,200,.16); --vz-ink: #e8f1eb; --vz-muted: #8ea69f;
        --vz-accent: #5dc59e; --vz-accent-bg: rgba(93,197,158,.14);
        --vz-amber: #e5b673; --vz-amber-bg: rgba(229,182,115,.14);
      }
      * { box-sizing: border-box; }
      html, body {
        margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
        background: var(--vz-bg); color: var(--vz-ink);
        font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
      }
      .vz-shell { position: relative; width: 100%; height: 100%; display: flex; flex-direction: column; }
      .vz-hud {
        display: flex; align-items: center; justify-content: space-between; gap: 10px;
        padding: 8px 14px; background: var(--vz-panel); border-bottom: 1px solid var(--vz-border);
        font-size: 13px; flex: 0 0 auto; z-index: 20;
      }
      body.vz-clean .vz-hud { display: none; }
      .vz-title { font-weight: 700; letter-spacing: .02em; color: var(--vz-ink); white-space: nowrap; }
      .vz-steps, .vz-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .vz-btn {
        font: inherit; font-size: 12px; padding: 4px 10px; border-radius: 999px;
        border: 1px solid var(--vz-border); background: var(--vz-panel-alt); color: var(--vz-ink);
        cursor: pointer; transition: border-color .15s, background .15s;
      }
      .vz-btn:hover { border-color: var(--vz-accent); }
      .vz-btn.active {
        background: var(--vz-accent-bg); border-color: var(--vz-accent);
        color: var(--vz-accent); font-weight: 700;
      }
      .vz-stage { position: relative; flex: 1 1 auto; min-height: 0; width: 100%; }
      .vz-overlay { position: absolute; inset: 0; pointer-events: none; z-index: 10; }
      body.vz-embed .vz-hud { padding: 6px 10px; font-size: 12px; }
    `;
    document.head.appendChild(st);
  }

  function applyThemeVars(themeObj) {
    const r = document.documentElement.style;
    r.setProperty("--vz-bg", themeObj.bg);
    r.setProperty("--vz-panel", themeObj.panel);
    r.setProperty("--vz-panel-alt", themeObj.panelAlt);
    r.setProperty("--vz-border", themeObj.border);
    r.setProperty("--vz-ink", themeObj.ink);
    r.setProperty("--vz-muted", themeObj.muted);
    r.setProperty("--vz-accent", themeObj.accent);
    r.setProperty("--vz-accent-bg", themeObj.accentBg);
    r.setProperty("--vz-amber", themeObj.amber);
    r.setProperty("--vz-amber-bg", themeObj.amberBg);
  }

  function createLabelRegistry() {
    let boxes = [];
    let terms = [];
    return {
      reset() {
        boxes = [];
        terms = [];
      },
      record(text, x0, y0, x1, y1, kind) {
        if (!text || !String(text).trim()) return;
        const clean = String(text).trim();
        terms.push(clean);
        boxes.push({ text: clean, x0, y0, x1, y1, kind: kind || "label" });
      },
      checkOverlaps(minAreaPx) {
        const thresh = typeof minAreaPx === "number" ? minAreaPx : 1.0;
        const hits = [];
        for (let i = 0; i < boxes.length; i++) {
          const a = boxes[i];
          for (let j = i + 1; j < boxes.length; j++) {
            const b = boxes[j];
            const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
            const oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
            if (ox > 0 && oy > 0 && ox * oy > thresh) {
              hits.push({
                a: a.text,
                b: b.text,
                overlapPx2: Math.round(ox * oy),
                boxA: [Math.round(a.x0), Math.round(a.y0), Math.round(a.x1), Math.round(a.y1)],
                boxB: [Math.round(b.x0), Math.round(b.y0), Math.round(b.x1), Math.round(b.y1)],
              });
            }
          }
        }
        return hits;
      },
      getTerms() {
        return Array.from(new Set(terms));
      },
    };
  }

  function roundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function createPainter(ctx, registry, getTheme) {
    function drawPill(x, y, text, opts) {
      const th = getTheme();
      const o = opts || {};
      const font = o.font || '700 12px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
      const padX = o.padX != null ? o.padX : 9;
      const padY = o.padY != null ? o.padY : 4;
      const align = o.align || "center";
      ctx.save();
      ctx.font = font;
      const m = ctx.measureText(text);
      const fs = parseInt((font.match(/(\d+)px/) || [0, 12])[1], 10);
      const w = m.width + padX * 2;
      const h = fs + padY * 2 + 2;
      const x0 = align === "left" ? x : align === "right" ? x - w : x - w / 2;
      const y0 = y - h / 2;
      roundRect(ctx, x0, y0, w, h, o.radius != null ? o.radius : h / 2);
      ctx.fillStyle = o.bg || th.pillBg;
      ctx.fill();
      if (o.border !== false) {
        ctx.strokeStyle = o.border || th.pillBorder;
        ctx.lineWidth = o.lineWidth || 1.1;
        ctx.stroke();
      }
      ctx.fillStyle = o.color || th.ink;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, x0 + w / 2, y0 + h / 2 + 0.5);
      ctx.restore();
      if (o.track !== false) registry.record(text, x0, y0, x0 + w, y0 + h, "pill");
      return { x0, y0, x1: x0 + w, y1: y0 + h, w, h };
    }

    function drawModuleCard(x, y, w, h, title, subtitle, opts) {
      const th = getTheme();
      const o = opts || {};
      ctx.save();
      roundRect(ctx, x, y, w, h, o.radius != null ? o.radius : 10);
      ctx.fillStyle = o.bg || th.pillBg;
      ctx.fill();
      ctx.strokeStyle = o.border || th.accent;
      ctx.lineWidth = o.lineWidth || 1.4;
      ctx.stroke();
      if (title) {
        ctx.font = o.titleFont || '700 13px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillStyle = o.titleColor || th.ink;
        ctx.textAlign = o.align || "center";
        ctx.textBaseline = "middle";
        const tx = (o.align === "left") ? x + 12 : x + w / 2;
        const ty = subtitle ? y + h * 0.37 : y + h * 0.5;
        ctx.fillText(title, tx, ty);
        if (o.track !== false) registry.record(title, x, y, x + w, y + (subtitle ? h * 0.55 : h), "card-title");
      }
      if (subtitle) {
        ctx.font = o.subFont || '500 11px -apple-system,"PingFang SC","Microsoft YaHei",sans-serif';
        ctx.fillStyle = o.subColor || th.muted;
        ctx.textAlign = o.align || "center";
        ctx.textBaseline = "middle";
        const sx = (o.align === "left") ? x + 12 : x + w / 2;
        ctx.fillText(subtitle, sx, y + h * 0.69);
        if (o.track !== false) registry.record(subtitle, x, y + h * 0.55, x + w, y + h, "card-sub");
      }
      ctx.restore();
      return { x0: x, y0: y, x1: x + w, y1: y + h };
    }

    function drawArrow(x1, y1, x2, y2, opts) {
      const th = getTheme();
      const o = opts || {};
      const color = o.color || th.accent;
      const lw = o.lineWidth || 1.8;
      const head = o.headSize || 7;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = lw;
      if (o.dash) ctx.setLineDash(o.dash);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      const ang = Math.atan2(y2 - y1, x2 - x1);
      ctx.beginPath();
      ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - head * Math.cos(ang - 0.42), y2 - head * Math.sin(ang - 0.42));
      ctx.lineTo(x2 - head * Math.cos(ang + 0.42), y2 - head * Math.sin(ang + 0.42));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    return { drawPill, drawModuleCard, drawArrow, roundRect };
  }

  function createOrbitController(domElement, camera, targetVec, defaults, onChange) {
    const state = {
      azim: defaults.azim != null ? defaults.azim : -0.7,
      elev: defaults.elev != null ? defaults.elev : 0.48,
      dist: defaults.dist != null ? defaults.dist : 5.0,
      tx: targetVec.x,
      ty: targetVec.y,
      tz: targetVec.z,
    };
    const init = Object.assign({}, state);
    let dragging = false;
    let panMode = false;
    let lastX = 0;
    let lastY = 0;

    function updateCamera() {
      const ce = Math.cos(state.elev);
      camera.position.set(
        state.tx + state.dist * ce * Math.sin(state.azim),
        state.ty + state.dist * Math.sin(state.elev),
        state.tz + state.dist * ce * Math.cos(state.azim)
      );
      camera.lookAt(state.tx, state.ty, state.tz);
      if (onChange) onChange(state);
    }

    domElement.addEventListener("pointerdown", (e) => {
      dragging = true;
      panMode = e.shiftKey || e.button === 2;
      lastX = e.clientX;
      lastY = e.clientY;
      try { domElement.setPointerCapture(e.pointerId); } catch (_) {}
    });
    domElement.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      if (panMode) {
        const s = state.dist * 0.0018;
        state.tx -= dx * s * Math.cos(state.azim);
        state.tz += dx * s * Math.sin(state.azim);
        state.ty += dy * s;
      } else {
        state.azim -= dx * 0.0065;
        state.elev = Math.max(-1.25, Math.min(1.42, state.elev + dy * 0.0055));
      }
      updateCamera();
    });
    domElement.addEventListener("pointerup", () => { dragging = false; });
    domElement.addEventListener("contextmenu", (e) => e.preventDefault());
    domElement.addEventListener("wheel", (e) => {
      e.preventDefault();
      state.dist = Math.max(1.2, Math.min(28, state.dist * (e.deltaY > 0 ? 1.09 : 0.91)));
      updateCamera();
    }, { passive: false });

    updateCamera();
    return {
      state,
      updateCamera,
      reset() {
        Object.assign(state, init);
        updateCamera();
      },
      setPose(pose) {
        Object.assign(state, pose);
        updateCamera();
      },
    };
  }

  function projectToScreen(THREE, worldVec, camera, width, height) {
    const v = worldVec.clone().project(camera);
    return {
      x: (v.x * 0.5 + 0.5) * width,
      y: (-v.y * 0.5 + 0.5) * height,
      z: v.z,
      visible: v.z >= -1 && v.z <= 1,
    };
  }

  function mountShell(opts) {
    injectBaseStyles();
    const params = parseParams();
    if (params.embed) document.body.classList.add("vz-embed");
    if (params.clean) document.body.classList.add("vz-clean");

    let currentTheme = THEMES[params.theme] || THEMES.dark;
    let currentStep = Math.max(0, Math.min((opts.steps || [{}]).length - 1, params.step));
    applyThemeVars(currentTheme);

    const shell = document.createElement("div");
    shell.className = "vz-shell";
    const hud = document.createElement("div");
    hud.className = "vz-hud";
    const titleEl = document.createElement("span");
    titleEl.className = "vz-title";
    titleEl.textContent = opts.title || "";
    const stepsEl = document.createElement("div");
    stepsEl.className = "vz-steps";
    const actionsEl = document.createElement("div");
    actionsEl.className = "vz-actions";

    const stepBtns = (opts.steps || []).map((st, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "vz-btn" + (idx === currentStep ? " active" : "");
      b.textContent = typeof st === "string" ? st : st.label;
      b.addEventListener("click", () => api.setStep(idx));
      stepsEl.appendChild(b);
      return b;
    });

    const themeBtn = document.createElement("button");
    themeBtn.type = "button";
    themeBtn.className = "vz-btn";
    themeBtn.textContent = currentTheme.name === "dark" ? "浅色纸面" : "深色视图";
    themeBtn.addEventListener("click", () => {
      api.setTheme(currentTheme.name === "dark" ? "light" : "dark");
    });
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "vz-btn";
    resetBtn.textContent = "复位视角";
    resetBtn.addEventListener("click", () => { if (opts.onReset) opts.onReset(); });

    actionsEl.appendChild(themeBtn);
    actionsEl.appendChild(resetBtn);
    hud.appendChild(titleEl);
    hud.appendChild(stepsEl);
    hud.appendChild(actionsEl);

    const stage = document.createElement("div");
    stage.className = "vz-stage";
    const overlay = document.createElement("canvas");
    overlay.className = "vz-overlay";
    stage.appendChild(overlay);
    shell.appendChild(hud);
    shell.appendChild(stage);
    document.body.innerHTML = "";
    document.body.appendChild(shell);

    const registry = createLabelRegistry();
    const ctx = overlay.getContext("2d");
    const painter = createPainter(ctx, registry, () => currentTheme);

    function resizeOverlay() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = stage.clientWidth || window.innerWidth;
      const h = stage.clientHeight || window.innerHeight;
      overlay.width = Math.round(w * dpr);
      overlay.height = Math.round(h * dpr);
      overlay.style.width = w + "px";
      overlay.style.height = h + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { width: w, height: h, dpr };
    }

    const api = {
      params,
      stage,
      overlay,
      ctx,
      registry,
      painter,
      resizeOverlay,
      getTheme: () => currentTheme,
      getStep: () => currentStep,
      setTheme(mode) {
        currentTheme = THEMES[mode] || THEMES.dark;
        applyThemeVars(currentTheme);
        themeBtn.textContent = currentTheme.name === "dark" ? "浅色纸面" : "深色视图";
        if (opts.onTheme) opts.onTheme(currentTheme);
      },
      setStep(idx) {
        const total = stepBtns.length || 1;
        currentStep = Math.max(0, Math.min(total - 1, idx | 0));
        stepBtns.forEach((b, i) => b.classList.toggle("active", i === currentStep));
        if (opts.onStep) opts.onStep(currentStep);
      },
      markReady() {
        global.__READY = true;
        global.__VIZ_READY__ = true;
      },
    };

    // Expose deterministic hooks for automated export & verification scripts
    global.setStep = (i) => api.setStep(i);
    global.setTheme = (m) => api.setTheme(m);
    global.checkLabelOverlaps = (minArea) => registry.checkOverlaps(minArea);
    global.extractVisibleTerms = () => {
      const domTexts = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const t = (n.textContent || "").trim();
        if (t && n.parentElement && !["SCRIPT", "STYLE"].includes(n.parentElement.tagName)) {
          domTexts.push(t);
        }
      }
      return Array.from(new Set(domTexts.concat(registry.getTerms())));
    };

    return api;
  }

  global.Viz3DCore = {
    THEMES,
    parseParams,
    mountShell,
    createOrbitController,
    projectToScreen,
    createLabelRegistry,
  };
})(window);

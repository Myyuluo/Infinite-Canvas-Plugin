/**
 * 3D 机位场景：从 qwen-angle-studio 原型移植，适配画布主题与当前参考图。
 *
 * 只有弹窗会 import 它，构建后落在按需 chunk 里，主包不背 Three.js。
 * 颜色一律从 --c-* 主题变量解析出来再写进材质，切换主题时整体重绘；
 * 三轴（水平/俯仰/距离）按主色、派生色、危险色三路区分，保证 12 套主题下都能认出来。
 */
import * as THREE from "./vendor/three.module.js";

const DEG = Math.PI / 180;

function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function readCssColor(name, fallback) {
  try {
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;left:-9999px;top:-9999px;color:var(${name})`;
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    if (color) return new THREE.Color(color);
  } catch (_) {
    /* 取不到就用兜底 */
  }
  return new THREE.Color(fallback);
}

function toRgba(color, alpha) {
  return `rgba(${Math.round(color.r * 255)}, ${Math.round(color.g * 255)}, ${Math.round(color.b * 255)}, ${alpha})`;
}

/**
 * 俯仰轴颜色：与弹窗里那根滑块的 `color-mix(in srgb, var(--c-accent) 45%, #22b8cf)` 对齐。
 * 之前用 HSL 色相 +0.5 派生，深色主题下会偏紫，和滑块、图例的青绿不是同一个色，看着像两套配色。
 */
function deriveAxisColor(accent) {
  return accent.clone().lerp(new THREE.Color("#22b8cf"), 0.55);
}

export default class OrbitScene {
  constructor(canvas, { onChange } = {}) {
    this.canvas = canvas;
    this.onChange = typeof onChange === "function" ? onChange : () => {};
    this.azimuth = 0;
    this.elevation = 0;
    this.zoom = 5;
    this.cameraView = false;
    this.drag = null;
    this.disposed = false;
    this.failed = false;
    this.cleanups = [];

    const CENTER = new THREE.Vector3(0, 0.76, 0);
    this.CENTER = CENTER;
    this.AZ_RADIUS = 1.8;
    this.ELEV_RADIUS = 1.42;
    this.ELEV_X = -0.82;

    try {
      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch (err) {
      console.warn("[ai-multi-angle] WebGL 初始化失败", err);
      this.failed = true;
      return;
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.mainCamera = new THREE.PerspectiveCamera(38, 1, 0.05, 100);
    this.mainCamera.position.set(2.85, 2.2, 3.7);
    this.mainCamera.lookAt(new THREE.Vector3(0, 0.62, 0));
    this.previewCamera = new THREE.PerspectiveCamera(48, 1, 0.05, 100);
    this.activeCamera = this.mainCamera;

    this.buildScene();
    this.updateVisuals();
    this.bindEvents();
    this.resize();
    this.watchTheme();
  }

  // ------------------------------------------------------------------ 主题

  applyTheme() {
    if (this.failed || !this.scene) return;
    const accent = readCssColor("--c-accent", "#e6e6ea");
    const danger = readCssColor("--c-danger", "#ff6b6b");
    const text = readCssColor("--c-text", "#e6e6ea");
    const muted = readCssColor("--c-muted", "#8b8b99");
    const inset = readCssColor("--c-inset", "#0a0a0e");

    this.palette = {
      h: accent.clone(),
      v: deriveAxisColor(accent),
      z: danger.clone(),
      gridBase: inset.clone(),
      gridLine: accent.clone(),
      text: text.clone(),
      muted: muted.clone(),
    };

    if (this.grid) {
      this.grid.material.color.copy(this.palette.gridLine);
      this.grid.material.opacity = 0.5;
    }
    if (this.azRing) this.azRing.material.color.copy(this.palette.h);
    if (this.elArc) this.elArc.material.color.copy(this.palette.v);
    if (this.distanceLine) this.distanceLine.material.color.copy(this.palette.z);
    this.paintHandle(this.azimuthHandle, this.palette.h);
    this.paintHandle(this.elevationHandle, this.palette.v);
    this.paintHandle(this.distanceHandle, this.palette.z);

    if (this.cameraCone) this.cameraCone.material.color.copy(this.palette.h);
    if (this.cameraBody) this.cameraBody.material.color.copy(this.palette.text);
    if (this.cameraHalo) this.cameraHalo.material.color.copy(this.palette.h);

    this.edgeMaterial.color.copy(this.palette.muted);
    this.edgeLineMaterial.color.copy(this.palette.h);
    // 正面只有占位纹理时跟着主题走；已经有真实图片就别覆盖
    if (!this.hasPhoto) {
      const prev = this.frontMaterial.map;
      this.frontMaterial.map = this.makeSubjectTexture();
      this.frontMaterial.needsUpdate = true;
      if (prev) prev.dispose();
    }
    const prevBack = this.backMaterial.map;
    this.backMaterial.map = this.makeGridTexture();
    this.backMaterial.needsUpdate = true;
    if (prevBack) prevBack.dispose();

    this.render();
  }

  paintHandle(group, color) {
    if (!group) return;
    group.children.forEach((child) => {
      if (child.material) child.material.color.copy(color);
    });
  }

  watchTheme() {
    this.themeObserver = new MutationObserver(() => this.applyTheme());
    this.themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class", "style"],
    });
    this.cleanups.push(() => this.themeObserver && this.themeObserver.disconnect());
  }

  // ------------------------------------------------------------------ 纹理

  makeGridTexture() {
    const p = this.palette || { gridBase: new THREE.Color("#0a0a0e"), gridLine: new THREE.Color("#e6e6ea"), h: new THREE.Color("#e6e6ea") };
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = toRgba(p.gridBase, 1);
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = toRgba(p.gridLine, 0.22);
    ctx.lineWidth = 1.5;
    for (let i = 0; i <= 8; i += 1) {
      const at = (i / 8) * 256;
      ctx.beginPath();
      ctx.moveTo(at, 0);
      ctx.lineTo(at, 256);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, at);
      ctx.lineTo(256, at);
      ctx.stroke();
    }
    ctx.strokeStyle = toRgba(p.h, 0.5);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 256);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  makeSubjectTexture() {
    const p = this.palette || { gridBase: new THREE.Color("#0a0a0e"), gridLine: new THREE.Color("#e6e6ea"), h: new THREE.Color("#e6e6ea"), text: new THREE.Color("#e6e6ea") };
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 768;
    const ctx = c.getContext("2d");
    const bg = ctx.createLinearGradient(0, 0, 0, 768);
    bg.addColorStop(0, toRgba(p.gridBase, 1));
    bg.addColorStop(0.55, toRgba(p.gridBase, 0.82));
    bg.addColorStop(1, toRgba(p.gridBase, 1));
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 768);

    ctx.strokeStyle = toRgba(p.gridLine, 0.07);
    ctx.lineWidth = 1;
    for (let x = 64; x < 512; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 768);
      ctx.stroke();
    }
    for (let y = 64; y < 768; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    const halo = ctx.createRadialGradient(256, 330, 20, 256, 330, 250);
    halo.addColorStop(0, toRgba(p.h, 0.26));
    halo.addColorStop(1, toRgba(p.h, 0));
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 512, 768);

    ctx.fillStyle = toRgba(p.h, 0.22);
    ctx.beginPath();
    ctx.arc(256, 286, 72, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(134, 620);
    ctx.bezierCurveTo(134, 482, 184, 402, 256, 402);
    ctx.bezierCurveTo(328, 402, 378, 482, 378, 620);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = toRgba(p.h, 0.34);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(256, 286, 72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(134, 620);
    ctx.bezierCurveTo(134, 482, 184, 402, 256, 402);
    ctx.bezierCurveTo(328, 402, 378, 482, 378, 620);
    ctx.stroke();

    ctx.strokeStyle = toRgba(p.h, 0.55);
    ctx.lineWidth = 4;
    ctx.lineCap = "round";
    const corners = [
      [36, 36, 1, 1],
      [476, 36, -1, 1],
      [36, 732, 1, -1],
      [476, 732, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x + 44 * sx, y);
      ctx.lineTo(x, y);
      ctx.lineTo(x, y + 44 * sy);
      ctx.stroke();
    }

    ctx.fillStyle = toRgba(p.muted, 0.6);
    ctx.font = '600 26px "Segoe UI", sans-serif';
    ctx.textAlign = "center";
    ctx.fillText("SUBJECT", 256, 706);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /** 参考图加载成功后替换卡片正面，失败就保持主题占位图。 */
  loadPhoto(url) {
    if (this.failed || !url) return;
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (texture) => {
        if (this.disposed) {
          texture.dispose();
          return;
        }
        texture.colorSpace = THREE.SRGBColorSpace;
        const prev = this.frontMaterial.map;
        this.frontMaterial.map = texture;
        this.frontMaterial.needsUpdate = true;
        if (prev) prev.dispose();
        this.hasPhoto = true;
        const image = texture.image || {};
        const w = image.width || 512;
        const h = image.height || 768;
        this.rebuildCard(w / h);
      },
      undefined,
      () => {
        console.warn("[ai-multi-angle] 参考图加载失败，使用占位卡片");
      }
    );
  }

  // ------------------------------------------------------------------ 场景

  makeHandle(color, radius) {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 22, 18),
      new THREE.MeshBasicMaterial({ color, toneMapped: false })
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(radius * 1.75, 18, 14),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, depthWrite: false })
    );
    group.add(halo, core);
    group.userData.hit = core;
    return group;
  }

  buildScene() {
    const CENTER = this.CENTER;

    this.grid = new THREE.GridHelper(9, 18, 0xffffff, 0xffffff);
    this.grid.position.y = 0;
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.5;
    this.scene.add(this.grid);

    this.guides = new THREE.Group();
    this.scene.add(this.guides);

    this.azRing = new THREE.Mesh(
      new THREE.TorusGeometry(this.AZ_RADIUS, 0.012, 8, 128),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })
    );
    this.azRing.rotation.x = Math.PI / 2;
    this.azRing.position.set(CENTER.x, 0.02, CENTER.z);
    this.guides.add(this.azRing);

    this.azimuthHandle = this.makeHandle(0xffffff, 0.1);
    this.azimuthHandle.userData.kind = "azimuth";
    this.azimuthHandle.userData.hit.userData.kind = "azimuth";
    this.guides.add(this.azimuthHandle);

    const arcPoints = [];
    for (let e = -30; e <= 60; e += 2) {
      const rad = e * DEG;
      arcPoints.push(
        new THREE.Vector3(
          this.ELEV_X,
          CENTER.y + this.ELEV_RADIUS * Math.sin(rad),
          CENTER.z + this.ELEV_RADIUS * Math.cos(rad)
        )
      );
    }
    const arcCurve = new THREE.CatmullRomCurve3(arcPoints);
    this.elArc = new THREE.Mesh(
      new THREE.TubeGeometry(arcCurve, 100, 0.012, 6, false),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 })
    );
    this.guides.add(this.elArc);

    this.elevationHandle = this.makeHandle(0xffffff, 0.1);
    this.elevationHandle.userData.kind = "elevation";
    this.elevationHandle.userData.hit.userData.kind = "elevation";
    this.guides.add(this.elevationHandle);

    this.distanceGeometry = new THREE.BufferGeometry().setFromPoints([CENTER.clone(), CENTER.clone()]);
    this.distanceLine = new THREE.Line(
      this.distanceGeometry,
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
    );
    this.guides.add(this.distanceLine);

    this.distanceHandle = this.makeHandle(0xffffff, 0.095);
    this.distanceHandle.userData.kind = "distance";
    this.distanceHandle.userData.hit.userData.kind = "distance";
    this.guides.add(this.distanceHandle);

    this.cameraIndicator = new THREE.Group();
    this.cameraCone = new THREE.Mesh(
      new THREE.ConeGeometry(0.1, 0.28, 18),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
    );
    this.cameraCone.rotation.x = Math.PI / 2;
    this.cameraBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })
    );
    this.cameraBody.position.z = -0.05;
    this.cameraHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.19, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false })
    );
    this.cameraIndicator.add(this.cameraCone, this.cameraBody, this.cameraHalo);
    this.guides.add(this.cameraIndicator);

    this.cardGroup = new THREE.Group();
    this.cardGroup.position.copy(CENTER);
    this.scene.add(this.cardGroup);

    this.edgeMaterial = new THREE.MeshBasicMaterial({ color: 0x666666 });
    this.edgeLineMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.36 });
    this.palette = null;
    this.frontMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    this.backMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.cardMesh = null;
    this.cardFrame = null;
    this.hasPhoto = false;
    this.applyTheme();
    this.rebuildCard(512 / 768);
  }

  rebuildCard(aspect) {
    const ratio = Number(aspect) > 0 ? Number(aspect) : 512 / 768;
    const maxH = 1.34;
    const maxW = 1.78;
    let w;
    let h;
    if (ratio >= 1) {
      w = maxW;
      h = w / ratio;
      if (h > maxH) {
        h = maxH;
        w = h * ratio;
      }
    } else {
      h = maxH;
      w = h * ratio;
    }
    const geo = new THREE.BoxGeometry(w, h, 0.028);
    if (this.cardMesh) {
      this.cardGroup.remove(this.cardMesh);
      this.cardMesh.geometry.dispose();
    }
    if (this.cardFrame) {
      this.cardGroup.remove(this.cardFrame);
      this.cardFrame.geometry.dispose();
    }
    const materials = [
      this.edgeMaterial,
      this.edgeMaterial,
      this.edgeMaterial,
      this.edgeMaterial,
      this.frontMaterial,
      this.backMaterial,
    ];
    this.cardMesh = new THREE.Mesh(geo, materials);
    this.cardFrame = new THREE.LineSegments(new THREE.EdgesGeometry(geo), this.edgeLineMaterial);
    this.cardGroup.add(this.cardMesh, this.cardFrame);
    this.render();
  }

  updateVisuals() {
    if (this.failed || !this.azimuthHandle) return;
    const CENTER = this.CENTER;
    const az = this.azimuth * DEG;
    const el = clamp(this.elevation, -30, 60) * DEG;

    this.azimuthHandle.position.set(
      CENTER.x + this.AZ_RADIUS * Math.sin(az),
      0.02,
      CENTER.z + this.AZ_RADIUS * Math.cos(az)
    );
    this.elevationHandle.position.set(
      this.ELEV_X,
      CENTER.y + this.ELEV_RADIUS * Math.sin(el),
      CENTER.z + this.ELEV_RADIUS * Math.cos(el)
    );

    const visualDist = 2.85 - (this.zoom / 10) * 1.85;
    const cosEl = Math.cos(el);
    const camPos = new THREE.Vector3(
      CENTER.x + visualDist * Math.sin(az) * cosEl,
      CENTER.y + visualDist * Math.sin(el),
      CENTER.z + visualDist * Math.cos(az) * cosEl
    );

    const positions = this.distanceGeometry.attributes.position;
    positions.setXYZ(0, CENTER.x, CENTER.y, CENTER.z);
    positions.setXYZ(1, camPos.x, camPos.y, camPos.z);
    positions.needsUpdate = true;

    const dir = camPos.clone().sub(CENTER).normalize();
    const handleDist = Math.max(0.58, visualDist * 0.62);
    this.distanceHandle.position.copy(CENTER).addScaledVector(dir, handleDist);

    this.cameraIndicator.position.copy(camPos);
    this.cameraIndicator.lookAt(CENTER);

    this.previewCamera.position.copy(camPos);
    this.previewCamera.lookAt(CENTER);
  }

  setState({ azimuth, elevation, cameraDistance }) {
    if (this.failed) return;
    this.azimuth = ((Number(azimuth) % 360) + 360) % 360;
    this.elevation = clamp(Math.round(Number(elevation) || 0), -30, 60);
    this.zoom = clamp(round1(10 - Number(cameraDistance)), 0, 10);
    this.updateVisuals();
    this.render();
  }

  setCameraView(flag) {
    if (this.failed) return;
    this.cameraView = Boolean(flag);
    this.guides.visible = !this.cameraView;
    this.activeCamera = this.cameraView ? this.previewCamera : this.mainCamera;
    this.canvas.style.cursor = this.cameraView ? "crosshair" : "grab";
    this.render();
  }

  resize() {
    if (this.failed || this.disposed) return;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.mainCamera.aspect = w / h;
    this.mainCamera.updateProjectionMatrix();
    this.previewCamera.aspect = w / h;
    this.previewCamera.updateProjectionMatrix();
    this.render();
  }

  render() {
    if (this.failed || this.disposed || !this.renderer) return;
    this.renderer.render(this.scene, this.activeCamera);
  }

  setPointerFromEvent(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  hitHandle() {
    const targets = [
      this.azimuthHandle.userData.hit,
      this.elevationHandle.userData.hit,
      this.distanceHandle.userData.hit,
    ];
    this.raycaster.setFromCamera(this.pointer, this.activeCamera);
    const hits = this.raycaster.intersectObjects(targets, false);
    return hits.length ? hits[0].object.userData.kind : null;
  }

  emitChange() {
    this.azimuth = Math.round(((this.azimuth % 360) + 360) % 360);
    this.elevation = clamp(Math.round(this.elevation), -30, 60);
    this.zoom = clamp(round1(this.zoom), 0, 10);
    this.updateVisuals();
    this.render();
    this.onChange({ azimuth: this.azimuth, elevation: this.elevation, zoom: this.zoom });
  }

  bindEvents() {
    const canvas = this.canvas;
    const on = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      this.cleanups.push(() => target.removeEventListener(type, handler, options));
    };

    on(canvas, "pointerdown", (event) => {
      if (event.button !== 0) return;
      this.setPointerFromEvent(event);
      let kind = "orbit";
      if (!this.cameraView) {
        const hit = this.hitHandle();
        if (hit) kind = hit;
      }
      this.drag = {
        kind,
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
        startX: event.clientX,
        startY: event.clientY,
        startAz: this.azimuth,
        startEl: this.elevation,
        startZoom: this.zoom,
      };
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch (_) {
        /* 某些环境不支持捕获，退回普通拖拽 */
      }
      canvas.style.cursor = "grabbing";
    });

    on(canvas, "pointermove", (event) => {
      this.setPointerFromEvent(event);
      if (!this.drag) {
        if (!this.cameraView) canvas.style.cursor = this.hitHandle() ? "pointer" : "grab";
        return;
      }
      const d = this.drag;
      if (d.kind === "orbit") {
        const dx = event.clientX - d.lastX;
        const dy = event.clientY - d.lastY;
        d.lastX = event.clientX;
        d.lastY = event.clientY;
        this.azimuth = (((this.azimuth + dx * 0.45) % 360) + 360) % 360;
        this.elevation = clamp(this.elevation - dy * 0.4, -30, 60);
        this.emitChange();
      } else if (d.kind === "distance") {
        const dy = event.clientY - d.startY;
        this.zoom = clamp(d.startZoom - dy * 0.022, 0, 10);
        this.emitChange();
      } else if (d.kind === "azimuth") {
        this.raycaster.setFromCamera(this.pointer, this.activeCamera);
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02);
        const point = new THREE.Vector3();
        if (this.raycaster.ray.intersectPlane(plane, point)) {
          const angle = Math.atan2(point.x - this.CENTER.x, point.z - this.CENTER.z) / DEG;
          this.azimuth = ((angle % 360) + 360) % 360;
          this.emitChange();
        }
      } else if (d.kind === "elevation") {
        this.raycaster.setFromCamera(this.pointer, this.activeCamera);
        const plane = new THREE.Plane(new THREE.Vector3(1, 0, 0), -this.ELEV_X);
        const point = new THREE.Vector3();
        if (this.raycaster.ray.intersectPlane(plane, point)) {
          const angle = Math.atan2(point.y - this.CENTER.y, point.z - this.CENTER.z) / DEG;
          this.elevation = clamp(angle, -30, 60);
          this.emitChange();
        }
      }
    });

    const endDrag = (event) => {
      if (!this.drag) return;
      try {
        canvas.releasePointerCapture(event.pointerId);
      } catch (_) {
        /* noop */
      }
      this.drag = null;
      canvas.style.cursor = this.cameraView ? "crosshair" : "grab";
    };
    on(canvas, "pointerup", endDrag);
    on(canvas, "pointercancel", endDrag);

    on(
      canvas,
      "wheel",
      (event) => {
        event.preventDefault();
        const delta = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
        this.zoom = clamp(this.zoom - delta * 0.01, 0, 10);
        this.emitChange();
      },
      { passive: false }
    );

    on(window, "resize", () => this.resize());
    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas);
      this.cleanups.push(() => this.resizeObserver.disconnect());
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.cleanups.forEach((fn) => {
      try {
        fn();
      } catch (_) {
        /* 清理失败不能拦住后续释放 */
      }
    });
    this.cleanups = [];
    try {
      this.scene &&
        this.scene.traverse((obj) => {
          if (obj.geometry) obj.geometry.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : [];
          mats.forEach((mat) => {
            Object.keys(mat).forEach((key) => {
              const value = mat[key];
              if (value && value.isTexture) value.dispose();
            });
            mat.dispose();
          });
        });
      this.renderer && this.renderer.dispose();
    } catch (err) {
      console.warn("[ai-multi-angle] 3D 资源释放异常", err);
    }
  }
}

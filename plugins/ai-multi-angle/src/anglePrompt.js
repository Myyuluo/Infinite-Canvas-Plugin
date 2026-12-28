/**
 * AI 多角度的纯函数层：机位 → 摘要 / 提示词，以及预设与默认值。
 *
 * 这里的提示词必须与无界画布内置的多角度规则逐字一致——用户在不同入口
 * 看到的角度描述要一样，否则同一张图从画布和插件生成会得到两种画风。
 */

export const DEG = Math.PI / 180;

// 一致性 LoRA 的强度固定 0.48，和插件工作流 529 节点里的默认值对齐
export const LORA_STRENGTH = 0.48;

export const ANGLE_DEFAULTS = {
  azimuth: 0,
  elevation: 0,
  cameraDistance: 5.0,
  wideAngle: false,
  angleScope: "scene",
};

export const AZIMUTH_PRESETS = [0, 45, 90, 135, 180, 225, 270, 315];
export const ELEVATION_PRESETS = [-30, 0, 30, 60];
export const SHOT_PRESETS = [
  { value: "wide", label: "远景", cameraDistance: 9.0 },
  { value: "medium", label: "中景", cameraDistance: 6.0 },
  { value: "close", label: "特写", cameraDistance: 2.0 },
];

export function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

export function round1(value) {
  return Math.round(value * 10) / 10;
}

export function horizontalInfo(h) {
  if (h < 22.5 || h >= 337.5) return { zh: "正面视角" };
  if (h < 67.5) return { zh: "右前方视角" };
  if (h < 112.5) return { zh: "右侧视角" };
  if (h < 157.5) return { zh: "右后方视角" };
  if (h < 202.5) return { zh: "背面视角" };
  if (h < 247.5) return { zh: "左后方视角" };
  if (h < 292.5) return { zh: "左侧视角" };
  return { zh: "左前方视角" };
}

export function verticalInfo(elevation) {
  if (elevation < -15) return { zh: "仰拍" };
  if (elevation < 15) return { zh: "平视" };
  if (elevation < 45) return { zh: "高角度" };
  return { zh: "俯拍" };
}

export function distanceInfo(zoom) {
  if (zoom < 2) return { zh: "远景" };
  if (zoom < 6) return { zh: "中景" };
  return { zh: "特写" };
}

/** 把滑块上的原始值收敛成一套可用于 UI 与提示词的机位描述。 */
export function mapCamera(azimuth, elevation, cameraDistance) {
  const raw = Number(azimuth) || 0;
  const h = ((raw % 360) + 360) % 360;
  const elev = clamp(Number(elevation) || 0, -30, 60);
  const dist = clamp(Number(cameraDistance) || 5, 1, 10);
  const zoom = 10 - dist;
  return {
    azimuth: raw,
    h,
    elevation: elev,
    cameraDistance: dist,
    zoom,
    hInfo: horizontalInfo(h),
    vInfo: verticalInfo(elev),
    dInfo: distanceInfo(zoom),
  };
}

/** 无界画布用的是 -180~180 的带符号角度，0 度即正面。 */
export function wujieSignedAngle(azimuth) {
  const raw = ((Number(azimuth) % 360) + 360) % 360;
  return raw > 180 ? raw - 360 : raw;
}

export function wujieViewLabel(signed) {
  const abs = Math.abs(signed);
  const right = signed > 0;
  if (abs <= 15) return "正面";
  if (abs <= 45) return right ? "右前侧" : "左前侧";
  if (abs <= 75) return right ? "右侧面" : "左侧面";
  if (abs <= 135) return right ? "右后侧" : "左后侧";
  return right ? "背面偏右" : "背面偏左";
}

export function wujieShotLabel(cameraDistance) {
  if (cameraDistance <= 2.5) return "近景";
  if (cameraDistance <= 5) return "中景";
  if (cameraDistance <= 7.5) return "中远景";
  return "远景";
}

export function buildAngleLabel(model, wideAngle) {
  const signed = wujieSignedAngle(model.azimuth);
  const horizontal =
    signed === 0
      ? "正面视角"
      : signed > 0
        ? `向右旋转 ${Math.round(signed)} 度`
        : `向左旋转 ${Math.abs(Math.round(signed))} 度`;
  const pitch =
    model.elevation === 0
      ? "水平视角"
      : model.elevation > 0
        ? `俯视 ${model.elevation} 度`
        : `仰视 ${Math.abs(model.elevation)} 度`;
  return `AI 多角度：${wujieViewLabel(signed)}（${horizontal}），${pitch}，${wujieShotLabel(model.cameraDistance)}（镜头距离 ${model.cameraDistance.toFixed(1)}），${wideAngle ? "广角" : "标准"}镜头`;
}

/** 英文机位描述：实测中文「基于参考图重新生成…保持一致」会把模型带向复刻原图，英文动词句才真的转视角。 */
export function buildAngleLabelEn(model, wideAngle) {
  const signed = wujieSignedAngle(model.azimuth);
  const abs = Math.abs(signed);
  let view = "front view";
  if (abs > 15) {
    const side = signed > 0 ? "right" : "left";
    if (abs <= 45) view = `front-${side} three-quarter view`;
    else if (abs <= 75) view = `${side} side view`;
    else if (abs <= 135) view = `back-${side} three-quarter view`;
    else view = `rear view from the ${side}`;
  }
  const turn =
    signed === 0
      ? "facing the camera"
      : signed > 0
        ? `body rotated ${Math.round(abs)} degrees to the right`
        : `body rotated ${Math.round(abs)} degrees to the left`;
  const pitch =
    model.elevation === 0
      ? "camera at eye level"
      : model.elevation > 0
        ? `camera pitched down ${Math.round(model.elevation)} degrees`
        : `camera pitched up ${Math.round(Math.abs(model.elevation))} degrees`;
  const shot =
    model.cameraDistance <= 2.5
      ? "close-up shot"
      : model.cameraDistance <= 7
        ? "medium shot"
        : "wide shot";
  return `${view}, ${turn}, ${pitch}, ${shot} (camera distance ${model.cameraDistance.toFixed(1)}), ${wideAngle ? "wide-angle lens" : "standard lens"}`;
}

export function buildAnglePrompt(model, wideAngle) {
  return `Change the camera viewpoint of this scene: show the same subject from a ${buildAngleLabelEn(model, wideAngle)}. Keep the subject identity, hairstyle, outfit, colors, materials and lighting consistent with the reference image; do not merely warp the perspective of the original framing.`;
}

/** 当前机位的三行摘要，显示在「机位预览」标题右侧。 */
export function buildStageSummary(state) {
  const model = mapCamera(state.azimuth, state.elevation, state.cameraDistance);
  return `${model.hInfo.zh} · ${model.vInfo.zh} · ${model.dInfo.zh}`;
}

export function buildPromptForState(state) {
  const model = mapCamera(state.azimuth, state.elevation, state.cameraDistance);
  return buildAnglePrompt(model, Boolean(state.wideAngle));
}

/** 景别下拉靠距离反推，滑块拖到预设区间时下拉自动选中对应项。 */
export function currentShotValue(state) {
  const model = mapCamera(state.azimuth, state.elevation, state.cameraDistance);
  if (model.zoom < 2) return "wide";
  if (model.zoom < 6) return "medium";
  return "close";
}

/** 输出尺寸按 32 对齐取整，与工作流的 latent 对齐口径一致。 */
export function alignSize(value) {
  const v = Number(value) || 0;
  if (v <= 0) return 0;
  return Math.max(32, Math.round(v / 32) * 32);
}

/**
 * 按「长边预算」等比换算输出尺寸。
 *
 * 工作流里 TextEncodeQwenImage21 的 resolution 语义是：参考图缩放到约 resolution² 像素、保持长宽比、
 * 取 32 的倍数；填 0 才是「原样不缩」。8G 显存的机器上让 1920×1088 原样进采样会直接把 ComfyUI 跑崩，
 * 所以默认填 1024，这里按同一套规则算出真实输出尺寸给用户看。
 */
export function fitToPixels(width, height, edge) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  const target = Number(edge) || 0;
  if (w <= 0 || h <= 0) return null;
  if (target <= 0) return { width: alignSize(w), height: alignSize(h), edge: 0 };
  const scale = target / Math.sqrt(w * h);
  return {
    width: alignSize(w * scale),
    height: alignSize(h * scale),
    edge: target,
  };
}

export function randomSeed() {
  return Math.floor(Math.random() * 2147483646) + 1;
}

/**
 * AI 多角度的纯函数层：机位 → 摘要 / 提示词，以及预设与默认值。
 *
 * 提示词逐字沿用无界画布原版模板与分档规则，界面摘要、预设、滑块说明都从同一套
 * 函数派生，避免出现「摘要显示右侧、提示词写右后侧」这类对不上的情况。
 */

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
  { value: "close", label: "近景", cameraDistance: 2.0 },
  { value: "medium", label: "中景", cameraDistance: 5.0 },
  { value: "mediumWide", label: "中远景", cameraDistance: 6.5 },
  { value: "wide", label: "远景", cameraDistance: 9.0 },
];

export function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

export function round1(value) {
  return Math.round(value * 10) / 10;
}

/** 无界画布用的是 -180~180 的带符号角度，0 度即正面。 */
export function signedAzimuth(azimuth) {
  const raw = ((Number(azimuth) % 360) + 360) % 360;
  return raw > 180 ? raw - 360 : raw;
}

/** 视角短名：正面 / 右前侧 / 右侧面 / 右后侧 / 背面偏右 / 背面偏左 等。 */
export function viewLabel(azimuth) {
  const signed = signedAzimuth(azimuth);
  const abs = Math.abs(signed);
  const right = signed > 0;
  if (abs <= 15) return "正面";
  if (abs <= 45) return right ? "右前侧" : "左前侧";
  if (abs <= 75) return right ? "右侧面" : "左侧面";
  if (abs <= 135) return right ? "右后侧" : "左后侧";
  return right ? "背面偏右" : "背面偏左";
}

export function horizontalText(azimuth) {
  const signed = signedAzimuth(azimuth);
  if (signed === 0) return "正面视角";
  return signed > 0
    ? `向右旋转 ${Math.round(signed)} 度`
    : `向左旋转 ${Math.abs(Math.round(signed))} 度`;
}

export function pitchText(elevation) {
  const e = Math.round(Number(elevation) || 0);
  if (e === 0) return "水平视角";
  return e > 0 ? `俯视 ${e} 度` : `仰视 ${Math.abs(e)} 度`;
}

export function pitchShort(elevation) {
  const e = Math.round(Number(elevation) || 0);
  if (e === 0) return "水平";
  return e > 0 ? "俯视" : "仰视";
}

/** 景别按镜头距离（越大越远）分档，与无界一致。 */
export function shotLabel(cameraDistance) {
  const d = Number(cameraDistance);
  if (d <= 2.5) return "近景";
  if (d <= 5) return "中景";
  if (d <= 7.5) return "中远景";
  return "远景";
}

export function lensLabel(wideAngle) {
  return wideAngle ? "广角" : "标准";
}

/** 无界画布原版 angleLabel，逐字一致。 */
export function buildAngleLabel(params) {
  const model = params || {};
  const azimuth = Number(model.azimuth) || 0;
  const elevation = Number(model.elevation) || 0;
  const cameraDistance = Number(model.cameraDistance ?? 5) || 5;
  return `AI 多角度：${viewLabel(azimuth)}（${horizontalText(azimuth)}），${pitchText(elevation)}，${shotLabel(cameraDistance)}（镜头距离 ${cameraDistance.toFixed(1)}），${lensLabel(Boolean(model.wideAngle))}镜头`;
}

/** 无界画布原版 anglePrompt，逐字一致。 */
export function buildAnglePrompt(params) {
  return `基于参考图重新生成同一主体的新视角，保持主体、颜色、材质和画面风格一致，不要只做透视变形。${buildAngleLabel(params)}。`;
}

/** 给机位加派生字段（zoom 供 3D 映射用），不改动原始输入。 */
export function mapCamera(azimuth, elevation, cameraDistance) {
  const raw = Number(azimuth) || 0;
  const h = ((raw % 360) + 360) % 360;
  const elev = clamp(Number(elevation) || 0, -30, 60);
  const dist = clamp(Number(cameraDistance) || 5, 1, 10);
  return {
    azimuth: raw,
    h,
    elevation: elev,
    cameraDistance: dist,
    zoom: 10 - dist,
  };
}

/** 当前机位的摘要，与最终提示词用同一套分档。 */
export function buildStageSummary(state) {
  const model = mapCamera(state.azimuth, state.elevation, state.cameraDistance);
  return `${viewLabel(model.h)} · ${pitchText(model.elevation)} · ${shotLabel(model.cameraDistance)}`;
}

export function buildPromptForState(state) {
  const model = mapCamera(state.azimuth, state.elevation, state.cameraDistance);
  return buildAnglePrompt({ ...model, wideAngle: Boolean(state.wideAngle) });
}

export function loraEnabledForScope(scope) {
  return scope !== "character";
}

/** 景别下拉按无界的四档阈值反推当前值。 */
export function currentShotValue(state) {
  const label = shotLabel(state.cameraDistance);
  const hit = SHOT_PRESETS.find((item) => item.label === label);
  return hit ? hit.value : "medium";
}

/** 输出尺寸按 32 对齐取整（参考图尺寸未知 / 非法时返回 0）。 */
export function alignSize(value) {
  const v = Number(value) || 0;
  if (v <= 0) return 0;
  return Math.max(32, Math.round(v / 32) * 32);
}

export function randomSeed() {
  return Math.floor(Math.random() * 2147483646) + 1;
}

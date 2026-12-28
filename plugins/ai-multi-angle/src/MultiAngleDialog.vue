<template>
  <Teleport to="body">
    <div class="ma-mask" @mousedown.self="requestClose">
      <div
        class="ma-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="AI 多角度"
        @mousedown.stop
        @click.stop
        @wheel.stop
      >
        <header class="ma-bar">
          <div class="ma-bar-title">
            <span class="ma-bar-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.3-2h5.2l1.3 2h1.6A2.5 2.5 0 0 1 20 8.5v8A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5z" />
                <circle cx="12" cy="12.4" r="3.3" />
                <path d="M17.6 5.4a5.6 5.6 0 0 1 1.8 3.4" />
              </svg>
            </span>
            <span class="ma-bar-text">
              <strong>AI 多角度</strong>
              <em>设置机位 · 生成提示词</em>
            </span>
          </div>
          <button class="ma-close" type="button" title="关闭" aria-label="关闭" @click="requestClose">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </header>

        <div class="ma-body">
          <main class="ma-layout">
            <section class="ma-panel ma-stage-panel">
              <div class="ma-panel-head">
                <div class="ma-panel-title">
                  机位预览
                  <span class="ma-sub">{{ stageSummary }}</span>
                </div>
                <div class="ma-head-actions">
                  <button class="ma-mini" :class="{ 'is-active': cameraView }" type="button" @click="toggleCameraView">
                    {{ cameraView ? "退出相机视角" : "相机视角" }}
                  </button>
                  <button class="ma-mini" type="button" @click="resetAll">重置</button>
                </div>
              </div>

              <div class="ma-stage">
                <canvas ref="canvasRef" class="ma-canvas"></canvas>
                <div class="ma-stage-bottom">
                  <div class="ma-legend">
                    <span class="ma-leg"><i class="ma-swatch ma-swatch-h"></i>水平</span>
                    <span class="ma-leg"><i class="ma-swatch ma-swatch-v"></i>俯仰</span>
                    <span class="ma-leg"><i class="ma-swatch ma-swatch-z"></i>距离</span>
                  </div>
                  <div class="ma-stage-tip">{{ stageTip }}</div>
                </div>
                <div v-if="sceneFailed" class="ma-stage-fallback">3D 预览不可用，角度参数和提示词不受影响</div>
              </div>

              <div class="ma-preset-row">
                <label class="ma-preset">
                  <span>水平</span>
                  <select :value="presetAzimuth" @change="onPresetAzimuth">
                    <option value="">自定义</option>
                    <option v-for="item in azimuthOptions" :key="item.value" :value="String(item.value)">
                      {{ item.label }}
                    </option>
                  </select>
                </label>
                <label class="ma-preset">
                  <span>垂直</span>
                  <select :value="presetElevation" @change="onPresetElevation">
                    <option value="">自定义</option>
                    <option v-for="item in elevationOptions" :key="item.value" :value="String(item.value)">
                      {{ item.label }}
                    </option>
                  </select>
                </label>
                <label class="ma-preset">
                  <span>景别</span>
                  <select :value="shotValue" @change="onPresetShot">
                    <option v-for="item in shotOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
                  </select>
                </label>
              </div>

              <div class="ma-options-row">
                <div class="ma-option-block">
                  <div class="ma-option-label">镜头</div>
                  <div class="ma-segmented">
                    <button type="button" :class="{ 'is-active': !state.wideAngle }" @click="setWideAngle(false)">标准</button>
                    <button type="button" :class="{ 'is-active': state.wideAngle }" @click="setWideAngle(true)">广角</button>
                  </div>
                </div>
                <div class="ma-option-block ma-scope-block">
                  <div class="ma-option-label">变换范围</div>
                  <div class="ma-segmented">
                    <button type="button" :class="{ 'is-active': state.angleScope === 'scene' }" @click="setScope('scene')">场景人物同转</button>
                    <button type="button" :class="{ 'is-active': state.angleScope === 'character' }" @click="setScope('character')">只转人物</button>
                  </div>
                </div>
              </div>
            </section>

            <section class="ma-panel ma-controls-panel">
              <div class="ma-panel-head">
                <div class="ma-panel-title">机位参数</div>
              </div>

              <div class="ma-slider-group">
                <div class="ma-slider-row">
                  <div class="ma-slider-label">
                    <span>水平角度</span>
                    <span class="ma-value ma-value-h">{{ Math.round(state.azimuth) }}°</span>
                  </div>
                  <input
                    class="ma-range ma-range-h"
                    type="range"
                    min="0"
                    max="360"
                    step="1"
                    :value="Math.round(state.azimuth)"
                    :style="{ '--pct': azimuthPct }"
                    @input="onAzimuthInput"
                  />
                  <div class="ma-slider-meta"><span>0° 正面</span><span>90° 右侧</span><span>180° 背面</span><span>270° 左侧</span></div>
                </div>
                <div class="ma-slider-row">
                  <div class="ma-slider-label">
                    <span>俯仰角度</span>
                    <span class="ma-value ma-value-v">{{ Math.round(state.elevation) }}°</span>
                  </div>
                  <input
                    class="ma-range ma-range-v"
                    type="range"
                    min="-30"
                    max="60"
                    step="1"
                    :value="Math.round(state.elevation)"
                    :style="{ '--pct': elevationPct }"
                    @input="onElevationInput"
                  />
                  <div class="ma-slider-meta"><span>-30° 仰拍</span><span>0° 平视</span><span>30°</span><span>60° 俯拍</span></div>
                </div>
                <div class="ma-slider-row">
                  <div class="ma-slider-label">
                    <span>镜头距离</span>
                    <span class="ma-value ma-value-z">{{ state.cameraDistance.toFixed(1) }}</span>
                  </div>
                  <input
                    class="ma-range ma-range-z"
                    type="range"
                    min="1"
                    max="10"
                    step="0.1"
                    :value="state.cameraDistance"
                    :style="{ '--pct': distancePct }"
                    @input="onDistanceInput"
                  />
                  <div class="ma-slider-meta"><span>1 近 / 特写</span><span>5.5</span><span>10 远 / 远景</span></div>
                </div>
              </div>

              <div class="ma-prompt-block">
                <div class="ma-prompt-head">
                  <span>最终提示词</span>
                  <span class="ma-prompt-state" :class="{ 'is-custom': !promptAuto }">
                    {{ promptAuto ? "自动生成" : "已手动编辑" }}
                  </span>
                  <button v-if="!promptAuto" class="ma-link" type="button" @click="regeneratePrompt">恢复自动</button>
                </div>
                <textarea
                  v-model="promptText"
                  class="ma-prompt-input"
                  spellcheck="false"
                  @input="onPromptInput"
                ></textarea>
              </div>

              <div class="ma-size-row">
                <span class="ma-size-label">输出尺寸</span>
                <span class="ma-size-value">{{ sizeText }}</span>
              </div>
              <div v-if="sizeWarn" class="ma-size-warn">参考图尺寸较大，生成会更慢且占用更多显存</div>

              <div class="ma-lora-row">
                <span>一致性 LoRA</span>
                <span class="ma-lora-state">{{ loraStateText }}</span>
              </div>

              <div v-if="blockedText" class="ma-blocked">{{ blockedText }}</div>

              <button class="ma-generate" type="button" :disabled="generateDisabled" @click="onSubmit">
                <span v-if="submitting" class="ma-spinner" aria-hidden="true"></span>
                <span>{{ submitting ? "正在提交…" : "生成多角度图片" }}</span>
              </button>
            </section>
          </main>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import OrbitScene from "./OrbitScene.js";
import {
  ANGLE_DEFAULTS,
  AZIMUTH_PRESETS,
  ELEVATION_PRESETS,
  LORA_STRENGTH,
  SHOT_PRESETS,
  buildPromptForState,
  buildStageSummary,
  clamp,
  currentShotValue,
  fitToPixels,
  horizontalInfo,
  randomSeed,
  verticalInfo,
} from "./anglePrompt.js";

const props = defineProps({
  ctx: { type: Object, required: true },
  nodeId: { type: String, default: "" },
  label: { type: String, default: "" },
  media: { type: Object, default: null },
});

const emit = defineEmits(["close"]);

const WORKFLOW_REF = "plugin:ai-multi-angle:default";

// ------------------------------------------------------------------ 状态
const state = reactive({ ...ANGLE_DEFAULTS });
const promptAuto = ref(true);
const promptText = ref("");
const cameraView = ref(false);
const submitting = ref(false);
const sceneFailed = ref(false);
const stageTip = ref("拖动手柄或画面调整机位 · 滚轮改距离");
const imageSize = reactive({ width: 0, height: 0 });
const fieldsReady = ref(false);
const fieldError = ref("");
const workflowDisabled = ref(false);
const missingCount = ref(0);
// 工作流里 430.resolution 的当前值（像素预算）；0 表示按参考图原尺寸直出
const targetEdge = ref(1024);

const canvasRef = ref(null);
let scene = null;
let overlayToken = null;

const stageSummary = computed(() => buildStageSummary(state));

const azimuthOptions = computed(() =>
  AZIMUTH_PRESETS.map((value) => ({ value, label: `${value}° · ${horizontalInfo(value).zh}` }))
);
const elevationOptions = computed(() =>
  ELEVATION_PRESETS.map((value) => ({ value, label: `${value}° · ${verticalInfo(value).zh}` }))
);
const shotOptions = computed(() => SHOT_PRESETS.map((item) => ({ value: item.value, label: item.label })));

const presetAzimuth = computed(() => (AZIMUTH_PRESETS.includes(Math.round(state.azimuth)) ? String(Math.round(state.azimuth)) : ""));
const presetElevation = computed(() =>
  ELEVATION_PRESETS.includes(Math.round(state.elevation)) ? String(Math.round(state.elevation)) : ""
);
const shotValue = computed(() => currentShotValue(state));

// 滑块的已填充进度（CSS 里用 --pct 画那条彩色轨迹）
function pctOf(value, min, max) {
  if (max <= min) return "0%";
  return `${clamp(((Number(value) - min) / (max - min)) * 100, 0, 100).toFixed(1)}%`;
}

const azimuthPct = computed(() => pctOf(Math.round(state.azimuth), 0, 360));
const elevationPct = computed(() => pctOf(Math.round(state.elevation), -30, 60));
const distancePct = computed(() => pctOf(state.cameraDistance, 1, 10));

const currentRef = computed(() => props.media?.masked?.ref || props.media?.ref || null);

const sizeText = computed(() => {
  const fit = fitToPixels(imageSize.width, imageSize.height, targetEdge.value);
  if (!fit) return targetEdge.value ? `约 ${targetEdge.value}² 像素以内（32 对齐）` : "跟随参考图（32 对齐）";
  const edge = fit.edge;
  const suffix = edge ? `约 ${edge}² 像素，32 对齐` : "跟随参考图，32 对齐";
  return `约 ${fit.width} × ${fit.height} px（${suffix}）`;
});

// 只在真的会顶到显存上限时提示：resolution 填 0（按原图直出）或超过 1.5 MP
const sizeWarn = computed(() => targetEdge.value <= 0 || targetEdge.value > 1536);

const loraStateText = computed(() => `0.48 · ${state.angleScope === "character" ? "已关闭" : "已启用"}`);

const blockedText = computed(() => {
  if (workflowDisabled.value) return "该工作流已在设置中停用，请先启用";
  if (fieldError.value) return fieldError.value;
  if (missingCount.value > 0) return `该工作流缺少 ${missingCount.value} 个模型，请到「画布设置 → 工作流与模型」中配置`;
  return "";
});

const generateDisabled = computed(
  () => submitting.value || !currentRef.value?.filename || !fieldsReady.value || workflowDisabled.value
);

// ------------------------------------------------------------------ 机位同步
function syncScene() {
  if (scene && !scene.failed) {
    scene.setState({ azimuth: state.azimuth, elevation: state.elevation, cameraDistance: state.cameraDistance });
  }
}

function applyCameraChange() {
  syncScene();
  regeneratePrompt();
}

function regeneratePrompt() {
  promptAuto.value = true;
  promptText.value = buildPromptForState(state);
}

function onAzimuthInput(event) {
  state.azimuth = Number(event.target.value);
  applyCameraChange();
}

function onElevationInput(event) {
  state.elevation = Number(event.target.value);
  applyCameraChange();
}

function onDistanceInput(event) {
  state.cameraDistance = Number(event.target.value);
  applyCameraChange();
}

function onPresetAzimuth(event) {
  if (event.target.value === "") return;
  state.azimuth = Number(event.target.value);
  applyCameraChange();
}

function onPresetElevation(event) {
  if (event.target.value === "") return;
  state.elevation = Number(event.target.value);
  applyCameraChange();
}

function onPresetShot(event) {
  const shot = SHOT_PRESETS.find((item) => item.value === event.target.value);
  if (!shot) return;
  state.cameraDistance = shot.cameraDistance;
  applyCameraChange();
}

function setWideAngle(flag) {
  state.wideAngle = Boolean(flag);
  applyCameraChange();
}

// 变换范围只影响 LoRA，不碰提示词：手动编辑过就保留手动内容
function setScope(scope) {
  state.angleScope = scope === "character" ? "character" : "scene";
}

function onPromptInput() {
  promptAuto.value = false;
}

function toggleCameraView() {
  cameraView.value = !cameraView.value;
  if (scene && !scene.failed) scene.setCameraView(cameraView.value);
  stageTip.value = cameraView.value
    ? "相机视角下拖动画面调整机位 · 滚轮改距离"
    : "拖动手柄或画面调整机位 · 滚轮改距离";
}

function onSceneChange({ azimuth, elevation, zoom }) {
  state.azimuth = azimuth;
  state.elevation = elevation;
  state.cameraDistance = Math.round(clamp(10 - zoom, 1, 10) * 10) / 10;
  regeneratePrompt();
}

function resetAll() {
  Object.assign(state, ANGLE_DEFAULTS);
  cameraView.value = false;
  if (scene && !scene.failed) scene.setCameraView(false);
  stageTip.value = "拖动手柄或画面调整机位 · 滚轮改距离";
  applyCameraChange();
}

// ------------------------------------------------------------------ 前置校验
async function loadWorkflowState() {
  try {
    const catalog = props.ctx.workflows.getCatalog();
    const entry = Array.isArray(catalog?.workflows)
      ? catalog.workflows.find((item) => item.id === WORKFLOW_REF)
      : null;
    if (entry && entry.enabled === false) workflowDisabled.value = true;
    if (entry && Number(entry.missingCount) > 0) missingCount.value = Number(entry.missingCount);
  } catch (err) {
    console.warn("[ai-multi-angle] 工作流目录读取失败", err);
  }

  try {
    const info = await props.ctx.workflows.getFields(WORKFLOW_REF);
    const fields = Array.isArray(info?.fields) ? info.fields : [];
    const slotIds = (Array.isArray(info?.imageSlots) ? info.imageSlots : []).map((slot) => String(slot.nodeId));
    const hasRefSlot = fields.some(
      (field) =>
        String(field.type) === "image" &&
        String(field.key) === "image" &&
        (!slotIds.length || slotIds.includes(String(field.nodeId)))
    );
    if (!hasRefSlot) {
      fieldError.value = "该工作流未启用图像槽位，请到工作流配置里勾选 LoadImage 的 image 字段";
      return;
    }
    // 输出尺寸跟着工作流里的 resolution 走，弹窗只负责按同一套规则把最终像素算给用户看
    const resField = fields.find(
      (field) => String(field.nodeId) === "430" && String(field.key) === "resolution"
    );
    if (resField) {
      const parsed = Number(resField.default);
      targetEdge.value = Number.isFinite(parsed) && parsed >= 0 ? parsed : 1024;
    }
    fieldsReady.value = true;
  } catch (err) {
    fieldError.value = "工作流字段加载失败，请稍后重试";
    props.ctx.ui.toast.error((err && err.message) || "工作流字段加载失败");
  }
}

function loadImageSize() {
  const url = props.media?.url;
  if (!url) return;
  const image = new Image();
  image.onload = () => {
    imageSize.width = image.naturalWidth || 0;
    imageSize.height = image.naturalHeight || 0;
  };
  image.onerror = () => {
    imageSize.width = 0;
    imageSize.height = 0;
  };
  image.src = url;
}

// ------------------------------------------------------------------ 提交
function requestClose() {
  if (submitting.value) return;
  emit("close");
}

async function onSubmit() {
  if (submitting.value) return;
  const prompt = String(promptText.value || "").trim();
  if (!prompt) {
    props.ctx.ui.toast.error("提示词不能为空");
    return;
  }
  const ref0 = currentRef.value;
  if (!ref0?.filename) {
    props.ctx.ui.toast.error("当前没有可用的参考图");
    return;
  }

  submitting.value = true;
  let childId = "";
  try {
    const params = {
      "427": { value: prompt },
      "456": { noise_seed: randomSeed() },
    };
    // 只转人物：清空 LoRA 行，后端会移掉 lora_N；场景同转沿用工作流默认 0.48
    if (state.angleScope === "character") {
      params["529"] = { "➕ Add Lora": "[]" };
    }

    childId = props.ctx.canvas.spawnChildNode(props.nodeId) || "";
    if (!childId) throw new Error("无法创建下游节点");

    const result = await props.ctx.canvas.submitExecution({
      workflow: WORKFLOW_REF,
      params,
      imageRefs: [
        {
          filename: ref0.filename,
          subfolder: ref0.subfolder || "",
          type: ref0.type || "output",
        },
      ],
    });
    if (!result || !result.promptId) throw new Error("提交失败");

    props.ctx.canvas.trackPrompt(childId, result.promptId, 0, result.previewNodes || []);
    for (const text of result.warnings || []) props.ctx.ui.toast.info(text, 2500);
    props.ctx.ui.toast("已提交 AI 多角度任务");
    submitting.value = false;
    emit("close");
  } catch (err) {
    if (childId) {
      try {
        props.ctx.canvas.clearWaiting(childId);
        props.ctx.canvas.clearUploading(childId);
        props.ctx.canvas.removeNodes([childId]);
      } catch (cleanupError) {
        console.warn("[ai-multi-angle] 清理派生节点失败", cleanupError);
      }
      const node = props.ctx.canvas.findNode(props.nodeId);
      if (node && node.data && node.data.childId === childId) node.data.childId = "";
    }
    submitting.value = false;
    props.ctx.ui.toast.error((err && err.message) || "提交失败");
  }
}

// ------------------------------------------------------------------ 生命周期
function onKeyDown(event) {
  if (event.key !== "Escape") return;
  if (!props.ctx.ui.isTopOverlay(overlayToken)) return;
  event.preventDefault();
  event.stopPropagation();
  requestClose();
}

onMounted(() => {
  overlayToken = props.ctx.ui.pushOverlay({ type: "ai-multi-angle-dialog" });
  window.addEventListener("keydown", onKeyDown, true);

  regeneratePrompt();
  loadImageSize();
  loadWorkflowState();

  if (canvasRef.value) {
    try {
      scene = new OrbitScene(canvasRef.value, { onChange: onSceneChange });
      if (scene.failed) {
        sceneFailed.value = true;
        scene = null;
      } else {
        scene.setState({ azimuth: state.azimuth, elevation: state.elevation, cameraDistance: state.cameraDistance });
        if (props.media?.url) scene.loadPhoto(props.media.url);
      }
    } catch (err) {
      console.warn("[ai-multi-angle] 3D 场景初始化失败", err);
      sceneFailed.value = true;
      scene = null;
    }
  }
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeyDown, true);
  if (overlayToken) {
    props.ctx.ui.popOverlay(overlayToken);
    overlayToken = null;
  }
  if (scene) {
    scene.dispose();
    scene = null;
  }
});

// 素材换了（比如遮罩开关切换）就重新量尺寸
watch(
  () => props.media?.url,
  (url) => {
    if (!url) return;
    loadImageSize();
    if (scene && !scene.failed) scene.loadPhoto(url);
  }
);
</script>

<style scoped>
.ma-mask {
  position: fixed;
  inset: 0;
  z-index: 5000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: var(--c-backdrop, rgba(0, 0, 0, 0.6));
}

.ma-dialog {
  width: min(1040px, 100%);
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  border-radius: 14px;
  border: 1px solid var(--c-line);
  background: var(--c-surface);
  color: var(--c-text);
  box-shadow: 0 28px 80px var(--c-shadow, rgba(0, 0, 0, 0.5));
  overflow: hidden;
}

.ma-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px 10px 14px;
  border-bottom: 1px solid var(--c-line);
  background: var(--c-surface-2);
  flex: none;
}

.ma-bar-title {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.ma-bar-icon {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  color: var(--c-accent);
  background: var(--c-accent-weak);
  flex: none;
}

.ma-bar-text {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
  min-width: 0;
}

.ma-bar-text strong {
  font-size: 14px;
  font-weight: 650;
}

.ma-bar-text em {
  font-style: normal;
  font-size: 11px;
  color: var(--c-muted);
}

.ma-close {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--c-muted);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}

.ma-close:hover {
  background: var(--c-danger-soft, var(--c-hover));
  border-color: var(--c-danger-line, var(--c-line));
  color: var(--c-danger);
}

.ma-body {
  padding: 12px;
  overflow: auto;
  background: var(--c-bg);
}

.ma-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(340px, 0.9fr);
  gap: 12px;
  align-items: stretch;
}

.ma-panel {
  min-width: 0;
  padding: 12px 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--c-line);
  background: var(--c-surface);
}

.ma-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 26px;
  margin-bottom: 10px;
}

.ma-panel-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13px;
  font-weight: 650;
  min-width: 0;
}

.ma-sub {
  font-size: 11.5px;
  font-weight: 400;
  color: var(--c-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.ma-head-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}

.ma-mini {
  height: 26px;
  padding: 0 10px;
  border-radius: 7px;
  border: 1px solid var(--c-line);
  background: var(--c-surface-3);
  color: var(--c-text);
  font-size: 11.5px;
  cursor: pointer;
  white-space: nowrap;
  transition: border-color 0.15s, background 0.15s, color 0.15s;
}

.ma-mini:hover {
  border-color: var(--c-border-strong);
  background: var(--c-hover);
}

.ma-mini.is-active {
  border-color: var(--c-accent);
  background: var(--c-accent-weak);
  color: var(--c-accent);
}

.ma-stage {
  position: relative;
  height: clamp(320px, 40vh, 440px);
  border-radius: 10px;
  border: 1px solid var(--c-line);
  background:
    radial-gradient(680px 380px at 50% 42%, var(--c-surface-3) 0%, var(--c-surface-2) 62%, var(--c-inset) 100%);
  overflow: hidden;
  touch-action: none;
}

.ma-canvas {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
  cursor: grab;
}

.ma-canvas:active {
  cursor: grabbing;
}

.ma-stage-bottom {
  position: absolute;
  inset: auto 9px 8px 9px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  pointer-events: none;
}

.ma-legend {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 3px 8px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--c-surface) 78%, transparent);
  border: 1px solid var(--c-line);
  backdrop-filter: blur(6px);
}

.ma-leg {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10.5px;
  color: var(--c-muted);
}

.ma-swatch {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  display: inline-block;
}

.ma-swatch-h {
  background: var(--c-accent);
}

.ma-swatch-v {
  background: color-mix(in srgb, var(--c-accent) 45%, #22b8cf);
}

.ma-swatch-z {
  background: var(--c-danger);
}

.ma-stage-tip {
  font-size: 10.5px;
  color: var(--c-muted-2, var(--c-muted));
  text-align: right;
}

.ma-stage-fallback {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 20px;
  text-align: center;
  font-size: 12px;
  color: var(--c-muted);
  background: color-mix(in srgb, var(--c-surface) 88%, transparent);
}

.ma-preset-row {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 10px;
}

.ma-preset {
  display: flex;
  align-items: center;
  gap: 7px;
  height: 32px;
  padding: 0 8px 0 10px;
  border-radius: 8px;
  border: 1px solid var(--c-line);
  background: var(--c-surface-2);
  min-width: 0;
}

.ma-preset > span {
  font-size: 11px;
  color: var(--c-muted);
  flex: none;
}

.ma-preset select {
  flex: 1;
  min-width: 0;
  height: 24px;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--c-text);
  font-size: 11.5px;
  cursor: pointer;
}

.ma-preset select option {
  background: var(--c-surface);
  color: var(--c-text);
}

.ma-options-row {
  display: grid;
  grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.18fr);
  gap: 12px;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--c-line);
}

.ma-option-block {
  min-width: 0;
}

.ma-option-label {
  font-size: 11px;
  color: var(--c-muted);
  margin-bottom: 6px;
}

.ma-segmented {
  display: flex;
  gap: 3px;
  padding: 3px;
  border-radius: 9px;
  border: 1px solid var(--c-line);
  background: var(--c-inset);
}

.ma-segmented button {
  flex: 1;
  min-width: 0;
  height: 27px;
  padding: 0 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--c-muted);
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s, color 0.15s;
}

.ma-segmented button:hover {
  color: var(--c-text);
}

.ma-segmented button.is-active {
  background: var(--c-accent-weak);
  color: var(--c-accent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c-accent) 32%, transparent);
}

.ma-controls-panel {
  display: flex;
  flex-direction: column;
}

.ma-slider-group {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-bottom: 12px;
}

.ma-slider-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ma-slider-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--c-text);
}

.ma-value {
  font-family: "Cascadia Code", Consolas, monospace;
  font-size: 12px;
  font-weight: 600;
  min-width: 48px;
  height: 20px;
  line-height: 20px;
  text-align: center;
  border-radius: 5px;
  background: var(--c-surface-2);
}

.ma-value-h {
  color: var(--c-accent);
}

.ma-value-v {
  color: color-mix(in srgb, var(--c-accent) 45%, #22b8cf);
}

.ma-value-z {
  color: var(--c-danger);
}

.ma-range {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  margin: 4px 0;
  border-radius: 99px;
  outline: none;
  cursor: pointer;
  background: linear-gradient(
    90deg,
    var(--ma-axis, var(--c-accent)) 0%,
    var(--ma-axis, var(--c-accent)) var(--pct, 50%),
    color-mix(in srgb, var(--c-text) 16%, transparent) var(--pct, 50%),
    color-mix(in srgb, var(--c-text) 16%, transparent) 100%
  );
}

.ma-range-h {
  --ma-axis: var(--c-accent);
}

.ma-range-v {
  --ma-axis: color-mix(in srgb, var(--c-accent) 45%, #22b8cf);
}

.ma-range-z {
  --ma-axis: var(--c-danger);
}

.ma-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 13px;
  height: 13px;
  border-radius: 50%;
  background: var(--c-surface);
  border: 3px solid var(--ma-axis, var(--c-accent));
  box-shadow: 0 0 0 2px var(--c-shadow, rgba(0, 0, 0, 0.28));
}

.ma-range::-moz-range-thumb {
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: var(--c-surface);
  border: 3px solid var(--ma-axis, var(--c-accent));
}

.ma-slider-meta {
  display: flex;
  justify-content: space-between;
  padding: 0 1px;
  font-size: 10px;
  color: var(--c-muted-2, var(--c-muted));
}

.ma-prompt-block {
  display: flex;
  flex-direction: column;
  min-height: 0;
  margin-bottom: 10px;
}

.ma-prompt-head {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 6px;
  font-size: 11px;
  color: var(--c-muted);
}

.ma-prompt-state {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 99px;
  color: var(--c-accent);
  background: var(--c-accent-weak);
  border: 1px solid color-mix(in srgb, var(--c-accent) 22%, transparent);
}

.ma-prompt-state.is-custom {
  color: var(--c-danger);
  background: color-mix(in srgb, var(--c-danger) 12%, transparent);
  border-color: color-mix(in srgb, var(--c-danger) 26%, transparent);
}

.ma-link {
  margin-left: auto;
  border: 0;
  background: none;
  padding: 0;
  font-size: 10.5px;
  color: var(--c-accent);
  cursor: pointer;
}

.ma-link:hover {
  text-decoration: underline;
}

.ma-prompt-input {
  width: 100%;
  flex: 1;
  min-height: 150px;
  resize: vertical;
  padding: 9px 10px;
  border-radius: 9px;
  border: 1px solid var(--c-line);
  background: var(--c-input-bg);
  color: var(--c-text);
  font-size: 11.5px;
  line-height: 1.7;
  outline: none;
}

.ma-prompt-input:focus {
  border-color: color-mix(in srgb, var(--c-accent) 55%, transparent);
}

.ma-size-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 9px;
  border-radius: 8px;
  border: 1px solid var(--c-line);
  background: var(--c-surface-2);
  font-size: 11px;
  margin-bottom: 8px;
}

.ma-size-label {
  color: var(--c-muted);
}

.ma-size-value {
  color: var(--c-text);
  text-align: right;
}

.ma-size-warn {
  margin: -4px 0 8px;
  font-size: 10.5px;
  color: color-mix(in srgb, var(--c-danger) 82%, var(--c-text));
}

.ma-lora-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-size: 11.5px;
  color: var(--c-text);
  padding: 2px 1px 0;
}

.ma-lora-state {
  font-family: "Cascadia Code", Consolas, monospace;
  font-size: 11px;
  color: var(--c-muted);
}

.ma-blocked {
  margin-top: 8px;
  padding: 7px 9px;
  border-radius: 8px;
  font-size: 11px;
  line-height: 1.5;
  color: var(--c-danger);
  background: color-mix(in srgb, var(--c-danger) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--c-danger) 26%, transparent);
}

.ma-generate {
  width: 100%;
  height: 38px;
  margin-top: 10px;
  border: 0;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: var(--c-accent);
  color: var(--c-on-accent);
  font-size: 13px;
  font-weight: 650;
  letter-spacing: 0.3px;
  cursor: pointer;
  transition: filter 0.15s, opacity 0.15s, transform 0.12s;
}

.ma-generate:hover:not(:disabled) {
  filter: brightness(1.06);
}

.ma-generate:active:not(:disabled) {
  transform: translateY(1px);
}

.ma-generate:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.ma-spinner {
  width: 13px;
  height: 13px;
  border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--c-on-accent) 35%, transparent);
  border-top-color: var(--c-on-accent);
  animation: ma-spin 0.8s linear infinite;
}

@keyframes ma-spin {
  to {
    transform: rotate(360deg);
  }
}

.ma-mini:focus-visible,
.ma-close:focus-visible,
.ma-segmented button:focus-visible,
.ma-link:focus-visible,
.ma-generate:focus-visible,
.ma-preset select:focus-visible,
.ma-range:focus-visible,
.ma-prompt-input:focus-visible {
  outline: 2px solid var(--c-accent);
  outline-offset: 1px;
}

@media (max-width: 940px) {
  .ma-mask {
    padding: 12px;
    align-items: flex-start;
  }
  .ma-layout {
    grid-template-columns: 1fr;
  }
  .ma-stage {
    height: clamp(300px, 44vh, 420px);
  }
}

@media (max-width: 560px) {
  .ma-preset-row,
  .ma-options-row {
    grid-template-columns: 1fr;
  }
  .ma-stage-tip {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ma-close,
  .ma-mini,
  .ma-segmented button,
  .ma-generate {
    transition: none;
  }
}
</style>

# AI 多角度（ai-multi-angle）

无界画布的官方功能插件。拖动 3D 场景里的机位或右侧三根滑块，调整水平环绕、俯仰与镜头距离，生成无界原版中文提示词，再交给 Qwen-Image-2.1 多角度工作流重绘同一主体的新视角。

- 插件 id：`ai-multi-angle`
- 当前版本：`1.0.3`
- 客户端 API：`apiVersion 1`
- 宿主版本要求：`>= 1.14.0`

## 功能

- 图片节点顶部按钮「AI 多角度」（排在「图像放大」之后、「宫格」之前）
- 弹窗左侧是可拖拽旋转的 3D 机位场景，右侧是三根角度滑块，两者双向联动
- 预设：水平环绕（0°–315°）、俯仰（-30°–60°）、景别（近景 2.0 / 中景 5.0 / 中远景 6.5 / 远景 9.0），另有标准 / 广角镜头切换
- 提示词逐字沿用无界画布原版中文模板：`基于参考图重新生成同一主体的新视角，保持主体、颜色、材质和画面风格一致，不要只做透视变形。AI 多角度：…`；机位参数变化后立即自动重新生成并覆盖手动编辑，也可以手动改后点「恢复自动」
- 变换范围只控制一致性 LoRA，不写入提示词：「场景人物同转」启用 LoRA（强度 0.48），「只转人物」停用 LoRA；界面为只读状态行，没有手动复选框或强度滑块
- 输出尺寸跟随参考图尺寸（按 32 对齐估算显示）：`约 W × H px（跟随参考图，32 对齐）`；参考图长边超过 2048 时只给出非阻断提示
- 工作流先用 `ImageScaleToTotalPixels` 把送入文本编码器的参考图缩到 1MP，再用 `GetImageSize` + `EmptyLatentImage` 让输出 latent 尺寸跟随原参考图，避免大图直接采样导致卡死
- 一次生成 1 张，每次随机 seed；提交后派生出右侧下游子节点，走画布原有执行链路与进度提示；失败时自动清理派生节点
- 3D 场景支持当前图片（含蒙板结果）、主题适配与「相机视角」；WebGL 不可用时退化为数值控件，不影响生成

## 依赖模型

首次使用前在「设置 → 功能插件」页展开 AI 多角度插件卡片，查看并补齐下面四个槽位（模型 / LoRA 都在这里配置，「设置 → 工作流与模型」不显示插件分类）。插件自带的工作流归入「工作流配置 → 插件」，可在那里查看并编辑暴露字段。

| 槽位 | 目录 | 说明 |
| --- | --- | --- |
| Qwen-Image-2.1 扩散模型 | `diffusion_models` | `Qwen/qwen_image_2.1_turbo_int8_convrot.safetensors` |
| Qwen3-VL 文本编码器 | `text_encoders` | `qwen3vl_8b_int8_convrot.safetensors` |
| Qwen-Image VAE | `vae` | `qwen_image_2.1_vae_bf16.safetensors` |
| Qwen2.1 一致性无偏移 | `loras` | `Qwen-功能2.1/Qwen2.1 一致性无偏移_GH_V1.0.safetensors` |

工作流还需要这些自定义节点：`Power Lora Loader (rgthree)`、`TextEncodeQwenImage21`、`QwenImage21Cache`（`ImageScaleToTotalPixels`、`EmptyLatentImage`、`GetImageSize` 为 ComfyUI 内置节点）。只有模型槽位与必需节点全部齐全后，插件才允许启用。

## 安装

在应用的「设置 → 功能插件」里点「安装」，从插件目录装上即可；也可以下载 `packages/ai-multi-angle/1.0.3.zip` 后在本地上传安装。启用前请先补齐上面的模型与节点。

## 开发

```bash
npm install
npm run build     # vite 构建到 dist/，宿主运行时由 __IC_PLUGIN_RUNTIME__ 提供 vue
npm run package   # 打 zip 到 ../../packages/<id>/<version>.zip，并回填 catalog 的 sha256/size
```

- `src/index.js` 只注册节点按钮，弹窗与 three.js 通过动态 import 懒加载，不进入宿主主包
- `src/vendor/three.module.js` 是随包携带的 three 运行时，版本固定，避免宿主与插件版本漂移
- 构建产物要求：`dist/client.js`、`dist/client.css`（单文件）、`dist/chunks/*.js`

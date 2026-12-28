# AI 多角度（ai-multi-angle）

无界画布的官方功能插件。拖动 3D 场景里的机位，把水平环绕、俯仰、画面旋转三个角度换算成结构化提示词，再交给 Qwen-Image-2.1 多角度工作流重绘同一主体的新视角。

- 插件 id：`ai-multi-angle`
- 客户端 API：`apiVersion 1`
- 宿主版本要求：`>= 1.14.0`

## 功能

- 图片节点顶部按钮「AI 多角度」（排在「图像放大」之后）
- 弹窗左侧是可拖拽旋转的 3D 机位场景，右侧是三根角度滑块，两者双向联动
- 预设：机位（正面 / 侧面 / 背面等）、俯仰、旋转，一键落到常用角度
- 提示词自动生成，也可以手动改；改过之后显示「手动」，可一键恢复自动
- 提示词正文用英文写（机位摘要仍是中文）：实测中文「基于参考图重新生成…保持一致」会把模型带回复刻原图，改成 `Change the camera viewpoint…` 这类英文动词句后，135° 这类大角度才真的转过去
- 输出尺寸按工作流字段「输出像素」（默认 1024，约 1024² 像素、32 对齐、约 1376×768）换算显示；超过 1536 时给出弱化提示，8G 显存机器拉到 2MP 会让采样把进程跑崩
- 「一致性 LoRA」只读展示：人物模式启用、场景模式关闭，无需手动勾选
- 提交后新节点作为当前节点的子节点生成，走画布原有执行链路与进度提示

## 依赖模型

首次使用前需要在「设置 → 工作流与模型」里把下面四个槽位补齐（该工作流属于「插件」分类，槽位可单独覆盖）：

| 槽位 | 目录 | 说明 |
| --- | --- | --- |
| Qwen-Image-2.1 扩散模型 | `diffusion_models` | `Qwen/qwen_image_2.1_turbo_int8_convrot.safetensors` |
| Qwen3-VL 文本编码器 | `text_encoders` | `qwen3vl_8b_int8_convrot.safetensors` |
| Qwen-Image VAE | `vae` | `qwen_image_2.1_vae_bf16.safetensors` |
| Qwen2.1 一致性无偏移 | `loras` | `Qwen-功能2.1/Qwen2.1 一致性无偏移_GH_V1.0.safetensors` |

工作流还需要这些自定义节点：`Power Lora Loader (rgthree)`、`TextEncodeQwenImage21`、`QwenImage21Cache`。

## 安装

在应用的「设置 → 功能插件」里点「安装」，从插件目录装上即可；也可以下载 `packages/ai-multi-angle/1.0.2.zip` 后在本地上传安装。

## 开发

```bash
npm install
npm run build     # vite 构建到 dist/，宿主运行时由 __IC_PLUGIN_RUNTIME__ 提供 vue
npm run package   # 打 zip 到 ../../packages/<id>/<version>.zip，并回填 catalog 的 sha256/size
```

- `src/index.js` 只注册节点按钮，弹窗与 three.js 通过动态 import 懒加载，不进入宿主主包
- `src/vendor/three.module.js` 是随包携带的 three 运行时，版本固定，避免宿主与插件版本漂移
- 构建产物要求：`dist/client.js`、`dist/client.css`（单文件）、`dist/chunks/*.js`

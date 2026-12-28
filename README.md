# Infinite-Canvas-Plugin

[ComfyUI-Infinite-Canvas](https://jgit.jumpen.cn/mzw/ComfyUI-Infinite-Canvas.git) 的官方功能插件仓库。每个插件是一个独立的 zip 包，装到画布的「设置 → 功能插件」里就能给画布加按钮、加工作流。

## 插件列表

| 插件 | id | 版本 | 画布要求 | 说明 |
| --- | --- | --- | --- | --- |
| AI 多角度 | `ai-multi-angle` | 1.0.3 | `>= 1.14.0` | 3D 场景拖机位、三根滑块调角度，生成无界原版提示词交给 Qwen-Image-2.1 多角度工作流，重绘同一主体的新视角 |

## 目录结构

```
Infinite-Canvas-Plugin/
├── catalog.json                 # 插件目录：id / 版本 / icon / package / sha256 / size
├── packages/
│   └── <id>/<version>.zip       # 可直接安装的包（包根目录是 plugin.json）
├── plugins/
│   └── <id>/
│       ├── plugin.json          # 清单：id / 版本 / engines / client / contributes
│       ├── icon.png             # 设置页卡片图标
│       ├── README.md            # 插件说明（也打进包里）
│       ├── workflows/           # 自带的 API 格式工作流 + 字段定义
│       ├── src/                 # 前端源码（Vue SFC + 纯逻辑）
│       ├── dist/                # 构建产物：client.js / client.css / chunks/*
│       ├── vite.config.js
│       └── scripts/build-package.mjs
└── LICENSE
```

## 安装

在画布的「设置 → 功能插件」里：

- 官方目录里有、本机没装的插件会出现在「可从官方目录安装」，点「安装」即可
- 也可以下载 `packages/<id>/<version>.zip`，在同一个页面「上传本地 zip 安装」

## 开发

每个插件是独立的 vite 工程：

```bash
cd plugins/ai-multi-angle
npm install
npm run build     # 输出 dist/client.js、dist/client.css、dist/chunks/*
npm run package   # 打 zip 到 packages/<id>/<version>.zip，并回填 catalog.json 的 sha256/size
```

约定：

- 入口 `client.js` 导出 `id` 与 `activate(ctx)`；Vue 从 `globalThis.__IC_PLUGIN_RUNTIME__.vue` 取，不自己再打一份
- 重依赖（3D 库、弹窗组件）动态 `import()` 懒加载，不进宿主主包
- 样式合并成单个 `client.css`，颜色只用宿主主题变量 `var(--c-*)`
- `client.styles` 必须恰好是 `["client.css"]`，`client.entry` 必须是 `client.js`

`npm run package` 会把 `packages/<id>/<version>.zip` 与 `catalog.json` 一起更新（icon / package 使用相对本仓库根目录的路径，目录走 GitHub Raw 或 jsDelivr 镜像时自动跟随同一来源），提交前确认两处 sha256 与 zip 一致。

发布流程：改版本号（`plugin.json` 与 `package.json`）→ `npm run build` → `npm run package` → 把新 zip 与 `catalog.json` 一起提交。宿主这一侧的内置快照 `builtin_plugins/catalog.json` 用同一个脚本回填（`--main-catalog` 指定路径）。

## 许可证

见 [LICENSE](LICENSE)。

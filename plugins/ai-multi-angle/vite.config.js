import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { fileURLToPath, URL } from "node:url";

/**
 * 把 `import { x, y } from "vue"` 改写成从宿主全局运行时解构。
 *
 * 不打包 Vue 有两种做法：别名到 shim、或直接改写 import。SFC 编译产物会
 * import 一堆内部 helper（openBlock / createElementBlock …），shim 必须逐个
 * 静态导出才对得上，改 import 则任何 helper 都能从宿主命名空间拿到，更省心。
 */
function hostVueRuntime() {
  return {
    name: "host-vue-runtime",
    enforce: "post",
    transform(code) {
      if (!/from\s*["']vue["']/.test(code)) return null;
      const next = code.replace(/import\s*\{([^}]*)\}\s*from\s*["']vue["'];?/g, (_, names) => {
        const binds = names
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean)
          .map((part) => {
            const matched = part.match(/^(\S+)\s+as\s+(\S+)$/);
            return matched ? `${matched[1]}: ${matched[2]}` : part;
          })
          .join(", ");
        return `const { ${binds} } = globalThis.__IC_PLUGIN_RUNTIME__.vue;`;
      });
      return { code: next, map: null };
    },
  };
}

/**
 * 插件构建：产出 client.js（入口，几 KB）+ client.css（单文件）+ 懒加载 chunk。
 *
 * - vue 不进产物：import 改写为宿主的 __IC_PLUGIN_RUNTIME__.vue。
 * - three.module.js 只在动态 import 的弹窗里被引用，因此落在 chunks/ 里。
 * - base 用相对路径，插件文件通过 /infinite_canvas/api/plugins/files/<id>/ 托管。
 */
export default defineConfig({
  base: "./",
  plugins: [vue(), hostVueRuntime()],
  resolve: {
    alias: {
      // 兜底：万一还有没被正则命中的 vue 引用，也别真把 Vue 打进产物
      vue: fileURLToPath(new URL("./src/vendor/vue-shim.js", import.meta.url)),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    target: "es2020",
    lib: {
      entry: fileURLToPath(new URL("./src/index.js", import.meta.url)),
      formats: ["es"],
      fileName: () => "client.js",
    },
    rollupOptions: {
      output: {
        // 库模式默认会把动态导入内联进入口，必须显式关掉才有独立 chunk
        inlineDynamicImports: false,
        chunkFileNames: "chunks/[name]-[hash].js",
        assetFileNames: (info) => {
          const name = info.names?.[0] || info.name || "";
          return name.endsWith(".css") ? "client.css" : "assets/[name]-[hash][extname]";
        },
      },
    },
  },
});

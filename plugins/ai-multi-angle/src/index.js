/**
 * 插件入口：只有注册动作这点代码，构建后 client.js 应该只有几 KB。
 *
 * 弹窗、3D 场景、Three.js 全部靠动态 import 懒加载——用户在图片节点上
 * 第一次点「AI 多角度」时才下载那几百 KB，画布首屏不受影响。
 */
export const id = "ai-multi-angle";

export function activate(ctx) {
  ctx.registerNodeAction({
    id: "ai-multi-angle.open",
    label: "AI 多角度",
    // 45：排在「图像放大」之后、「宫格」之前
    order: 45,
    nodeTypes: ["image"],
    paths: [
      // 相机机身
      "M4 10.2A2.6 2.6 0 0 1 6.6 7.6h1.5l1.1-1.9h5.6l1.1 1.9h1.5a2.6 2.6 0 0 1 2.6 2.6v6.2a2.6 2.6 0 0 1-2.6 2.6H6.6A2.6 2.6 0 0 1 4 16.4z",
      // 镜头
      "M14.9 12.6a2.9 2.9 0 1 1-5.8 0 2.9 2.9 0 0 1 5.8 0",
      // 旋转弧 + 箭头（表达「换机位」）
      "M6.4 5.2A7.4 7.4 0 0 1 12 3.1a7.6 7.6 0 0 1 6 2.7",
      "M18.4 3.4v2.7h-2.7",
    ],
    isDisabled: ({ isImage, current, currentRef }) =>
      !isImage || !current || current.pending || !currentRef?.filename,
    async onClick(context) {
      try {
        const mod = await import("./MultiAngleDialog.vue");
        ctx.ui.openOverlay(mod.default, {
          ctx,
          nodeId: context.nodeId,
          label: context.label,
          media: context.current,
        });
      } catch (err) {
        console.error("[ai-multi-angle] 弹窗加载失败", err);
        ctx.ui.toast.error("AI 多角度加载失败，请重试");
      }
    },
  });
}

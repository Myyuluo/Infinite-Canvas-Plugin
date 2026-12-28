/**
 * 宿主 Vue 运行时的转发层。
 *
 * 插件不打包 Vue：构建时把 `vue` 别名指到这里，运行时从宿主挂的
 * globalThis.__IC_PLUGIN_RUNTIME__.vue 取同一份实例——插件组件与画布
 * 组件共享响应式系统，不会出现两份 Vue 互相认不出的情况。
 */
const runtime = (globalThis.__IC_PLUGIN_RUNTIME__ || {}).vue || {};

export const {
  ref,
  shallowRef,
  reactive,
  readonly,
  computed,
  watch,
  watchEffect,
  onMounted,
  onBeforeUnmount,
  onUnmounted,
  nextTick,
  h,
  defineComponent,
  createApp,
  provide,
  inject,
  toRef,
  toRefs,
  isRef,
  unref,
  markRaw,
  toRaw,
  createVNode,
  mergeProps,
  normalizeClass,
  normalizeStyle,
  withCtx,
  Fragment,
  Teleport,
  Transition,
  KeepAlive,
} = runtime;

export default runtime;

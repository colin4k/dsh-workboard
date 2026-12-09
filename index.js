// 插件入口（宿主半边）。
// 只做三件事：建扫描器、挂只读 HTTP 接口、起一个定时器让快照别太旧。
// 不写入任何会话事件，也不改任何配置——这是纯只读面板。
import { createHttpApi, BASE_PATH } from './lib/http.js';
import { createScanner } from './lib/scanner.js';

export const name = 'dsh-workboard';

export function apply(ctx) {
  const scanner = createScanner();
  const api = createHttpApi({ snapshot: scanner.snapshot });

  // 首次扫描要解压上百个日志、好几秒；放到定时器里异步做，别卡住宿主启动。
  ctx.effect(() => {
    const warm = setTimeout(() => {
      try {
        scanner.snapshot(true);
      } catch {
        // 失败就等面板打开时的请求再算。
      }
    }, 2_000);
    warm.unref?.();
    return () => clearTimeout(warm);
  });

  // 宿主服务要在 apply 里局部 inject 才拿得到，直接读 ctx.webServer 会抛错。
  ctx.inject(['webServer'], (scoped) => {
    const webServer = scoped.webServer;
    if (!webServer || typeof webServer.register !== 'function') return;
    ctx.effect(() => {
      const dispose = webServer.register({ kind: 'prefix', path: BASE_PATH, handler: api.handler });
      return () => {
        try {
          dispose?.();
        } catch {
          // 已经随上下文一起卸载了。
        }
      };
    });
  });

  ctx.effect(() => {
    // 20 秒缓存 + 60 秒保底刷新：页面自刷新时数据最多旧一分钟。
    const timer = setInterval(() => {
      try {
        scanner.snapshot(true);
      } catch {
        // 扫描失败保留上一份快照。
      }
    }, 60_000);
    timer.unref?.();
    return () => clearInterval(timer);
  });
}

// 插件入口（宿主半边）。
// 只做三件事：建扫描器、挂只读 HTTP 接口、启动后预热一次快照。
// 不写入任何会话事件，也不改任何配置——这是纯只读面板。
//
// 扫描全部走分片异步版（每折几个日志就让出事件循环），所以无论预热还是接口请求
// 都不会把宿主卡住几秒。
import { createHttpApi, BASE_PATH } from './lib/http.js';
import { createScanner } from './lib/scanner.js';
import { disposeSearch } from './lib/search.js';

export const name = 'dsh-workboard';

export function apply(ctx) {
  const scanner = createScanner();
  const api = createHttpApi({ snapshot: scanner.snapshotAsync });

  // 启动 5 秒后预热，避开宿主启动最忙的那一段；失败就等面板第一次请求再算。
  ctx.effect(() => {
    const warm = setTimeout(() => {
      scanner.snapshotAsync(true).catch(() => {});
    }, 5_000);
    warm.unref?.();
    return () => clearTimeout(warm);
  });

  // 搜索用的常驻 worker 池跟随插件生命周期回收。
  ctx.effect(() => () => {
    try {
      disposeSearch();
    } catch {
      // worker 已经退出。
    }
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
}

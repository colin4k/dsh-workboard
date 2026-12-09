// 只读接口。只认本机回环请求，跨站一律拒——面板展示的是全部会话的工作痕迹。
export const BASE_PATH = '/api/dsh-workboard';

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

export function createHttpApi({ snapshot }) {
  function handler(req, res) {
    const remote = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '';
    const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    if (!loopback) {
      send(res, 403, { error: '只接受本机访问' });
      return;
    }

    const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (site === 'cross-site') {
      send(res, 403, { error: '拒绝跨站请求' });
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      send(res, 405, { error: '只支持 GET' });
      return;
    }

    let path = '/';
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      path = url.pathname.startsWith(BASE_PATH) ? url.pathname.slice(BASE_PATH.length) : url.pathname;
      if (!path) path = '/';
    } catch {
      path = '/';
    }

    try {
      if (path === '/' || path === '/overview') {
        send(res, 200, snapshot(false));
        return;
      }
      if (path === '/refresh') {
        send(res, 200, snapshot(true));
        return;
      }
      send(res, 404, { error: '没有这个接口' });
    } catch (error) {
      send(res, 500, { error: (error && error.message) || String(error) });
    }
  }

  return { handler };
}

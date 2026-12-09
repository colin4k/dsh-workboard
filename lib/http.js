// 只读接口。只认本机回环请求，跨站一律拒——面板展示的是全部会话的工作痕迹。
// 三道门：remoteAddress 必须是回环、Host 必须指向本机（挡 DNS rebinding）、只允许 GET/HEAD，
// 唯一例外是 POST /diag：面板把跳转时看到的 DOM 特征回传，写进本机日志文件供排查。
import { appendFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { searchSessions } from './search.js';

export const BASE_PATH = '/api/dsh-workboard';

const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);

function send(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(body);
}

function hostName(host) {
  const lower = String(host || '').toLowerCase();
  if (!lower) return '';
  if (lower.startsWith('[')) {
    const end = lower.indexOf(']');
    return end > 0 ? lower.slice(0, end + 1) : lower;
  }
  return lower.split(':')[0];
}

export function createHttpApi({ snapshot }) {
  async function handler(req, res) {
    const remote = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '';
    if (!LOOPBACK_ADDRESSES.has(remote)) {
      send(res, 403, { error: '只接受本机访问' });
      return;
    }

    // DNS rebinding 会把浏览器里的跨站页面伪装成本机同源：remoteAddress 仍是 127.0.0.1，
    // sec-fetch-site 也是同源。只有 Host 头能露出真实来路。
    if (!LOOPBACK_HOSTS.has(hostName(req.headers.host))) {
      send(res, 403, { error: '只接受本机主机名访问' });
      return;
    }

    const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
    if (site === 'cross-site') {
      send(res, 403, { error: '拒绝跨站请求' });
      return;
    }

    let path = '/';
    let url;
    try {
      url = new URL(req.url || '/', 'http://127.0.0.1');
      path = url.pathname.startsWith(BASE_PATH) ? url.pathname.slice(BASE_PATH.length) : url.pathname;
      if (!path) path = '/';
    } catch {
      path = '/';
      url = new URL('http://127.0.0.1/');
    }

    if (req.method !== 'GET' && req.method !== 'HEAD' && !(req.method === 'POST' && path === '/diag')) {
      send(res, 405, { error: '只支持 GET' });
      return;
    }

    try {
      if (req.method === 'POST' && path === '/diag') {
        const chunks = [];
        let size = 0;
        await new Promise((resolve, reject) => {
          req.on('data', (chunk) => {
            size += chunk.length;
            if (size > 32 * 1024) {
              reject(new Error('诊断数据过大'));
              return;
            }
            chunks.push(chunk);
          });
          req.on('end', resolve);
          req.on('error', reject);
        });
        const text = Buffer.concat(chunks).toString('utf8');
        const file = join(homedir(), '.dsh', 'workboard-diag.log');
        appendFileSync(file, `${new Date().toISOString()} ${text}\n`);
        send(res, 200, { ok: true, file });
        return;
      }
      if (path === '/' || path === '/overview') {
        send(res, 200, await snapshot(false));
        return;
      }
      if (path === '/refresh') {
        send(res, 200, await snapshot(true));
        return;
      }
      if (path === '/search') {
        const query = String(url.searchParams.get('q') || '').trim();
        if (query === '') {
          send(res, 400, { error: '缺少搜索词' });
          return;
        }
        const offset = Math.max(0, Number.parseInt(url.searchParams.get('offset') || '0', 10) || 0);
        send(res, 200, await searchSessions(query, offset, 50));
        return;
      }
      send(res, 404, { error: '没有这个接口' });
    } catch (error) {
      send(res, 500, { error: (error && error.message) || String(error) });
    }
  }

  return { handler };
}

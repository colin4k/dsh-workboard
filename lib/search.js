// 会话内容搜索：在全部会话日志里找「用户发的」和「模型回的」文本。
//
// 只读、无副作用。解析与匹配都在 worker 线程池里做（zstd 解压是同步 CPU 活，
// 放主线程会把宿主卡住几秒），回传的只有命中条目。池子常驻并缓存各自处理过的文件，
// 所以第一次搜索会慢一些，之后大部分文件直接命中缓存。
import { Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { listSessionFiles } from './scanner.js';

const WORKER_URL = new URL('./search-worker.js', import.meta.url);
const PAGE = 50;

/** 常驻 worker 池：主线程按文件序轮转分发，每个线程的缓存保持稳定。 */
let pool = null;

function createPool() {
  const size = Math.max(1, Math.min(12, (availableParallelism ? availableParallelism() : 4) - 4));
  const workers = [];
  for (let index = 0; index < size; index += 1) {
    // execArgv 兜空：宿主可能带着 --input-type 之类的启动参数，worker 继承后会拒绝文件入口。
    const worker = new Worker(WORKER_URL, { execArgv: [] });
    worker.on('error', () => {});
    // 线程死掉就把整池作废：正在等待的调用会收到 exit 拒绝，下一次搜索重建池子。
    // 只处理池里还在的线程——dispose 后重建的新池不能被旧线程的退出事件误杀。
    worker.on('exit', () => {
      if (Array.isArray(pool) && pool.some((slot) => slot.worker === worker)) pool = null;
    });
    workers.push({ worker, busy: false });
  }
  return workers;
}

function request(slot, payload) {
  return new Promise((resolve, reject) => {
    const { worker } = slot;
    const onMessage = (message) => {
      cleanup();
      if (message && message.type === 'hits' && Array.isArray(message.items)) resolve(message.items);
      else reject(new Error('搜索线程返回了无法识别的结果'));
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const onExit = (code) => {
      cleanup();
      reject(new Error(`搜索线程退出：${code}`));
    };
    function cleanup() {
      worker.off('message', onMessage);
      worker.off('error', onError);
      worker.off('exit', onExit);
      worker.on('error', () => {});
    }
    worker.on('message', onMessage);
    worker.on('error', onError);
    worker.on('exit', onExit);
    worker.postMessage(payload);
  });
}

/** 主线程侧按 worker 串行排队，避免同一个线程被两个搜索同时写入。 */
async function runOnPool(files, tokens) {
  if (pool === null) pool = createPool();
  const buckets = pool.map(() => []);
  for (let index = 0; index < files.length; index += 1) buckets[index % pool.length].push(files[index]);

  const pending = pool.map(async (slot, index) => {
    if (buckets[index].length === 0) return [];
    while (slot.busy) await new Promise((resolve) => setTimeout(resolve, 20));
    slot.busy = true;
    try {
      return await request(slot, {
        type: 'search',
        tokens,
        files: buckets[index].map((meta) => ({ file: meta.file, mtimeMs: meta.mtimeMs, size: meta.size })),
      });
    } finally {
      slot.busy = false;
    }
  });
  const responses = await Promise.all(pending);
  return responses.flat();
}

export function disposeSearch() {
  if (pool === null) return;
  for (const slot of pool) slot.worker.terminate().catch(() => {});
  pool = null;
}

/**
 * 全库搜索一页结果。
 * @param {string} query 空格分词，所有词都要命中同一段消息。
 * @param {number} offset 从第几条开始（每页 50）。
 * @param {number} limit 每页条数。
 * @returns 总数与当前页条目（按时间倒序）。
 */
export async function searchSessions(query, offset = 0, limit = PAGE) {
  const tokens = [...new Set(String(query || '').toLowerCase().split(/\s+/).filter(Boolean))].slice(0, 8);
  if (tokens.length === 0) return { total: 0, offset, limit, items: [], query: '' };

  const files = listSessionFiles().sort((left, right) => right.mtimeMs - left.mtimeMs);
  const items = await runOnPool(files, tokens);

  const metaByFile = new Map(files.map((meta) => [meta.file, meta]));
  const hits = items.map((item) => {
    const meta = metaByFile.get(item.file) || {};
    return {
      sessionId: meta.sessionDir || '',
      sessionDir: meta.sessionDir || '',
      workspace: meta.workspaceDir || '',
      title: item.title,
      role: item.role,
      turn: item.turn,
      at: item.at,
      // 段落锚点：命中消息的事件序号、词在消息内的位置、消息长度，供跳转精确落点。
      seq: item.seq,
      pos: item.pos,
      textLen: item.textLen,
      snippet: item.snippet,
    };
  });

  hits.sort((left, right) => (right.at || 0) - (left.at || 0));
  const total = hits.length;
  return {
    total,
    offset,
    limit,
    query: tokens.join(' '),
    items: hits.slice(offset, offset + limit),
  };
}

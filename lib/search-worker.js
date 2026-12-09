// 搜索 Worker：在独立线程里解压、解析并匹配一批会话日志。
// 匹配放在 worker 里做，回传的只是命中结果（几十条），跨线程数据小。
// 每线程缓存自己处理过的文件（mtime+size 校验），重复搜索大部分文件直接命中。
import { parentPort } from 'node:worker_threads';
import { decodeFile } from './zstd.js';

/** 单条消息只索引前 1500 字：够用于搜索，也压住内存。 */
const MAX_TEXT = 1500;
/** 每个线程缓存的文件数上限，超出淘汰最早的。 */
const MAX_CACHE = 400;

const cache = new Map();

function extractText(blocks) {
  if (!Array.isArray(blocks)) return '';
  return blocks
    .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('\n');
}

function parseFile(file) {
  const text = decodeFile(file);
  const units = [];
  let turn = 0;
  let title = null;
  // 先按行粗筛，只对消息/轮次/标题行做 JSON.parse——会话日志里大量是 chunk 之类的大行。
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue;
    let type = null;
    if (line.includes('"user/message"')) type = 'user/message';
    else if (line.includes('"assistant/message"')) type = 'assistant/message';
    else if (line.includes('"turn/start"')) type = 'turn/start';
    else if (line.includes('"session/title"')) type = 'session/title';
    else continue;

    let event;
    try {
      event = JSON.parse(line);
    } catch {
      continue;
    }
    if (event === null || typeof event !== 'object' || event.type !== type) continue;

    if (type === 'turn/start') {
      if (event.data && Number.isInteger(event.data.turn)) turn = event.data.turn;
      continue;
    }
    if (type === 'session/title') {
      if (event.data && typeof event.data.title === 'string') title = event.data.title;
      continue;
    }
    // 锚点：seq 是该消息事件的持久序号，跳转时作为次级依据。
    const seq = Number.isInteger(event.seq) ? event.seq : null;
    if (type === 'user/message') {
      const body = extractText(event.data && event.data.content).slice(0, MAX_TEXT);
      if (body.trim() !== '') units.push({ role: 'user', turn, at: event.time, text: body, seq });
      continue;
    }
    const data = event.data || {};
    const body = extractText(data.message && data.message.content).slice(0, MAX_TEXT);
    const owner = Number.isInteger(data.turn) ? data.turn : turn;
    if (body.trim() !== '') units.push({ role: 'assistant', turn: owner, at: event.time, text: body, seq });
  }
  return { title, units };
}

function entryOf(meta) {
  const cached = cache.get(meta.file);
  if (cached !== undefined && cached.mtimeMs === meta.mtimeMs && cached.size === meta.size) {
    cache.delete(meta.file);
    cache.set(meta.file, cached);
    return cached;
  }
  let entry = { mtimeMs: meta.mtimeMs, size: meta.size, title: null, units: [] };
  try {
    entry = { ...entry, ...parseFile(meta.file) };
  } catch {
    // 读不了的文件当作空会话，不影响其他结果。
  }
  cache.set(meta.file, entry);
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  return entry;
}

function snippetOf(text, tokens) {
  const lower = text.toLowerCase();
  let pos = -1;
  for (const token of tokens) {
    const hit = lower.indexOf(token);
    if (hit >= 0 && (pos < 0 || hit < pos)) pos = hit;
  }
  if (pos < 0) pos = 0;
  const start = Math.max(0, pos - 60);
  const body = text.slice(start, start + 260);
  return {
    snippet: `${start > 0 ? '…' : ''}${body}${start + 260 < text.length ? '…' : ''}`,
    pos,
  };
}

parentPort.on('message', (message) => {
  if (message === null || typeof message !== 'object' || message.type !== 'search') return;
  const tokens = Array.isArray(message.tokens) ? message.tokens : [];
  const items = [];
  for (const meta of message.files) {
    const entry = entryOf(meta);
    for (const unit of entry.units) {
      const lower = unit.text.toLowerCase();
      if (!tokens.every((token) => lower.includes(token))) continue;
      const { snippet, pos } = snippetOf(unit.text, tokens);
      items.push({
        file: meta.file,
        title: entry.title || unit.text.slice(0, 60),
        role: unit.role,
        turn: unit.turn,
        at: unit.at,
        seq: unit.seq,
        // 段落锚点：命中词在该消息文本里的字符位置与消息总长，跳转时用来落到消息内的大致段落。
        pos,
        textLen: unit.text.length,
        snippet,
      });
    }
  }
  parentPort.postMessage({ type: 'hits', items });
});

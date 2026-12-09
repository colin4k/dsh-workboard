// 扫描「所有会话日志 + 定时任务」，折成一张只读快照。
// 会话日志在 ~/.dsh/sessions/<workspace>/<session>/session.*.jsonl.zstd。
//
// 两条硬约束：
// 1) 不阻塞宿主：解压上百个日志要好几百毫秒到几秒，每折几个文件就让出一次事件循环。
// 2) 不反复解压：按 (mtime, size, 当天) 缓存每个文件的折叠结果，没变过的会话直接复用。
import { closeSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { foldSession } from './fold.js';
import { scheduleFile, sessionsRoot } from './paths.js';
import { alignToFrame, decodeFrames } from './zstd.js';

const MAX_FILE_BYTES = 64 * 1024 * 1024;
// 大会话日志分两段读：头部拿到 session/title 与早期 todo_write，尾部拿到最近的活动。
// 单次解码控制在 ~1.5MB，避免一个 18MB 的会话逐帧解压 2.7 秒卡住宿主。
const MAX_PARSE_BYTES = 2 * 1024 * 1024;
const HEAD_BYTES = 512 * 1024;
const TAIL_BYTES = 1024 * 1024;
const CACHE_TTL_MS = 20_000;
const DEFAULT_DAYS = 7;
const DEFAULT_LIMIT = 400;
const SESSION_FILES_LIMIT = 80;
const CHUNK = 4;

function startOfToday() {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  return now.getTime();
}

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

function yieldToLoop() {
  return new Promise((resolve) => setImmediate(resolve));
}

export function listSessionFiles() {
  const root = sessionsRoot();
  const out = [];
  let workspaces = [];
  try {
    workspaces = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  } catch {
    return out;
  }

  for (const workspace of workspaces) {
    const workspaceDir = join(root, workspace.name);
    let sessions = [];
    try {
      sessions = readdirSync(workspaceDir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
    } catch {
      continue;
    }

    for (const session of sessions) {
      const sessionDir = join(workspaceDir, session.name);
      let names = [];
      try {
        names = readdirSync(sessionDir);
      } catch {
        continue;
      }
      for (const name of names) {
        if (!name.endsWith('.jsonl.zstd')) continue;
        const file = join(sessionDir, name);
        let stat = null;
        try {
          stat = statSync(file);
        } catch {
          continue;
        }
        if (!stat.isFile() || stat.size > MAX_FILE_BYTES) continue;
        out.push({
          file,
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          workspaceDir: workspace.name,
          sessionDir: session.name,
        });
      }
    }
  }

  return out;
}

function readSchedules() {
  const file = scheduleFile();
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    const tasks = raw && raw.tables && raw.tables.tasks;
    if (!tasks || typeof tasks !== 'object') return [];
    return Object.entries(tasks)
      .map(([key, row]) => {
        const record = row && row.record ? row.record : row;
        if (!record || typeof record !== 'object') return null;
        return {
          id: typeof record.id === 'string' && record.id ? record.id : key,
          title: typeof record.title === 'string' ? record.title : '(未命名任务)',
          kind: typeof record.kind === 'string' ? record.kind : '',
          active: record.active !== false,
          rrule: typeof record.rrule === 'string' ? record.rrule : '',
          updatedAt:
            typeof record.updatedAt === 'number'
              ? record.updatedAt
              : typeof record.createdAt === 'number'
                ? record.createdAt
                : 0,
          // 任务可以绑定「投递到某个既有会话」；只有这类任务能跳回会话窗口。
          sessionId:
            record.target && typeof record.target === 'object' && record.target.kind === 'session' &&
            typeof record.target.sessionId === 'string'
              ? record.target.sessionId
              : null,
        };
      })
      .filter(Boolean)
      .sort((a, b) => (b.active === a.active ? 0 : b.active ? 1 : -1) || b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

/** 把折好的会话拼成快照。同步纯函数，扫描器只负责喂数据。 */
function assemble({ days, limit, all, picked, sessions, todayStart }) {
  sessions.sort((a, b) => b.lastAt - a.lastAt);

  const workspaces = new Map();
  for (const session of sessions) {
    const key = session.cwd || session.workspace || '(未知工作区)';
    const item = workspaces.get(key) || {
      path: key,
      name: session.workspace || key,
      sessions: 0,
      active: 0,
      lastAt: 0,
    };
    item.sessions += 1;
    if (session.lastAt >= todayStart) item.active += 1;
    if (session.lastAt > item.lastAt) item.lastAt = session.lastAt;
    workspaces.set(key, item);
  }

  const todos = [];
  const goals = [];
  const jobs = [];
  const today = { userMessages: 0, assistantMessages: 0, toolCalls: 0, turns: 0, activeSessions: 0 };

  for (const session of sessions) {
    today.userMessages += session.today?.userMessages || 0;
    today.assistantMessages += session.today?.assistantMessages || 0;
    today.toolCalls += session.today?.toolCalls || 0;
    today.turns += session.today?.turns || 0;
    if (session.lastAt >= todayStart) today.activeSessions += 1;

    for (const todo of session.todos) {
      todos.push({
        sessionId: session.id,
        sessionTitle: session.title,
        workspace: session.workspace,
        content: todo.content,
        status: todo.status,
        callId: todo.callId || null,
        at: session.todosAt,
      });
    }

    if (session.goal) {
      goals.push({
        sessionId: session.id,
        sessionTitle: session.title,
        workspace: session.workspace,
        objective: session.goal.objective,
        status: session.goal.status,
        at: session.goal.at,
      });
    }

    for (const job of session.jobs) {
      if (!job.active) continue;
      jobs.push({
        id: job.id,
        sessionId: session.id,
        sessionTitle: session.title,
        kind: job.kind,
        label: job.label,
        startedAt: job.startedAt,
      });
    }
  }

  const rank = { in_progress: 0, pending: 1, completed: 2 };
  todos.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || b.at - a.at);
  goals.sort((a, b) => b.at - a.at);
  jobs.sort((a, b) => a.startedAt - b.startedAt);

  const schedules = readSchedules();

  return {
    generatedAt: new Date().toISOString(),
    scope: { days, limit, files: all.length, scanned: picked.length },
    today,
    totals: {
      sessions: sessions.length,
      workspaces: workspaces.size,
      todosTotal: todos.length,
      todosOpen: todos.filter((todo) => todo.status !== 'completed').length,
      goalsActive: goals.filter((goal) => goal.status === 'active').length,
      jobsActive: jobs.length,
      schedulesActive: schedules.filter((schedule) => schedule.active).length,
    },
    workspaces: [...workspaces.values()].sort((a, b) => b.lastAt - a.lastAt),
    sessions: sessions.slice(0, SESSION_FILES_LIMIT).map((session) => ({
      id: session.id,
      sessionDir: session.sessionDir,
      title: session.title,
      workspace: session.workspace,
      cwd: session.cwd,
      preset: session.preset,
      status: session.status,
      lastAt: session.lastAt,
      createdAt: session.createdAt,
      userMessages: session.userMessages,
      assistantMessages: session.assistantMessages,
      turns: session.turns,
      toolCalls: session.toolCalls,
      topTools: session.topTools,
      todoTotal: session.todos.length,
      todoOpen: session.todos.filter((todo) => todo.status !== 'completed').length,
      goal: session.goal ? { objective: session.goal.objective, status: session.goal.status } : null,
      jobsActive: session.jobs.filter((job) => job.active).length,
      partial: session.partial === true,
    })),
    todos: todos.slice(0, 200),
    goals: goals.slice(0, 30),
    jobs: jobs.slice(0, 60),
    schedules,
  };
}

export function createScanner() {
  const cache = new Map();
  let lastScanAt = 0;
  let lastDay = '';
  let lastSnapshot = null;
  let inflight = null;

  function resolveOptions(options) {
    return {
      days: typeof options.days === 'number' && options.days > 0 ? options.days : DEFAULT_DAYS,
      limit: typeof options.limit === 'number' && options.limit > 0 ? options.limit : DEFAULT_LIMIT,
    };
  }

  function readRange(fd, start, length) {
    const buf = Buffer.allocUnsafe(length);
    const read = readSync(fd, buf, 0, length, start);
    return buf.subarray(0, read);
  }

  function readPayload(entry) {
    if (entry.size <= MAX_PARSE_BYTES) {
      return { parts: [readFileSync(entry.file)], partial: false };
    }
    const fd = openSync(entry.file, 'r');
    try {
      const head = readRange(fd, 0, Math.min(HEAD_BYTES, entry.size));
      const tailStart = Math.max(HEAD_BYTES, entry.size - TAIL_BYTES);
      const tail = readRange(fd, tailStart, entry.size - tailStart);
      const aligned = alignToFrame(tail, 0);
      const parts = [head];
      if (aligned < tail.length) parts.push(tail.subarray(aligned));
      return { parts, partial: true };
    } finally {
      closeSync(fd);
    }
  }

  function parseFile(entry, todayStart) {
    const day = todayKey();
    const hit = cache.get(entry.file);
    if (hit && hit.mtimeMs === entry.mtimeMs && hit.size === entry.size && hit.day === day) {
      return hit.data;
    }

    let data = null;
    try {
      const { parts, partial } = readPayload(entry);
      const events = [];
      for (const part of parts) {
        for (const line of decodeFrames(part)) {
          try {
            events.push(JSON.parse(line));
          } catch {
            // 单行坏了不影响整份日志。
          }
        }
      }
      if (events.length > 0) data = foldSession(events, entry, { todayStart, partial });
    } catch {
      data = null;
    }

    if (data) cache.set(entry.file, { mtimeMs: entry.mtimeMs, size: entry.size, day, data });
    else cache.delete(entry.file);
    return data;
  }

  /** 同步扫描：只留给内部测试与「完全等不起」的调用点，面板接口走分片异步版。 */
  function scan(options = {}) {
    const { days, limit } = resolveOptions(options);
    const todayStart = startOfToday();
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;

    const all = listSessionFiles();
    const recent = all.filter((entry) => entry.mtimeMs >= cutoff).sort((a, b) => b.mtimeMs - a.mtimeMs);
    const picked = recent.slice(0, limit);
    const keep = new Set(picked.map((entry) => entry.file));
    for (const key of cache.keys()) if (!keep.has(key)) cache.delete(key);

    const sessions = [];
    for (const entry of picked) {
      const data = parseFile(entry, todayStart);
      if (data) sessions.push(data);
    }
    return assemble({ days, limit, all, picked, sessions, todayStart });
  }

  /** 分片异步扫描：每折 CHUNK 个文件让出一次事件循环，避免卡住宿主。 */
  async function scanAsync(options = {}) {
    const { days, limit } = resolveOptions(options);
    const todayStart = startOfToday();
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;

    const all = listSessionFiles();
    const recent = all.filter((entry) => entry.mtimeMs >= cutoff).sort((a, b) => b.mtimeMs - a.mtimeMs);
    const picked = recent.slice(0, limit);
    const keep = new Set(picked.map((entry) => entry.file));
    for (const key of cache.keys()) if (!keep.has(key)) cache.delete(key);

    const sessions = [];
    for (let index = 0; index < picked.length; index += 1) {
      const data = parseFile(picked[index], todayStart);
      if (data) sessions.push(data);
      if ((index + 1) % CHUNK === 0) await yieldToLoop();
    }
    return assemble({ days, limit, all, picked, sessions, todayStart });
  }

  function fresh() {
    return lastSnapshot && lastDay === todayKey() && Date.now() - lastScanAt < CACHE_TTL_MS;
  }

  function snapshotSync(force = false) {
    if (!force && fresh()) return lastSnapshot;
    const value = scan();
    lastScanAt = Date.now();
    lastDay = todayKey();
    lastSnapshot = value;
    return value;
  }

  async function snapshotAsync(force = false) {
    if (!force && fresh()) return lastSnapshot;
    if (inflight) return lastSnapshot || inflight;

    const job = scanAsync().then(
      (value) => {
        lastScanAt = Date.now();
        lastDay = todayKey();
        lastSnapshot = value;
        return value;
      },
      (error) => {
        // 扫描失败：保留上一份快照，没有就照样抛给调用方。
        if (lastSnapshot) return lastSnapshot;
        throw error;
      },
    );
    inflight = job.finally(() => {
      inflight = null;
    });

    // 有旧快照就先给旧的（stale-while-revalidate），只有首次或强制刷新才等新结果。
    if (force || !lastSnapshot) return inflight;
    return lastSnapshot;
  }

  return { snapshot: snapshotSync, snapshotAsync, scan, scanAsync };
}

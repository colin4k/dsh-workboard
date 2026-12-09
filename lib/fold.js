// 把一个会话的全部事件折成一条摘要。事件格式见 session.v4.jsonl.zstd：
// 每行一个 JSON，字段 { type, seq, time, data }。
// 折法刻意保守：只认已知事件，未知事件直接跳过——新版本加了事件也不会炸。

const APPROVAL_SOURCE = 'user-approval';

function truncate(text, max = 48) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!value) return '';
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function parseArgs(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function foldSession(events, file, options = {}) {
  const todayStart = typeof options.todayStart === 'number' ? options.todayStart : 0;
  const partial = options.partial === true;
  const today = { userMessages: 0, assistantMessages: 0, toolCalls: 0, turns: 0 };
  let meta = null;
  let title = '';
  let firstUserText = '';
  let lastAt = 0;
  let userMessages = 0;
  let assistantMessages = 0;
  let turns = 0;
  let toolCalls = 0;
  let running = false;
  let todos = null;
  let todosAt = 0;
  let goal = null;
  const tools = new Map();
  const jobs = new Map();
  let jobsDone = 0;

  for (const event of events) {
    if (!event || typeof event.type !== 'string') continue;
    const time = typeof event.time === 'number' ? event.time : 0;
    if (time > lastAt) lastAt = time;

    switch (event.type) {
      case 'session':
        if (!meta) meta = event;
        break;

      case 'session/title':
        if (event.data && typeof event.data.title === 'string') title = event.data.title;
        break;

      case 'user/message': {
        const source = event.data && event.data.source;
        const kind = source && typeof source.kind === 'string' ? source.kind : '';
        if (kind !== APPROVAL_SOURCE) {
          userMessages += 1;
          if (time >= todayStart) today.userMessages += 1;
          if (!firstUserText) {
            const content = Array.isArray(event.data?.content) ? event.data.content : [];
            const text = content.map((part) => (part && part.type === 'text' ? part.text : '')).join(' ');
            firstUserText = truncate(text, 60);
          }
        }
        break;
      }

      case 'assistant/message':
        assistantMessages += 1;
        if (time >= todayStart) today.assistantMessages += 1;
        break;

      case 'tool/call': {
        toolCalls += 1;
        if (time >= todayStart) today.toolCalls += 1;
        const name = event.data && typeof event.data.name === 'string' ? event.data.name : 'unknown';
        tools.set(name, (tools.get(name) || 0) + 1);

        if (name === 'todo_write') {
          const args = parseArgs(event.data?.arguments);
          if (args && Array.isArray(args.todos)) {
            // callId 是会话 DOM 上工具卡片的锚点（data-chat-call-id），带上它才能精确跳回原处。
            const callId = typeof event.data?.callId === 'string' ? event.data.callId : null;
            todos = args.todos
              .filter((item) => item && typeof item.content === 'string')
              .slice(0, 50)
              .map((item) => ({
                content: truncate(item.content, 200),
                status: typeof item.status === 'string' ? item.status : 'pending',
                callId,
              }));
            todosAt = time;
          }
        }

        if (name === 'create_goal') {
          const args = parseArgs(event.data?.arguments);
          if (args && typeof args.objective === 'string' && args.objective.trim()) {
            goal = { objective: truncate(args.objective, 300), status: 'active', at: time };
          }
        }

        if (name === 'update_goal') {
          const args = parseArgs(event.data?.arguments);
          if (goal && args && typeof args.action === 'string') {
            const map = {
              complete: 'completed',
              blocked: 'blocked',
              pause: 'paused',
              resume: 'active',
              edit: 'active',
            };
            goal.status = map[args.action] || goal.status;
            goal.at = time;
          }
        }
        break;
      }

      case 'turn/start':
        running = true;
        break;

      case 'turn/end':
        running = false;
        turns += 1;
        if (time >= todayStart) today.turns += 1;
        break;

      case 'job/registered': {
        const data = event.data || {};
        if (typeof data.jobId === 'string') {
          jobs.set(data.jobId, {
            id: data.jobId,
            kind: typeof data.kind === 'string' ? data.kind : 'job',
            label: truncate(data.label, 80),
            startedAt: typeof data.startedAt === 'number' ? data.startedAt : time,
            active: true,
          });
        }
        break;
      }

      case 'job/settled': {
        const data = event.data || {};
        const job = jobs.get(data.jobId);
        if (job) {
          job.active = false;
          job.settledAt = time;
          jobsDone += 1;
        }
        break;
      }

      default:
        break;
    }
  }

  // 日志里停着没结束的 turn 多半是进程被关掉的残留：只把十分钟内的算「正在跑」。
  const fresh = lastAt > 0 && Date.now() - lastAt < 10 * 60 * 1000;
  const status = running && fresh ? 'running' : 'idle';
  const cwd = meta && typeof meta.cwd === 'string' ? meta.cwd : '';
  const id = (meta && typeof meta.id === 'string' && meta.id) || file?.sessionDir || '';

  const topTools = [...tools.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([name, count]) => ({ name, count }));

  return {
    id,
    sessionDir: file?.sessionDir || '',
    cwd,
    workspace: cwd ? cwd.split('/').filter(Boolean).pop() || cwd : file?.workspaceDir || '',
    createdAt: meta && typeof meta.createdAt === 'number' ? meta.createdAt : 0,
    preset: meta && typeof meta.agentPreset === 'string' ? meta.agentPreset : '',
    title: title || firstUserText || '(未命名会话)',
    lastAt,
    status,
    userMessages,
    assistantMessages,
    turns,
    toolCalls,
    topTools,
    todos: todos || [],
    todosAt,
    goal: goal || null,
    jobs: [...jobs.values()].slice(0, 20),
    jobsDone,
    today,
    partial,
    file: file?.file || '',
  };
}

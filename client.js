// 浏览器半边：把所有会话的工作痕迹聚合成一页只读面板。
// 不是 ESM——宿主当普通脚本加载，靠 window.__ModuleLoader__.load 注册工厂。
// React 由模块系统提供，不能自己装。
window.__ModuleLoader__.load({
  id: '@local/dsh-workboard',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const NS = 'dsh-workboard';
    const API = '/api/dsh-workboard';
    const PANEL_ID = 'workboard';

    const zh = {
      panelTitle: '工作总览',
      panelSubtitle: '整个 DSH 里正在发生的事：会话、待办、目标、后台任务和定时任务。全部只读。',
      refresh: '刷新',
      refreshing: '刷新中…',
      updatedAt: '更新于',
      failed: '读取工作总览失败',
      empty: '暂时没有内容。',
      justNow: '刚刚',
      minuteUnit: '分钟前',
      hourUnit: '小时前',
      dayUnit: '天前',
      metricMessages: '今日消息',
      metricActive: '今日活跃会话',
      metricTodos: '未完成待办',
      metricGoals: '进行中目标',
      metricJobs: '后台任务',
      metricSchedules: '定时任务',
      metricWorkspaces: '工作区',
      sectionSessions: '最近会话',
      sectionSessionsHint: '按最后活动时间排，点开的那一栏只是展示，不改任何内容。',
      sectionTodos: '待办',
      sectionTodosHint: '每个会话最后一版 todo_write 的内容。',
      sectionGoals: '目标',
      sectionGoalsHint: '最近创建的目标和它们的当前状态。',
      sectionJobs: '后台任务',
      sectionJobsHint: '注册了但还没结束的任务。',
      sectionSchedules: '定时任务',
      sectionSchedulesHint: '来自宿主 schedule 存储，显示下次触发规则。',
      statusRunning: '进行中',
      statusIdle: '空闲',
      todosOpen: '条未完成',
      jobsActive: '个在跑',
      goalActive: '进行中',
      goalCompleted: '已完成',
      goalBlocked: '受阻',
      goalPaused: '已暂停',
      statusPending: '待办',
      statusInProgress: '进行中',
      statusCompleted: '已完成',
      freqDaily: '每天',
      freqWeekly: '每周',
      freqMonthly: '每月',
      scheduleActive: '启用',
      schedulePaused: '已暂停',
      scope: '扫描范围：最近 {days} 天、{scanned} 个会话（共 {files} 个日志）',
      messagesLabel: '消息',
      toolsLabel: '工具',
      partialLabel: '部分',
      clickHint: '点击打开对应会话',
      errorHint: '确认宿主插件已启用；接口地址',
      searchPlaceholder: '搜索全部会话内容（用户与助手消息）',
      searchButton: '搜索',
      searching: '搜索中…',
      searchClear: '关闭结果',
      searchSummary: '匹配 {total} 条 · 第 {page}/{pages} 页',
      searchPrev: '上一页',
      searchNext: '下一页',
      searchNoResults: '没有匹配的会话内容',
      searchRoleUser: '我',
      searchRoleAssistant: '助手',
      searchFailed: '搜索失败',
      backToPanel: '返回工作总览',
    };

    const en = {
      panelTitle: 'Work overview',
      panelSubtitle: 'Everything happening across DSH: sessions, todos, goals, background jobs and schedules. Read-only.',
      refresh: 'Refresh',
      refreshing: 'Refreshing…',
      updatedAt: 'Updated',
      failed: 'Failed to load the work overview',
      empty: 'Nothing here yet.',
      justNow: 'just now',
      minuteUnit: 'm ago',
      hourUnit: 'h ago',
      dayUnit: 'd ago',
      metricMessages: 'Messages today',
      metricActive: 'Active sessions',
      metricTodos: 'Open todos',
      metricGoals: 'Active goals',
      metricJobs: 'Background jobs',
      metricSchedules: 'Schedules',
      metricWorkspaces: 'Workspaces',
      sectionSessions: 'Recent sessions',
      sectionSessionsHint: 'Sorted by last activity. This view never changes anything.',
      sectionTodos: 'Todos',
      sectionTodosHint: 'The latest todo_write in each session.',
      sectionGoals: 'Goals',
      sectionGoalsHint: 'Recently created goals and their current state.',
      sectionJobs: 'Background jobs',
      sectionJobsHint: 'Registered and not yet settled.',
      sectionSchedules: 'Schedules',
      sectionSchedulesHint: 'From the host schedule store; shows the recurrence rule.',
      statusRunning: 'running',
      statusIdle: 'idle',
      todosOpen: 'open',
      jobsActive: 'running',
      goalActive: 'active',
      goalCompleted: 'completed',
      goalBlocked: 'blocked',
      goalPaused: 'paused',
      statusPending: 'pending',
      statusInProgress: 'in progress',
      statusCompleted: 'done',
      freqDaily: 'daily',
      freqWeekly: 'weekly',
      freqMonthly: 'monthly',
      scheduleActive: 'on',
      schedulePaused: 'paused',
      scope: 'Scope: last {days} days, {scanned} sessions ({files} logs)',
      messagesLabel: 'messages',
      toolsLabel: 'tools',
      partialLabel: 'partial',
      clickHint: 'Open the related session',
      errorHint: 'Check that the host plugin is enabled; endpoint',
      searchPlaceholder: 'Search all session content (user and assistant messages)',
      searchButton: 'Search',
      searching: 'Searching…',
      searchClear: 'Clear',
      searchSummary: '{total} matches · page {page}/{pages}',
      searchPrev: 'Previous',
      searchNext: 'Next',
      searchNoResults: 'No matching session content',
      searchRoleUser: 'Me',
      searchRoleAssistant: 'Assistant',
      searchFailed: 'Search failed',
      backToPanel: 'Back to work overview',
    };

    let localeFace = null;
    // 跳会话时面板会被卸载；搜索结果留在这里，返回面板时原样恢复。
    let lastSearch = null;

    function useLocaleRevision() {
      const subscribe = React.useCallback(
        (listener) => (localeFace ? localeFace.subscribe(listener) : () => {}),
        [],
      );
      const getSnapshot = React.useCallback(
        () => (localeFace ? localeFace.getSnapshot().revision : 0),
        [],
      );
      return React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    }

    function useBoundT(fallback) {
      const revision = useLocaleRevision();
      return React.useMemo(
        () => fallback || (localeFace ? localeFace.bind(NS) : (key) => key),
        [revision, fallback],
      );
    }

    async function request(path, query) {
      const controller = typeof AbortController === 'function' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 30_000) : null;
      const suffix = query ? `?${new URLSearchParams(query).toString()}` : '';
      try {
        const res = await fetch(API + path + suffix, {
          credentials: 'same-origin',
          cache: 'no-store',
          ...(controller ? { signal: controller.signal } : {}),
        });
        let body = null;
        try {
          body = await res.json();
        } catch {
          body = null;
        }
        if (!res.ok) throw new Error((body && body.error) || `HTTP ${res.status}`);
        return body;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    function relative(ts, t) {
      if (!ts) return '';
      const diff = Date.now() - ts;
      if (diff < 60_000) return t('justNow');
      if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} ${t('minuteUnit')}`;
      if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} ${t('hourUnit')}`;
      return `${Math.floor(diff / 86_400_000)} ${t('dayUnit')}`;
    }

    function stamp(ts) {
      if (!ts) return '';
      const date = new Date(ts);
      const pad = (n) => String(n).padStart(2, '0');
      return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    // 搜索结果里的关键词高亮：查询词按空格拆开，所有命中区间合并后包 <mark>。
    function highlightText(text, query) {
      const source = String(text || '');
      const tokens = String(query || '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
      if (tokens.length === 0 || source === '') return source;
      const lower = source.toLowerCase();
      const ranges = [];
      for (const token of tokens) {
        let from = 0;
        while (from < lower.length) {
          const at = lower.indexOf(token, from);
          if (at < 0) break;
          ranges.push([at, at + token.length]);
          from = at + token.length;
        }
      }
      if (ranges.length === 0) return source;
      ranges.sort((left, right) => left[0] - right[0]);
      const merged = [];
      for (const range of ranges) {
        const last = merged[merged.length - 1];
        if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
        else merged.push([range[0], range[1]]);
      }
      const nodes = [];
      let cursor = 0;
      for (const [start, end] of merged) {
        if (start > cursor) nodes.push(source.slice(cursor, start));
        nodes.push(h('mark', { key: `${start}-${end}`, className: 'wb-mark' }, source.slice(start, end)));
        cursor = end;
      }
      if (cursor < source.length) nodes.push(source.slice(cursor));
      return nodes;
    }

    function describeRrule(text, t) {
      const line = String(text || '')
        .split('\n')
        .find((item) => item.startsWith('RRULE:'));
      if (!line) return '';
      const rule = {};
      for (const part of line.replace('RRULE:', '').split(';')) {
        const [key, value] = part.split('=');
        if (key) rule[key] = value;
      }
      const freq = { DAILY: t('freqDaily'), WEEKLY: t('freqWeekly'), MONTHLY: t('freqMonthly') }[rule.FREQ]
        || rule.FREQ
        || '';
      const at = rule.BYHOUR
        ? `${String(rule.BYHOUR).padStart(2, '0')}:${String(rule.BYMINUTE || '0').padStart(2, '0')}`
        : '';
      return [freq, at].filter(Boolean).join(' ');
    }

    function Metric({ label, value, alert }) {
      return h(
        'div',
        { className: 'wb-metric' + (alert ? ' alert' : '') },
        h('b', null, value ?? 0),
        h('span', null, label),
      );
    }

    function StatusDot({ status }) {
      const running = status === 'running' || status === 'in_progress' || status === 'active';
      return h('span', { className: 'wb-dot' + (running ? ' on' : ''), 'aria-hidden': true });
    }

    /** 会话头部右上方的「返回工作总览」按钮：跳回面板，搜索状态由 lastSearch 恢复。 */
    function WorkboardBackButton(props) {
      const t = useBoundT(props.t);
      return h(
        'button',
        {
          className: 'wb-back',
          type: 'button',
          title: t('backToPanel'),
          onClick: () => {
            if (typeof props.goPanel === 'function') props.goPanel();
          },
        },
        t('backToPanel'),
      );
    }

    function WorkboardIcon({ size }) {
      const dim = typeof size === 'number' ? size : 18;
      return h(
        'svg',
        {
          width: dim,
          height: dim,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2.5 }),
        h('path', { d: 'M3 9h18' }),
        h('path', { d: 'M8 9v11' }),
        h('path', { d: 'M12 13h5' }),
        h('path', { d: 'M12 16.5h3' }),
      );
    }

    const GOAL_STATUS_KEY = {
      active: 'goalActive',
      completed: 'goalCompleted',
      blocked: 'goalBlocked',
      paused: 'goalPaused',
    };
    const TODO_STATUS_KEY = {
      pending: 'statusPending',
      in_progress: 'statusInProgress',
      completed: 'statusCompleted',
    };

    // 跳转高亮：描边保留到下一次跳转（或面板销毁），不自动消失——用户要看清落在哪一段。
    let flashState = null;
    function clearFlash() {
      if (!flashState) return;
      const { el, outline, outlineOffset, borderRadius } = flashState;
      flashState = null;
      if (el && el.isConnected) {
        el.style.outline = outline;
        el.style.outlineOffset = outlineOffset;
        el.style.borderRadius = borderRadius;
      }
    }

    /**
     * 会话里定位并高亮一条待办的出处：优先按 todo_write 的 callId 找宿主渲染的
     * 工具卡片（data-chat-call-id），找不到再退回按文本匹配。
     * 找到就滚到视野中央并描边，描边一直留到下一次跳转；找不到就静默放弃，跳转本身不受影响。
     */
    function locateInConversation(locate, previousRoot = null) {
      const callId = locate && typeof locate.callId === 'string' ? locate.callId : '';
      const rawNeedle = String((locate && locate.text) || '').replace(/…/g, '').trim();
      const needle = rawNeedle.slice(0, 120);
      const keyword = locate && typeof locate.keyword === 'string' ? locate.keyword.trim() : '';
      const turn = locate && Number.isInteger(locate.turn) ? locate.turn : null;
      if (!callId && !needle) return;
      const squeeze = (value) => String(value || '').replace(/\s+/g, ' ').trim();
      // 匹配档位：完整片段 → 120 字片段 → 前 40 字 → 搜索词（至少 6 字）。
      // 日志里存的是 markdown 原文，DOM 里是渲染后的文本（粗体记号、空白折叠都可能不同），
      // 所以比较时两边都折叠空白，再逐级放宽；档位只用于「找到更可信的块」，不用于放宽到任意短节点。
      // 段落锚点：搜索时记录了命中消息的 turn / 角色，跳转直接按 (turn, 角色) 找消息块。
      // 同一轮里用户消息、回复各至多一条（插入消息除外），比全文模糊匹配可靠得多。
      const anchorKind = (role) => {
        if (role === 'user') return ['user', 'steering'];
        if (role === 'assistant') return ['assistant-step'];
        return [];
      };
      const findByAnchor = (root) => {
        if (turn === null) return null;
        const kinds = anchorKind(locate && locate.role);
        if (kinds.length === 0) return null;
        let nodes = [];
        try {
          nodes = Array.from(root.querySelectorAll(`[data-chat-turn="${turn}"]`));
        } catch {
          return null;
        }
        const matched = nodes.filter((el) => kinds.includes(el.getAttribute('data-chat-flow-kind')) && !isSkipped(el));
        if (matched.length === 0) return null;
        // 优先选正文里真的包含完整片段的块；都不含时取第一条（同轮同角色通常唯一）。
        const best = matched.find((el) => squeeze(el.textContent).includes(squeeze(rawNeedle)));
        return best || matched[0];
      };
      /**
       * 块级匹配：按消息节点整体比较，容忍消息内部被拆成多个文本节点。
       * 分档优先，同一档内取最短块——避免短卡片仅凭一个搜索词就被选中而滚到别处。
       */
      const findBlock = (root) => {
        const tiers = [squeeze(rawNeedle), squeeze(needle), squeeze(rawNeedle.slice(0, 40)), squeeze(keyword)]
          .filter((tier, index, list) => tier.length >= (index === 3 ? 6 : 2) && list.indexOf(tier) === index);
        const scopes = [];
        if (turn !== null) {
          try {
            scopes.push(...root.querySelectorAll(`[data-chat-turn="${turn}"]`));
          } catch {
            /* 属性选择器异常时退回全文匹配。 */
          }
        }
        scopes.push(root);
        for (const scope of scopes) {
          // turn 范围本身就是消息节点（外层 div 同时带 data-chat-turn 和 data-chat-node-key），
          // querySelectorAll 不含自身，所以显式把 scope 并入候选。
          const blocks = [scope, ...scope.querySelectorAll('[data-chat-node-key]')]
            .filter((el) => el.matches('[data-chat-node-key]') && !isSkipped(el));
          for (const tier of tiers) {
            let best = null;
            let bestLength = Infinity;
            for (const el of blocks) {
              if (!squeeze(el.textContent).includes(tier)) continue;
              const length = (el.textContent || '').length;
              if (length < bestLength) {
                best = el;
                bestLength = length;
              }
            }
            if (best !== null) return best;
          }
        }
        return null;
      };
      /**
       * 在命中的消息块里定位命中词并临时高亮，然后平滑滚到命中词正中间。
       * 命中词跨文本节点（富文本分段）包不住时返回 false，由调用方退回整块滚动。
       */
      const highlight = (el) => {
        // 完整片段优先，搜索词只作最后兜底：否则高亮总落在关键词上，而不是命中的那句话。
        const word = [needle, rawNeedle.slice(0, 40), keyword].find(
          (value) => value !== '' && (el.textContent || '').includes(value),
        );
        if (!word) return false;
        const index = (el.textContent || '').indexOf(word);
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        let offset = 0;
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const length = (node.nodeValue || '').length;
          if (index >= offset && index + word.length <= offset + length) {
            const range = document.createRange();
            range.setStart(node, index - offset);
            range.setEnd(node, index - offset + word.length);
            const mark = document.createElement('mark');
            mark.style.cssText = 'background:rgba(240,160,32,.35);color:inherit;border-radius:2px';
            try {
              range.surroundContents(mark);
            } catch {
              return false;
            }
            mark.scrollIntoView({ block: 'center', behavior: 'smooth' });
            setTimeout(() => {
              try {
                const parent = mark.parentNode;
                if (parent !== null) {
                  parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
                  parent.normalize();
                }
              } catch {
                /* 节点已被宿主重渲染移除。 */
              }
            }, 4000);
            return true;
          }
          offset += length;
        }
        return false;
      };
      const reveal = (el) => {
        try {
          // 收起的分组用 hidden="until-found" 占位：派发 beforematch 让宿主展开，
          // 展开会改变布局，所以下一帧再滚动。
          const collapsed = [];
          for (let node = el.parentElement; node !== null; node = node.parentElement) {
            if (node.getAttribute('hidden') === 'until-found') collapsed.push(node);
            if (node.hasAttribute('data-conversation-content')) break;
          }
          for (let index = collapsed.length - 1; index >= 0; index -= 1) {
            collapsed[index].dispatchEvent(new Event('beforematch'));
          }
          const scroll = () => {
            if (highlight(el)) return;
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
          };
          if (collapsed.length > 0) requestAnimationFrame(scroll);
          else scroll();
          clearFlash();
          flashState = {
            el,
            outline: el.style.outline,
            outlineOffset: el.style.outlineOffset,
            borderRadius: el.style.borderRadius,
          };
          el.style.outline = '2px solid #f0a020';
          el.style.outlineOffset = '2px';
          el.style.borderRadius = '6px';
        } catch {
          /* 目标已卸载，跳过高亮。 */
        }
      };
      const isSkipped = (el) => !el || el.closest('style, script, textarea, input') !== null;
      const findByCallId = (root) => {
        if (!callId) return null;
        try {
          const el = root.querySelector(`[data-chat-call-id="${CSS.escape(callId)}"]`);
          return el instanceof HTMLElement && !isSkipped(el) ? el : null;
        } catch {
          return null;
        }
      };
      const findText = (root) => {
        // 最后兜底：单个文本节点里就含命中片段（消息块没有 data-chat-node-key 的视图）。
        // 同样按档位由强到弱，避免搜索词把任意小节点当成命中。
        const tiers = [squeeze(rawNeedle), squeeze(needle), squeeze(rawNeedle.slice(0, 40)), squeeze(keyword)]
          .filter((tier, index, list) => tier.length >= (index === 3 ? 6 : 2) && list.indexOf(tier) === index);
        for (const tier of tiers) {
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
            if (!squeeze(node.nodeValue).includes(tier)) continue;
            const parent = node.parentElement;
            if (!isSkipped(parent)) return parent;
          }
        }
        return null;
      };
      // 诊断：把跳转当口的 DOM 特征回传宿主写日志（本机日志文件），桌面上没法直接看渲染进程。
      const domFacts = () => {
        const content = document.querySelector('[data-conversation-content]');
        const scroll = document.querySelector('[data-conversation-scroll]');
        const nodes = content ? Array.from(content.querySelectorAll('[data-chat-turn]')) : [];
        return {
          hasContent: content !== null,
          turnCount: nodes.length,
          keyCount: content ? content.querySelectorAll('[data-chat-node-key]').length : 0,
          kinds: nodes.slice(0, 12).map((el) => `${el.getAttribute('data-chat-turn')}:${el.getAttribute('data-chat-flow-kind')}`),
          scrollTop: scroll ? scroll.scrollTop : null,
          scrollHeight: scroll ? scroll.scrollHeight : null,
        };
      };
      const reportDiag = (payload) => {
        try {
          fetch('/api/dsh-workboard/diag', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ turn: locate && locate.turn, role: locate && locate.role, needle: needle.slice(0, 80), ...payload, dom: domFacts() }),
          }).catch(() => {});
        } catch {
          /* 诊断失败不影响跳转 */
        }
      };
      // 目标轮次是否已经加载进 DOM：没加载时不能接受文本兜底命中，
      // 否则会先命中已加载的相似消息（例如引用过同一句话的另一条提问）就停住。
      const turnLoaded = (root) => {
        if (turn === null) return true;
        try {
          return root.querySelector(`[data-chat-turn="${turn}"]`) !== null;
        } catch {
          return true;
        }
      };
      let attempts = 0;
      let loads = 0;
      let switches = 0;
      // 分页加载不设次数上限：只要滚到顶部还能加载出新内容就继续，直到目标轮次出现。
      // 连续两次高度没变说明已经是最早一页，此时才停。
      let stalled = 0;
      let lastHeight = -1;
      let waits = 0;
      const tick = () => {
        attempts += 1;
        const content = document.querySelector('[data-conversation-content]');
        if (content) {
          // openSession 后旧会话的 DOM 还在：先等它换成新根再找，避免在旧会话里命中和滚动。
          if (previousRoot !== null && content === previousRoot && switches < 6) {
            switches += 1;
            setTimeout(tick, 100);
            return;
          }
          // 先按 callId 精确命中宿主渲染的工具卡片，再按段落锚点定位消息块，最后退回文本匹配。
          // 目标轮次还没加载时，只认 callId / 锚点两种精确命中；文本兜底会命中引用过同一句话的别的消息。
          const exact = findByCallId(content) || findByAnchor(content);
          const fallback = turnLoaded(content) || stalled >= 2 ? findBlock(content) || findText(content) : null;
          const hit = exact || fallback;
          if (hit) {
            reveal(hit);
            // 会话分页在跳转后还会继续向上加载更早历史，插入的内容把目标整块往下推，
            // 一次 scrollIntoView 之后视口就停在别处。这里在几秒内反复把目标粘回视口中心。
            const stuckAt = Date.now();
            const keepInView = () => {
              if (!hit.isConnected) return;
              hit.scrollIntoView({ block: 'center', behavior: 'instant' });
              if (Date.now() - stuckAt < 5000) setTimeout(keepInView, 400);
            };
            setTimeout(keepInView, 250);
            reportDiag({
              event: 'hit',
              attempts,
              hitTag: String(hit.tagName || ''),
              hitKind: hit.getAttribute('data-chat-flow-kind'),
              hitTurn: hit.getAttribute('data-chat-turn'),
              hitText: String(hit.textContent || '').slice(0, 120),
            });
            setTimeout(() => reportDiag({ event: 'settled' }), 1500);
            return;
          }
          // 长会话按页加载更早的轮次：滚到顶部触发加载，不设上限，直到目标轮次出现。
          const scroll = document.querySelector('[data-conversation-scroll]');
          if (scroll) {
            const height = scroll.scrollHeight;
            if (loads > 0 && height === lastHeight) stalled += 1;
            else stalled = 0;
            lastHeight = height;
            if (stalled < 2) {
              loads += 1;
              scroll.scrollTo({ top: 0, behavior: 'instant' });
              reportDiag({ event: 'load', loads, loadedNow: turnLoaded(content), height, stalled });
              setTimeout(tick, 700);
              return;
            }
            // 已经是最早一页仍没有目标轮次：再试一次文本兜底（日志文本与 DOM 渲染可能有出入）。
            const late = findBlock(content) || findText(content);
            if (late) {
              reveal(late);
              reportDiag({ event: 'hit-late', attempts, loads, hitTurn: late.getAttribute('data-chat-turn') });
              return;
            }
          }
        } else {
          // 会话还没渲染出来：最多等 30 秒（75 × 400ms）。
          waits += 1;
          if (waits < 75) {
            setTimeout(tick, 400);
            return;
          }
        }
        reportDiag({ event: 'miss', attempts, loads, stalled });
      };
      setTimeout(tick, 150);
    }
    function WorkboardPanel(props) {
      const t = useBoundT(props.t);
      // 条目跳回会话：uiWorkspace.openSession 是宿主的同步导航接口。
      // 带文本时在会话里尽力定位到对应片段（宿主没有逐条消息的定位 API）。
      const openSession = (sessionId, locate) => {
        if (!sessionId) return;
        try {
          const ui = props.getWorkspace ? props.getWorkspace() : null;
          if (ui && typeof ui.openSession === 'function') {
            const previousRoot = typeof document === 'undefined'
              ? null
              : document.querySelector('[data-conversation-content]');
            ui.openSession(sessionId);
            if (locate) locateInConversation(locate, previousRoot);
          }
        } catch {
          /* 已归档或已删除的会话打不开，保持面板不动。 */
        }
      };
      const linkProps = (sessionId, locate) =>
        sessionId
          ? {
            className: 'clickable',
            title: t('clickHint'),
            role: 'button',
            tabIndex: 0,
            onClick: () => openSession(sessionId, locate),
            onKeyDown: (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                openSession(sessionId, locate);
              }
            },
          }
          : {};
      const [data, setData] = React.useState(null);
      const [error, setError] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [reload, setReload] = React.useState(0);
      // 全库搜索：文本搜索由宿主侧扫描全部会话文件，结果按 50 条分页。
      const [queryText, setQueryText] = React.useState(lastSearch ? lastSearch.query : '');
      const [searching, setSearching] = React.useState(false);
      const [result, setResult] = React.useState(lastSearch ? lastSearch.result : null);
      const [searchError, setSearchError] = React.useState('');

      const runSearch = (raw, offset) => {
        const text = String(raw || '').trim();
        if (text === '') {
          lastSearch = null;
          setResult(null);
          return;
        }
        if (searching) return;
        setSearching(true);
        setSearchError('');
        request('/search', { q: text, offset: offset || 0 })
          .then((next) => {
            lastSearch = { query: text, result: next };
            setResult(next);
          })
          .catch((err) => {
            setSearchError(`${t('searchFailed')}：${(err && err.message) || err}`);
            setResult(null);
          })
          .finally(() => setSearching(false));
      };

      React.useEffect(() => {
        let alive = true;
        setBusy(true);
        request('/overview')
          .then((next) => {
            if (!alive) return;
            setData(next);
            setError('');
          })
          .catch((err) => {
            if (alive) setError(`${t('failed')}：${err.message || err}`);
          })
          .finally(() => {
            if (alive) setBusy(false);
          });
        return () => {
          alive = false;
        };
      }, [reload]);

      React.useEffect(() => {
        const timer = setInterval(() => setReload((n) => n + 1), 30_000);
        return () => clearInterval(timer);
      }, []);

      const today = data?.today || {};
      const totals = data?.totals || {};
      const sessions = data?.sessions || [];
      const todos = data?.todos || [];
      const goals = data?.goals || [];
      const jobs = data?.jobs || [];
      const schedules = data?.schedules || [];

      const sessionTitle = (id) =>
        (sessions.find((session) => session.id === id) || {}).title || id;

      function section(title, hint, children, empty, extraClass) {
        return h(
          'section',
          { className: 'wb-card' + (extraClass ? ' ' + extraClass : '') },
          h('h3', null, title),
          hint ? h('p', { className: 'wb-sub' }, hint) : null,
          empty ? h('div', { className: 'wb-empty' }, empty) : null,
          h('div', { className: 'wb-section-body' }, children),
        );
      }

      return h(
        'div',
        { className: 'wb-page', 'data-dsh-workboard-view': '' },
        h('style', null, CSS),
        h(
          'div',
          { className: 'wb-head' },
          h('div', null,
            h('h2', null, t('panelTitle')),
            h('p', null, t('panelSubtitle'))),
          h('span', { className: 'wb-spacer' }),
          data?.generatedAt ? h('span', { className: 'wb-updated' }, `${t('updatedAt')} ${stamp(Date.parse(data.generatedAt))}`) : null,
          h(
            'button',
            { className: 'wb-btn', type: 'button', disabled: busy, onClick: () => setReload((n) => n + 1) },
            busy ? t('refreshing') : t('refresh'),
          ),
        ),
        h(
          'div',
          { className: 'wb-search' },
          h('input', {
            className: 'wb-search-input',
            type: 'search',
            value: queryText,
            placeholder: t('searchPlaceholder'),
            'aria-label': t('searchPlaceholder'),
            onChange: (event) => setQueryText(event.target.value),
            onKeyDown: (event) => {
              if (event.key === 'Enter') runSearch(queryText, 0);
            },
          }),
          h(
            'button',
            { className: 'wb-search-btn', type: 'button', disabled: searching, onClick: () => runSearch(queryText, 0) },
            searching ? t('searching') : t('searchButton'),
          ),
          result
            ? h('button', {
              className: 'wb-search-btn ghost',
              type: 'button',
              onClick: () => {
                setResult(null);
                setQueryText('');
              },
            }, t('searchClear'))
            : null,
        ),
        h(
          'div',
          { className: 'wb-body' },
          error
            ? h('div', { className: 'wb-msg err' }, error, h('br'), `${t('errorHint')} ${API}/overview`)
            : null,
          searchError
            ? h('div', { className: 'wb-msg err' }, searchError)
            : null,
          result
            ? h(
              'div',
              { className: 'wb-search-results' },
              h(
                'div',
                { className: 'wb-search-meta' },
                h('span', null, t('searchSummary')
                  .replace('{total}', String(result.total))
                  .replace('{page}', String(Math.floor(result.offset / result.limit) + 1))
                  .replace('{pages}', String(Math.max(1, Math.ceil(result.total / result.limit))))),
                h('span', { className: 'wb-spacer' }),
                h('button', {
                  className: 'wb-btn',
                  type: 'button',
                  disabled: searching || result.offset <= 0,
                  onClick: () => runSearch(result.query, result.offset - result.limit),
                }, t('searchPrev')),
                h('button', {
                  className: 'wb-btn',
                  type: 'button',
                  disabled: searching || result.offset + result.limit >= result.total,
                  onClick: () => runSearch(result.query, result.offset + result.limit),
                }, t('searchNext')),
              ),
              result.items.length === 0
                ? h('div', { className: 'wb-empty' }, t('searchNoResults'))
                : h(
                  'ul',
                  { className: 'wb-list' },
                  result.items.map((item, index) => {
                    // 片段两端可能带省略号，去掉后才是会话里真实存在的文本。
                    const snippetText = String(item.snippet || '').replace(/…/g, '').trim();
                    return h(
                      'li',
                      {
                        key: `${item.sessionId}-${item.at || index}-${index}`,
                        // 锚点：turn + 角色定位消息块，seq/pos 作为次级依据，keyword 只用于高亮兜底。
                        ...linkProps(item.sessionId, {
                          text: snippetText,
                          turn: item.turn,
                          role: item.role,
                          seq: item.seq,
                          pos: item.pos,
                          textLen: item.textLen,
                          keyword: result.query,
                        }),
                      },
                      h('div', { className: 'wb-session-main' },
                        h('div', { className: 'wb-line' },
                          h('strong', null, item.title || item.sessionId),
                          h('span', { className: 'wb-pill' + (item.role === 'user' ? ' on' : '') },
                            item.role === 'user' ? t('searchRoleUser') : t('searchRoleAssistant')),
                          item.at ? h('span', { className: 'wb-search-at' }, stamp(item.at)) : null),
                        h('div', { className: 'wb-search-snippet' }, highlightText(item.snippet, result.query))),
                    );
                  }),
                ),
            )
            : null,

          h(
            'div',
            { className: 'wb-grid' },
            h(Metric, { label: t('metricMessages'), value: (today.userMessages || 0) + (today.assistantMessages || 0) }),
            h(Metric, { label: t('metricActive'), value: today.activeSessions || 0 }),
            h(Metric, { label: t('metricTodos'), value: totals.todosOpen || 0, alert: (totals.todosOpen || 0) > 0 }),
            h(Metric, { label: t('metricGoals'), value: totals.goalsActive || 0 }),
            h(Metric, { label: t('metricJobs'), value: totals.jobsActive || 0 }),
            h(Metric, { label: t('metricSchedules'), value: totals.schedulesActive || 0 }),
            h(Metric, { label: t('metricWorkspaces'), value: totals.workspaces || 0 }),
          ),

          section(
            t('sectionSessions'),
            t('sectionSessionsHint'),
            sessions.length === 0
              ? null
              : h(
                'ul',
                { className: 'wb-list' },
                sessions.slice(0, 30).map((session) =>
                  h(
                    'li',
                    { key: session.id || session.sessionDir, ...linkProps(session.id) },
                    h(StatusDot, { status: session.status }),
                    h('div', { className: 'wb-session-main' },
                      h('div', { className: 'wb-line' },
                        h('strong', null, session.title),
                        session.status === 'running'
                          ? h('span', { className: 'wb-pill on' }, t('statusRunning'))
                          : h('span', { className: 'wb-pill' }, t('statusIdle'))),
                      h('div', { className: 'wb-meta' },
                        h('span', null, session.workspace || session.cwd || ''),
                        h('span', { className: 'wb-sep' }, '·'),
                        h('span', null, relative(session.lastAt, t)),
                        session.partial ? h('span', { className: 'wb-pill' }, t('partialLabel')) : null,
                        h('span', { className: 'wb-sep' }, '·'),
                        h('span', null, `${session.userMessages + session.assistantMessages} ${t('messagesLabel')}`),
                        h('span', { className: 'wb-sep' }, '·'),
                        h('span', null, `${session.toolCalls} ${t('toolsLabel')}`),
                        session.todoOpen > 0
                          ? h('span', { className: 'wb-pill warn' }, `${session.todoOpen} ${t('todosOpen')}`)
                          : null,
                      )),
                  ),
                ),
              ),
            null,
            'wb-sec-sessions',
          ),

          h(
            'div',
            { className: 'wb-cols' },
            section(
              t('sectionTodos'),
              t('sectionTodosHint'),
              todos.length === 0
                ? null
                : h(
                  'ul',
                  { className: 'wb-list compact' },
                  todos.slice(0, 60).map((todo, index) =>
                    h(
                      'li',
                      { key: `${todo.sessionId}-${index}`, ...linkProps(todo.sessionId, { text: todo.content, callId: todo.callId }) },
                      h(StatusDot, { status: todo.status === 'completed' ? 'idle' : todo.status === 'in_progress' ? 'running' : 'todo' }),
                      h('div', { className: 'wb-session-main' },
                        h('div', { className: 'wb-line' + (todo.status === 'completed' ? ' wb-done' : '') },
                          h('span', null, todo.content)),
                        h('div', { className: 'wb-meta' },
                          h('span', { className: 'wb-pill' }, t(TODO_STATUS_KEY[todo.status] || 'statusPending')),
                          h('span', { className: 'wb-sep' }, '·'),
                          h('span', null, todo.sessionTitle || sessionTitle(todo.sessionId)))),
                    ),
                  ),
                ),
              todos.length === 0 ? t('empty') : null,
              'wb-sec-todos',
            ),
            section(
              t('sectionGoals'),
              t('sectionGoalsHint'),
              goals.length === 0
                ? null
                : h(
                  'ul',
                  { className: 'wb-list compact' },
                  goals.slice(0, 12).map((goal, index) =>
                    h(
                      'li',
                      { key: `${goal.sessionId}-${index}`, ...linkProps(goal.sessionId) },
                      h(StatusDot, { status: goal.status === 'active' ? 'running' : 'idle' }),
                      h('div', { className: 'wb-session-main' },
                        h('div', { className: 'wb-line' }, h('span', null, goal.objective)),
                        h('div', { className: 'wb-meta' },
                          h('span', { className: 'wb-pill' + (goal.status === 'active' ? ' on' : '') }, t(GOAL_STATUS_KEY[goal.status] || 'goalActive')),
                          h('span', { className: 'wb-sep' }, '·'),
                          h('span', null, goal.sessionTitle || sessionTitle(goal.sessionId)))),
                    ),
                  ),
                ),
              goals.length === 0 ? t('empty') : null,
              'wb-sec-goals',
            ),
          ),

          section(
            t('sectionJobs'),
            t('sectionJobsHint'),
            jobs.length === 0
              ? null
              : h(
                'ul',
                { className: 'wb-list compact' },
                jobs.slice(0, 20).map((job) =>
                  h(
                    'li',
                    { key: job.id },
                    h(StatusDot, { status: 'running' }),
                    h('div', { className: 'wb-session-main' },
                      h('div', { className: 'wb-line' }, h('span', null, job.label || job.kind)),
                      h('div', { className: 'wb-meta' },
                        h('span', { className: 'wb-pill' }, job.kind),
                        h('span', { className: 'wb-sep' }, '·'),
                        h('span', null, relative(job.startedAt, t)))),
                  ),
                ),
              ),
            jobs.length === 0 ? t('empty') : null,
            'wb-sec-jobs',
          ),

          section(
            t('sectionSchedules'),
            t('sectionSchedulesHint'),
            schedules.length === 0
              ? null
              : h(
                'ul',
                { className: 'wb-list compact' },
                schedules.map((schedule, index) =>
                  h(
                    'li',
                    { key: schedule.id || index, ...linkProps(schedule.sessionId) },
                    h(StatusDot, { status: schedule.active ? 'running' : 'idle' }),
                    h('div', { className: 'wb-session-main' },
                      h('div', { className: 'wb-line' }, h('span', null, schedule.title)),
                      h('div', { className: 'wb-meta' },
                        h('span', { className: 'wb-pill' + (schedule.active ? ' on' : '') }, schedule.active ? t('scheduleActive') : t('schedulePaused')),
                        h('span', { className: 'wb-sep' }, '·'),
                        h('span', null, describeRrule(schedule.rrule, t))),
                      ),
                  ),
                ),
              ),
            schedules.length === 0 ? t('empty') : null,
            'wb-sec-schedules',
          ),

          data?.scope
            ? h('p', { className: 'wb-foot' },
              t('scope')
                .replace('{days}', String(data.scope.days))
                .replace('{scanned}', String(data.scope.scanned))
                .replace('{files}', String(data.scope.files)))
            : null,
        ),
      );
    }

    const CSS = `
.wb-page { box-sizing: border-box; display: flex; flex-direction: column; width: 100%; height: 100%;
           min-width: 0; min-height: 0; background: var(--dsw-alias-bg-base, transparent); color: inherit; }
[data-platform='darwin'] .wb-page { padding-block-start: var(--dsh-frame-top-clearance, 0px); }
.wb-head { display: flex; align-items: center; gap: 12px; padding: 16px 24px 12px; flex-wrap: wrap;
           border-bottom: 1px solid var(--dsh-color-border, rgba(128,128,128,.2)); }
.wb-head h2 { margin: 0; font-size: 15px; font-weight: 600; }
.wb-head p { margin: 2px 0 0; font-size: 12px; opacity: .6; }
.wb-head .wb-spacer { margin-left: auto; }
.wb-updated { font-size: 11px; opacity: .55; }
.wb-body { flex: 1; min-height: 0; overflow: auto; padding: 18px 24px 36px;
           display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; align-items: start; }
.wb-body > .wb-grid { grid-column: 1 / -1; }
.wb-body > .wb-msg { grid-column: 1 / -1; }
.wb-sec-sessions { order: 1; grid-column: 1; }
.wb-sec-todos { order: 2; grid-column: 2; }
.wb-sec-goals { order: 3; grid-column: 1; }
.wb-sec-schedules { order: 4; grid-column: 2; }
.wb-sec-jobs { order: 5; grid-column: 1 / -1; }
@media (max-width: 720px) {
  .wb-body { grid-template-columns: minmax(0, 1fr); }
  .wb-sec-sessions, .wb-sec-todos, .wb-sec-goals, .wb-sec-schedules, .wb-sec-jobs { grid-column: 1 / -1; }
}
.wb-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 12px; }
.wb-metric { border: 1px solid var(--dsh-color-border, rgba(128,128,128,.24)); border-radius: 10px; padding: 12px 14px; }
.wb-metric b { display: block; font-size: 22px; font-weight: 600; line-height: 1.15; font-variant-numeric: tabular-nums; }
.wb-metric span { display: block; margin-top: 4px; font-size: 11px; opacity: .62; }
.wb-metric.alert b { color: var(--dsh-color-warning, #c98a2b); }
.wb-card { border: 1px solid var(--dsh-color-border, rgba(128,128,128,.24)); border-radius: 12px; padding: 14px 16px; }
.wb-card h3 { margin: 0; font-size: 13px; font-weight: 600; }
.wb-section-body { max-height: 300px; overflow-y: auto; overscroll-behavior: contain; padding-right: 4px;
                   scrollbar-width: thin; scrollbar-color: var(--dsh-color-border, rgba(128,128,128,.32)) transparent; }
.wb-section-body::-webkit-scrollbar { width: 6px; }
.wb-section-body::-webkit-scrollbar-thumb { background: var(--dsh-color-border, rgba(128,128,128,.32)); border-radius: 3px; }
.wb-section-body::-webkit-scrollbar-track { background: transparent; }
.wb-sub { margin: 4px 0 12px; font-size: 11px; opacity: .55; line-height: 1.5; }
.wb-cols { display: contents; }
.wb-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.wb-list.compact { gap: 8px; }
.wb-list li { display: flex; align-items: flex-start; gap: 9px; min-width: 0; }
.wb-list li.clickable { cursor: pointer; border-radius: 8px; margin: 0 -4px; padding: 2px 4px; }
.wb-list li.clickable:hover { background: rgba(128,128,128,.08); }
.wb-list li.clickable:focus-visible { outline: 2px solid var(--dsh-color-focus, #4c8dff); outline-offset: 1px; }
.wb-dot { flex: 0 0 auto; width: 7px; height: 7px; margin-top: 6px; border-radius: 50%;
          background: var(--dsh-color-text-secondary, #8a8a8a); opacity: .55; }
.wb-dot.on { background: #3fa45b; opacity: 1; }
.wb-session-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.wb-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; line-height: 1.45; font-size: 12.5px; }
.wb-line strong { font-weight: 600; }
.wb-done { text-decoration: line-through; opacity: .55; }
.wb-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; opacity: .62; }
.wb-sep { opacity: .5; }
.wb-pill { display: inline-flex; align-items: center; padding: 1px 7px; border-radius: 999px;
           border: 1px solid var(--dsh-color-border, rgba(128,128,128,.3)); font-size: 10.5px; line-height: 1.6; }
.wb-pill.on { color: #3fa45b; border-color: rgba(63,164,91,.45); }
.wb-pill.warn { color: #c98a2b; border-color: rgba(201,138,43,.4); }
.wb-empty { font-size: 12px; opacity: .5; padding: 4px 0; }
.wb-btn { padding: 6px 13px; font-size: 12px; border-radius: 7px; cursor: pointer; font-family: inherit;
          border: 1px solid var(--dsh-color-border, rgba(128,128,128,.35));
          background: var(--dsh-color-button-bg, transparent); color: inherit; }
.wb-btn:hover:not(:disabled) { border-color: var(--dsh-color-text-secondary, #8a8a8a); }
.wb-btn:disabled { opacity: .5; cursor: default; }
.wb-msg { font-size: 12px; line-height: 1.6; }
.wb-msg.err { color: #d05555; }
.wb-search { display: flex; align-items: center; gap: 8px; padding: 10px 24px; flex-wrap: wrap;
             border-bottom: 1px solid var(--dsh-color-border, rgba(128,128,128,.16)); }
.wb-search-input { flex: 1 1 260px; min-width: 0; box-sizing: border-box; padding: 7px 10px; font: inherit; font-size: 13px;
                   color: inherit; background: transparent; border: 1px solid var(--dsh-color-border, rgba(128,128,128,.32));
                   border-radius: 8px; outline: none; }
.wb-search-input:focus { border-color: var(--dsh-color-focus, #4c8dff); }
.wb-search-btn { padding: 7px 14px; font: inherit; font-size: 12px; cursor: pointer; color: inherit;
                 background: transparent; border: 1px solid var(--dsh-color-border, rgba(128,128,128,.32));
                 border-radius: 8px; }
.wb-search-btn:hover:not(:disabled) { background: rgba(128,128,128,.1); }
.wb-search-btn:disabled { opacity: .45; cursor: default; }
.wb-search-btn.ghost { opacity: .6; }
.wb-search-results { grid-column: 1 / -1; border: 1px solid var(--dsh-color-border, rgba(128,128,128,.24));
                     border-radius: 12px; padding: 12px 16px; display: flex; flex-direction: column; gap: 10px;
                     max-height: 420px; }
.wb-search-meta { display: flex; align-items: center; gap: 8px; font-size: 12px; opacity: .72; flex-wrap: wrap; }
.wb-search-meta .wb-spacer { margin-left: auto; }
.wb-search-meta .wb-btn { padding: 4px 10px; font-size: 12px; }
.wb-search-results .wb-list { overflow-y: auto; overscroll-behavior: contain; padding-right: 4px; }
.wb-search-at { font-size: 11px; opacity: .55; font-variant-numeric: tabular-nums; }
.wb-search-snippet { margin-top: 4px; font-size: 12px; line-height: 1.55; opacity: .82; word-break: break-word; }
.wb-mark { background: rgba(255, 200, 60, .38); color: inherit; border-radius: 2px; padding: 0 1px; }
.wb-back { flex: 0 0 auto; border: 1px solid var(--dsh-color-border, rgba(128,128,128,.3)); background: transparent; color: inherit; font: inherit; font-size: 12px; line-height: 1.4; border-radius: 6px; padding: 3px 10px; cursor: pointer; }
.wb-back:hover { opacity: .78; }
.wb-foot { order: 6; grid-column: 1 / -1; margin: 4px 0 0; font-size: 11px; opacity: .45; }
`;

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        localeFace = ctx.locale || null;
        if (localeFace !== null) {
          // 注册放进 effect 体：cordis 会立即执行 effect 体并保管它返回的清理函数，
          // 插件卸载/热重载时字典随之清掉。effect 体里直接调用 dispose 会当场删掉字典。
          const registerLocale = () => {
            try {
              return localeFace.register(NS, { zh, en });
            } catch (error) {
              // 页面热重载（HMR）时 apply 可能再次执行，字典已存在就复用。
              const message = error instanceof Error ? error.message : String(error);
              if (!message.includes('already has locale')) throw error;
              return () => {};
            }
          };
          if (typeof ctx.effect === 'function') ctx.effect(registerLocale);
          else registerLocale();
        }

        // 侧边栏图标和中间整页必须用同一个 id：宿主点图标时拿的是 sidebar.panellist 的 id。
        ctx.slots.inject('main', () =>
          ctx.slots.inject('sidebar.panellist', () => {
            const stopMain = ctx.slots.register(
              {
                name: 'main',
                key: PANEL_ID,
                inject: () => ({
                  getLayout: () => ctx.get('layout') ?? null,
                  getWorkspace: () => ctx.get('uiWorkspace') ?? null,
                }),
              },
              WorkboardPanel,
            );
            const stopIcon = ctx.slots.register(
              {
                name: 'sidebar.panellist',
                id: PANEL_ID,
                order: 41,
                label: () => (localeFace ? localeFace.bind(NS)('panelTitle') : '工作总览'),
                locale: NS,
              },
              WorkboardIcon,
            );
            return () => {
              stopMain();
              stopIcon();
              clearFlash();
            };
          }),
        );

        // 会话头部：提供「返回工作总览」按钮，切回中央面板用 layout.selectPanel。
        ctx.slots.inject('conversation.session.header.actions', () =>
          ctx.slots.register(
            {
              name: 'conversation.session.header.actions',
              id: 'workboard-back',
              order: 80,
              locale: NS,
              inject: () => ({
                goPanel: () => {
                  const layout = ctx.get('layout');
                  if (layout && typeof layout.selectPanel === 'function') layout.selectPanel(PANEL_ID);
                },
              }),
            },
            WorkboardBackButton,
          ),
        );
      },
    };
  },
});

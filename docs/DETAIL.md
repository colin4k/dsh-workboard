# 工作总览（dsh-workboard）

把整个 DSH 的工作痕迹聚合成一页只读面板：最近会话、会话里的待办、目标、后台任务、定时任务，以及今天的活跃度。

## 它读什么

| 数据 | 来源 | 说明 |
| --- | --- | --- |
| 会话 | `~/.dsh/sessions/<工作区>/<会话>/session.*.jsonl.zstd` | 逐帧解 zstd，按事件折叠成摘要 |
| 待办 | 会话事件里的 `tool/call`（`todo_write`） | 每个会话取最后一版 |
| 目标 | 会话事件里的 `create_goal` / `update_goal` | 状态取最后一次动作 |
| 后台任务 | 会话事件里的 `job/registered` / `job/settled` | 只列还没结束的 |
| 定时任务 | `~/.dsh/storages/schedule.json` | 标题、启用状态、重复规则 |

只读：接口只有 `GET`，每次请求都做回环与同站校验（拒绝 `cross-site`）。插件不写会话、不改配置、不联网。

## 接口

- `GET /api/dsh-workboard/overview` — 完整快照（20 秒缓存）
- `GET /api/dsh-workboard/refresh` — 强制重算
- `GET /api/dsh-workboard/search?q=<词>&offset=<0|50|100…>` — 全库搜索，每页 50 条

## 搜索

- 扫描全部会话日志里 `user/message` 与 `assistant/message` 的文本块，按 `q` 做不区分大小写的子串匹配，多词按 AND。
- 结果按时间倒序分页（每页 50 条），返回 `sessionId`、会话标题、角色、时间与命中片段（片段里抹掉换行）。
- 点结果条目跳回对应会话，并按片段文本定位到消息位置（与待办跳转共用定位逻辑）。
- 首次搜索要解压全部日志（约 5–10 秒），worker 池按文件缓存解析结果，重复搜索 ~150 ms。

## 边界

- 默认只看最近 7 天、最多 400 个会话日志；更老的日志不扫。
- 单文件超过 2MB 时只读「头 512KB + 尾 1MB」两段（保证拿到标题与最近活动），这类会话在面板上标「部分」。
- 待办、目标、任务来自日志里的**最近一次**记录，历史版本不保留。
- 定时任务的「下次触发」只展示规则文本，不展开日历计算。
- 会话正文不进入总览面板，只展示标题、计数、待办条目和工具名统计；搜索时按需返回命中片段。
- 跳转与返回：条目点击走 `uiWorkspace.openSession`；会话头部经 `conversation.session.header.actions` 注册「返回工作总览」按钮，点击用 `layout.selectPanel('workboard')` 切回面板。面板卸载（跳会话）时搜索结果保存在 client.js 模块级 `lastSearch`，面板重新挂载时恢复查询词与当前页。

## 性能

首次扫描约 2–4 秒（分片执行，单次占住事件循环不超过 ~0.6 秒），完成后按文件 `mtime + size` 缓存折叠结果；缓存命中时一次刷新约 150 ms。接口对旧快照走 stale-while-revalidate：先返回上一份，再在后台补算。

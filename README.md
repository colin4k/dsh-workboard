# dsh-workboard

DSH 工作总览：一页只读面板，汇总所有会话的最近活动、待办、目标、后台任务和定时任务；并可在顶部搜索框按关键词搜索整库会话（用户与助手消息），点结果直接跳回原文所在的那一段。

## 启用与自检

1. 插件已注册进 `~/.dsh/profiles/desktop` 的 `dsh.profile.bundles`（安装时做过）。
2. 客户端面板在**页面加载时**注入：刷新 GUI 页面（Cmd+R）后，侧栏底部应出现「工作总览」图标。
3. 宿主接口要**重启 DSH 桌面端**后才换新代码（当前进程是旧版本，接口会返回没有 `build` 字段的旧结构）。
4. 自检命令：

```bash
curl -s -H 'Host: 127.0.0.1:53240' http://127.0.0.1:53240/api/dsh-workboard/overview \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print(len(d['sessions']), len(d['todos']), len(d['schedules']))"
```

能打印出三个非零数字即宿主端正常（端口按实际 `dsh web` 输出替换）。

**回滚**：删掉 `~/.dsh/profiles/desktop/package.json` 里 `dsh.profile.bundles` 的 `@local/dsh-workboard` 一项，再重启。

## 从 GitHub 安装

```bash
git clone https://github.com/colin4k/dsh-workboard.git
```

1. 把克隆目录链接进 profile：`ln -s "$PWD" ~/.dsh/profiles/desktop/node_modules/@local/dsh-workboard`（目录不存在时先建上级目录）。
2. 在 `~/.dsh/profiles/desktop/package.json` 的 `dsh.profile.bundles` 末尾加 `"@local/dsh-workboard"`。
3. 重启 DSH 桌面端，刷新 GUI 页面。

## 安装

```bash
# 从源码目录安装（会链接这个目录，改代码后重启宿主即生效）
plugin_manager install_bundle target=/Users/colin/Documents/deepseek-harness/default-workspace/dsh-workboard
```

安装后侧栏出现「工作总览」图标，点开即面板。

## 结构

```
index.js          宿主入口：扫描器 + 只读 HTTP 接口
lib/zstd.js       多帧 zstd 解码（会话日志是一条事件一帧）
lib/fold.js       事件折叠：标题、计数、待办、目标、任务
lib/scanner.js    扫描 ~/.dsh/sessions 与 schedule.json，聚合快照
lib/search.js     搜索调度：常驻 worker 池、分页
lib/search-worker.js  会话正文解析与关键词匹配（线程内缓存）
lib/http.js       GET /api/dsh-workboard/{overview,refresh,search}
client.js         浏览器面板（sidebar.panellist + main 插槽）：概览、搜索、跳转
locale/*.json     插件标题/描述（中英）
```

## 搜索

面板顶部是搜索框，回车或点「搜索」即查，匹配范围是最近 7 天**全部会话日志**里的用户消息和助手回复，不限于面板列出的会话。

- **结果**：每条显示会话标题、时间、角色（你 / 助手）和命中片段，关键词在片段里高亮；一次 50 条，底部「加载更多」翻页。
- **定位**：点结果打开会话，按 `(turn, 角色)` 锚点找到那条消息块；日志文本与界面渲染有出入时，依次退化为「命中片段匹配 → 关键词匹配」，尽量不落空。
- **长会话**：目标轮次还没加载出来时，自动滚到会话顶部触发分页加载更早轮次，不设次数上限，直到目标出现（连续两次顶部加载后内容高度不变才算已到最早一页）。命中后几秒内持续把目标粘在视口中央，等上方历史加载完不会跑偏。
- **描边**：命中的消息块加一圈描边，常驻显示，直到你下一次跳转或关闭面板。
- **性能**：首次搜索要解析日志，约 10–15 秒；同一会话集合内的后续搜索、翻页走缓存，通常 150ms 内返回。

## 跳转与返回

- 面板里每条条目都能点回对应会话：会话、目标打开会话；待办跳到写它的工具卡片（`data-chat-call-id`），定时任务跳到绑定的会话。
- 会话头部右侧有「返回工作总览」按钮（`conversation.session.header.actions`，`layout.selectPanel` 切回面板），点一下回到面板，之前的搜索结果和页码原样保留。

## 只读承诺

- 不写会话事件、不改 `todo`/`goal`/`schedule`。
- 接口仅回环可访问，拒绝跨站请求。
- 面板不展示完整对话正文，只展示结构化摘要；搜索时按需返回命中片段。

## 配置

当前无配置项。扫描窗口（7 天）、上限（400 个日志）、大文件分段阈值写在 `lib/scanner.js` 顶部常量里。

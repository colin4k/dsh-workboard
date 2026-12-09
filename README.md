# dsh-workboard

DSH 工作总览：一页只读面板，汇总所有会话的最近活动、待办、目标、后台任务和定时任务。

## 启用与自检

1. 插件已注册进 `~/.dsh/profiles/desktop` 的 `dsh.profile.bundles`（安装时做过）。
2. 客户端面板在**页面加载时**注入：刷新 GUI 页面（Cmd+R）后，侧栏底部应出现「工作总览」图标。
3. 宿主接口要**重启 DSH 桌面端**后才换新代码（当前进程是旧版本，接口会返回没有 `build` 字段的旧结构）。
4. 自检命令：

```bash
curl -s -H 'Host: 127.0.0.1:53240' http://127.0.0.1:53240/api/dsh-workboard/overview \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('build'), len(d['sessions']), len(d['todos']))"
```

看到 `build = 2026-12-09.1` 即宿主已是新代码。

**回滚**：删掉 `~/.dsh/profiles/desktop/package.json` 里 `dsh.profile.bundles` 的 `@local/dsh-workboard` 一项，再重启。

## 从 GitHub 安装

```bash
git clone https://github.com/colin4k/dsh-workboard.git
cd dsh-workboard
# 以本地路径注册进 DSH profile（等价于 npm install 一份本地包）
# 然后把 @local/dsh-workboard 加进 ~/.dsh/profiles/<profile>/package.json 的 dsh.profile.bundles
```

或者直接：

```bash
DSH_HOME=~/.dsh chmod +x scripts/install.sh 2>/dev/null || true
```

（安装脚本按需添加；当前手工步骤见下。）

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
lib/http.js       GET /api/dsh-workboard/{overview,refresh}
client.js         浏览器面板（sidebar.panellist + main 插槽）
locale/*.json     插件标题/描述（中英）
```

## 只读承诺

- 不写会话事件、不改 `todo`/`goal`/`schedule`。
- 接口仅回环可访问，拒绝跨站请求。
- 面板不展示对话正文，只展示结构化摘要。

## 配置

当前无配置项。扫描窗口（7 天）、上限（400 个日志）、大文件分段阈值写在 `lib/scanner.js` 顶部常量里。

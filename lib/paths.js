// 插件访问的本地路径。全部落在 ~/.dsh 下面，不碰别处。
import { homedir } from 'node:os';
import { join } from 'node:path';

export function dshRoot() {
  const fromEnv = process.env.DSH_HOME;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  return join(homedir(), '.dsh');
}

export function sessionsRoot() {
  return join(dshRoot(), 'sessions');
}

export function scheduleFile() {
  return join(dshRoot(), 'storages', 'schedule.json');
}

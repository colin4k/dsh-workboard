// 会话日志是「一条事件一帧」追加写的 zstd 文件，不是单一压缩流。
// node:zlib 的 zstdDecompressSync 只解第一帧，所以这里按帧魔数切开逐帧解。
// 压缩数据内部理论上可能撞上魔数；撞上时该帧解压会失败，我们会跳到下一个魔数重试。
import { zstdDecompressSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd]);

/** 从 buf 的 offset 起找第一个帧起点；读尾部窗口时用它对齐到帧边界。 */
export function alignToFrame(buf, offset = 0) {
  if (!buf || buf.length === 0) return 0;
  const found = buf.indexOf(MAGIC, offset);
  return found < 0 ? buf.length : found;
}

function nextMagic(buf, from) {
  return buf.indexOf(MAGIC, from);
}

/** which zstd 的探测结果：undefined 未探测，null 不可用，否则是路径。 */
let zstdBinary;

function findZstd() {
  if (zstdBinary !== undefined) return zstdBinary;
  try {
    const path = execFileSync('which', ['zstd'], { encoding: 'utf8', timeout: 2000 }).trim();
    zstdBinary = path !== '' && existsSync(path) ? path : null;
  } catch {
    zstdBinary = null;
  }
  return zstdBinary;
}

/**
 * 整文件解码：系统有 zstd 命令时用它（多帧流一次解完，比逐帧快一个量级），
 * 没有就回退到 decodeFrames。返回完整文本。
 */
export function decodeFile(file) {
  const binary = findZstd();
  if (binary !== null) {
    try {
      const out = execFileSync(binary, ['-dc', file], {
        maxBuffer: 64 * 1024 * 1024,
        timeout: 20_000,
      });
      return out.toString('utf8');
    } catch {
      // 文件损坏或 zstd 中途失败：回退逐帧，能解多少算多少。
    }
  }
  return decodeFrames(readFileSync(file)).join('\n');
}

/**
 * 把整个 zstd 文件解成行数组（UTF-8 文本按 \n 切）。
 * 尾部没写完的帧会被丢掉，不影响已经落盘的记录。
 */
export function decodeFrames(buf) {
  const lines = [];
  if (!buf || buf.length === 0) return lines;

  let cursor = 0;
  while (cursor < buf.length) {
    const start = nextMagic(buf, cursor);
    if (start < 0) break;

    let boundary = nextMagic(buf, start + MAGIC.length);
    let done = false;

    while (!done) {
      const end = boundary < 0 ? buf.length : boundary;
      try {
        const text = zstdDecompressSync(buf.subarray(start, end)).toString('utf8');
        for (const line of text.split('\n')) {
          if (line.trim()) lines.push(line);
        }
        cursor = end;
        done = true;
      } catch {
        // 这一帧不完整，或边界切在了压缩数据中间：把边界往后挪一个魔数再试。
        if (boundary < 0) {
          cursor = buf.length;
          done = true;
        } else {
          boundary = nextMagic(buf, boundary + MAGIC.length);
        }
      }
    }

    if (cursor === start) cursor = buf.length;
  }

  return lines;
}

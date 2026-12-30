import { readdirSync } from 'node:fs';
import { crc32, inflateSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { checkArtifactName, fdPath, writeArtifact, verifyArtifact, publishCapture } from './files';
import { planRequest, type Slot } from './plan';
import { identity, type Attempt } from './request';

export type Producer = (targets: Slot[], emit: (slot: Slot, png: Buffer) => void) => Promise<void>;

// Chromium 截图仅用非交错 8 位 RGB/RGBA。按声明尺寸限制解压，逐行验证扫描数据。
function validatePng(png: Buffer, viewport: string) {
  if (!Buffer.isBuffer(png) || png.length > 64 << 20 || png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
    throw Error('PNG 签名或大小无效');
  let stride = 0,
    height = 0,
    closed = false;
  const chunks: Buffer[] = [];
  for (let start = 8; start + 12 <= png.length;) {
    const end = start + 8 + png.readUInt32BE(start);
    const type = png.toString('latin1', start + 4, start + 8);
    if (
      end + 4 > png.length ||
      !/^[a-zA-Z]{2}[A-Z][a-zA-Z]$/.test(type) ||
      crc32(png.subarray(start + 4, end)) !== png.readUInt32BE(end)
    )
      throw Error('PNG 块损坏');
    const data = png.subarray(start + 8, end);
    start = end + 4;
    if (!stride) {
      if (
        type !== 'IHDR' ||
        data.length !== 13 ||
        data[8] !== 8 ||
        ![2, 6].includes(data[9]) ||
        data.subarray(10).some(Boolean)
      )
        throw Error('PNG 头无效');
      const width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      stride = 1 + width * (data[9] === 2 ? 3 : 4);
      if (width + 'x' + height !== viewport || stride * height > 128 << 20) throw Error('PNG 尺寸不符');
    } else if (type === 'IDAT' && !closed) {
      chunks.push(data);
    } else if (type === 'IEND' && !data.length && start === png.length && chunks.length) {
      const compressed = Buffer.concat(chunks);
      const decoded = inflateSync(compressed, { maxOutputLength: height * stride, info: true }) as unknown as {
        buffer: Buffer;
        engine: { bytesWritten: number };
      };
      if (decoded.buffer.length !== height * stride || decoded.engine.bytesWritten !== compressed.length)
        throw Error('PNG 数据长度无效');
      for (let i = 0; i < decoded.buffer.length; i += stride) if (decoded.buffer[i] > 4) throw Error('PNG 过滤器无效');
      return;
    } else if (/^[a-z]/.test(type)) {
      closed = chunks.length > 0;
    } else throw Error('PNG 块顺序无效');
  }
  throw Error('PNG 缺少结束块');
}

function json(data: unknown) {
  const bytes = Buffer.from(JSON.stringify(data));
  if (bytes.length > 8 << 20) throw Error('清单超过 8 MiB');
  return bytes;
}

export async function runCapture(a: Attempt, produce: Producer): Promise<void> {
  const { outFd: out, request } = a;
  const envelope = identity(request);
  const { targets, body, plan_sha256 } = planRequest(request);
  a.assertCurrent();
  if (readdirSync(fdPath(out)).length) throw Error('输出目录非空');
  const artifacts = [writeArtifact(out, 'plan.json', json({ ...envelope, ...body }))];
  if (body.uncovered.length) throw Error('未覆盖要求 ' + body.uncovered.join(','));
  const files: (Slot & { path: string; source: 'fresh' })[] = [];
  const hashes = new Set<string>();
  let accepting = true;
  try {
    await produce(structuredClone(targets), (slot, png) => {
      const expected = targets[files.length];
      if (!accepting || !expected || !isDeepStrictEqual(slot, expected)) {
        accepting = false;
        throw Error('意外槽位');
      }
      accepting = false;
      a.assertCurrent();
      validatePng(png, expected.viewport_id);
      const path = expected.scene_id + '-' + expected.viewport_id + '.png';
      const file = writeArtifact(out, path, png);
      if (hashes.has(file.digest)) throw Error('重复图片');
      hashes.add(file.digest);
      artifacts.push(file);
      files.push({ ...expected, path, source: 'fresh' });
      accepting = true;
    });
    if (!accepting || files.length !== targets.length) throw Error('采集未完整交付');
  } finally {
    accepting = false;
  }
  a.assertCurrent();
  publishCapture(out, json({ ...envelope, plan_sha256, files, gaps: [] }), (temp) => {
    for (const artifact of artifacts) verifyArtifact(out, artifact);
    a.assertCurrent();
    for (const artifact of artifacts) checkArtifactName(out, artifact);
    const names = new Set(artifacts.map((f) => f.name).concat(temp));
    const entries = readdirSync(fdPath(out));
    if (entries.length !== names.size || entries.some((name) => !names.has(name))) throw Error('输出目录被污染');
  });
}

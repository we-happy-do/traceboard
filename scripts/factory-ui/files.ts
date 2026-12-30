import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants as flags,
  fstatSync,
  openSync,
  readSync,
  writeFileSync,
  fsyncSync,
  unlinkSync,
  lstatSync,
} from 'node:fs';

export function fdPath(fd: number) {
  return '/proc/self/fd/' + fd;
}

function statKey(fd: number) {
  const s = fstatSync(fd, { bigint: true });
  return s.dev + ':' + s.ino;
}

const mode = flags.O_RDONLY | flags.O_NOFOLLOW | flags.O_DIRECTORY;

export function openOutput(parent: number) {
  const fd = openSync(fdPath(parent) + '/out', mode);
  try {
    return { fd, key: statKey(fd) };
  } catch (error) {
    closeSync(fd);
    throw error;
  }
}

// 每次只解析一个目录分量，保留上一级句柄直到子目录打开。
export function openDirectory(path: string) {
  if (!path.startsWith('/')) throw Error('请求目录须为绝对路径');
  let fd = openSync('/', mode);
  try {
    const keys = [statKey(fd)];
    for (const part of path.slice(1).split('/')) {
      if (!part || part === '.' || part === '..' || part.includes('\\')) throw Error('目录路径不规范');
      const child = openSync(fdPath(fd) + '/' + part, mode);
      closeSync(fd);
      fd = child;
      keys.push(statKey(fd));
    }
    return { fd, key: keys.join('/') };
  } catch (error) {
    closeSync(fd);
    throw error;
  }
}

export function readRequest(parent: number) {
  const fd = openSync(fdPath(parent) + '/request.json', flags.O_RDONLY | flags.O_NOFOLLOW | flags.O_NONBLOCK);
  try {
    function inspect() {
      const stat = fstatSync(fd, { bigint: true });
      if (!stat.isFile() || stat.nlink !== 1n || stat.size > 8388608n)
        throw Error('请求须为单链接普通文件且不超过 8 MiB');
      return { size: Number(stat.size), key: statKey(fd) + ':' + stat.ctimeNs };
    }
    const { size, key } = inspect();
    const bytes = Buffer.alloc(size + 1);
    function read() {
      let pos = 0;
      while (pos < bytes.length) {
        const n = readSync(fd, bytes, pos, bytes.length - pos, pos);
        if (!n) break;
        pos += n;
      }
      if (pos !== size) throw Error('请求大小变化');
      return createHash('sha256').update(bytes.subarray(0, size)).digest('hex');
    }
    const digest = read();
    if (read() !== digest || inspect().key !== key) throw Error('读取中请求变化');
    return {
      raw: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, size)),
      key: key + ':' + digest,
    };
  } finally {
    closeSync(fd);
  }
}

function fileStamp(fd: number, size: number) {
  const stat = fstatSync(fd, { bigint: true });
  if (!stat.isFile() || stat.nlink !== 1n || stat.size !== BigInt(size))
    throw Error('产物须为单链接普通文件且大小不变');
  return statKey(fd) + ':' + stat.ctimeNs;
}

function owned(path: string, key: string) {
  const s = lstatSync(path, { bigint: true, throwIfNoEntry: false });
  return s && key.startsWith(s.dev + ':' + s.ino + ':');
}

export function writeArtifact(out: number, name: string, data: Buffer, temporary = false) {
  if (!/^[a-z0-9-]+\.(json|png)$/.test(name)) throw Error('非法产物名');
  const path = fdPath(out) + '/' + name;
  const fd = openSync(path, flags.O_WRONLY | flags.O_CREAT | flags.O_EXCL | flags.O_NOFOLLOW, 0o600);
  try {
    writeFileSync(fd, data);
    fsyncSync(fd);
    return {
      name,
      size: data.length,
      stamp: fileStamp(fd, data.length),
      digest: createHash('sha256').update(data).digest('hex'),
    };
  } catch (error) {
    if (temporary && owned(path, statKey(fd) + ':')) unlinkSync(path);
    throw error;
  } finally {
    closeSync(fd);
  }
}

export function checkArtifactName(out: number, { name, stamp }: ReturnType<typeof writeArtifact>) {
  const s = lstatSync(fdPath(out) + '/' + name, { bigint: true });
  if (s.nlink !== 1n || !s.isFile() || stamp !== s.dev + ':' + s.ino + ':' + s.ctimeNs) throw Error('产物已变化');
}

export function verifyArtifact(
  out: number,
  { name, size, stamp, digest }: ReturnType<typeof writeArtifact>,
  publish?: (fd: number) => void,
) {
  const fd = openSync(fdPath(out) + '/' + name, flags.O_RDONLY | flags.O_NOFOLLOW | flags.O_NONBLOCK);
  try {
    if (fileStamp(fd, size) !== stamp) throw Error('产物被替换');
    const hash = createHash('sha256');
    const block = Buffer.alloc(65536);
    for (let pos = 0; pos < size;) {
      const n = readSync(fd, block, 0, Math.min(block.length, size - pos), pos);
      if (!n) throw Error('产物被截断');
      hash.update(block.subarray(0, n));
      pos += n;
    }
    if (hash.digest('hex') !== digest || fileStamp(fd, size) !== stamp) throw Error('产物字节变化');
    publish?.(fd);
  } finally {
    closeSync(fd);
  }
}

export function publishCapture(out: number, data: Buffer, check: (temp: string) => void) {
  const name = randomUUID() + '.json';
  const temp = fdPath(out) + '/' + name;
  const final = fdPath(out) + '/capture.json';
  const artifact = writeArtifact(out, name, data, true);
  try {
    check(name);
    verifyArtifact(out, artifact, (fd) => {
      try {
        // Node 的 linkSync 不跟随 /proc/self/fd 链接。GNU ln -L 使用已校验的文件句柄，-T 禁止进入同名目录。
        execFileSync('/usr/bin/ln', ['-L', '-T', fdPath(3), fdPath(4) + '/capture.json'], {
          stdio: ['ignore', 'ignore', 'pipe', fd, out],
          env: { NODE_ENV: 'test', LC_ALL: 'C' },
        });
        if (!owned(temp, artifact.stamp)) throw Error('临时文件变化');
        unlinkSync(temp);
        check('capture.json');
        if (!owned(final, artifact.stamp) || lstatSync(final).nlink !== 1) throw Error('清单链接异常');
        fsyncSync(out);
      } catch (error) {
        if (owned(final, artifact.stamp)) unlinkSync(final);
        throw error;
      }
    });
  } finally {
    if (owned(temp, artifact.stamp)) unlinkSync(temp);
  }
}

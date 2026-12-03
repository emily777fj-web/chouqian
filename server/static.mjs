import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { pipeline } from 'node:stream/promises';

const types = new Map([
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mp4', 'video/mp4'],
  ['.webp', 'image/webp'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8']
]);
const publicRoot = new URL('../docs/', import.meta.url);
const staticPath = /^\/(?:app\.js|data\.js|styles\.css|assets\/[a-zA-Z0-9-]+\.(?:mp4|webp|woff2|txt))$/;

function videoRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start < size && start <= end ? { start, end } : null;
}

export async function serveStatic(req, res, pathname) {
  if (!['GET', 'HEAD'].includes(req.method) || !staticPath.test(pathname)) return false;
  const file = new URL(pathname.slice(1), publicRoot);
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) return false;

  const extension = extname(pathname);
  const headers = {
    'Content-Type': types.get(extension),
    'Content-Length': info.size,
    'X-Content-Type-Options': 'nosniff'
  };
  const isVideo = extension === '.mp4';
  if (isVideo) headers['Accept-Ranges'] = 'bytes';

  let range;
  if (isVideo && req.method === 'GET' && req.headers.range) {
    range = videoRange(req.headers.range, info.size);
    if (!range) {
      res.writeHead(416, { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${info.size}` });
      res.end();
      return true;
    }
    headers['Content-Range'] = `bytes ${range.start}-${range.end}/${info.size}`;
    headers['Content-Length'] = range.end - range.start + 1;
  }

  res.writeHead(range ? 206 : 200, headers);
  if (req.method === 'HEAD') res.end();
  else await pipeline(createReadStream(file, range), res).catch(() => res.destroy());
  return true;
}

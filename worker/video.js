/* The static assets of Workers answer a Range request with 200 and the full file. The film
   (js/film.js) starts in the middle and Safari plays a video only with 206. */
const RANGE = /^bytes=(?:(\d+)-(\d*)|-(\d+))$/;

export const parseRange = (header, size) => {
  const [, from, to, last] = RANGE.exec(header) || [];
  if (last) return { start: Math.max(size - Number(last), 0), end: size - 1 };
  if (!from) return null;
  const start = Number(from);
  const end = to ? Math.min(Number(to), size - 1) : size - 1;
  return to && Number(to) < start ? null : { start, end };
};

export const handleVideo = async (request, env) => {
  const res = await env.ASSETS.fetch(request);
  const header = request.headers.get('Range');
  if (request.method !== 'GET' || res.status !== 200 || !header) return res;

  // The asset has no Content-Length: the size is known only after the read.
  const body = await res.arrayBuffer();
  const range = parseRange(header, body.byteLength);
  if (!range) return new Response(body, res);
  const { start, end } = range;
  const headers = new Headers(res.headers);
  headers.set('Accept-Ranges', 'bytes');
  if (start > end) {
    headers.set('Content-Range', `bytes */${body.byteLength}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${body.byteLength}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(new Uint8Array(body, start, end - start + 1), { status: 206, headers });
};

// Receives batches of probe events from the TV and appends them to results/<session>.jsonl.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const dir = new URL('../results/', import.meta.url).pathname;
fs.mkdirSync(dir, { recursive: true });
const port = Number(process.env.PORT || 8787);

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  const url = new URL(req.url, 'http://collector');
  if (url.pathname === '/ping') { res.end('ok'); return; }
  if (req.method !== 'POST' || url.pathname !== '/log') { res.writeHead(404); res.end(); return; }
  const session = (url.searchParams.get('session') || 'unknown').replace(/[^\w.-]/g, '_');
  let body = '';
  req.setEncoding('utf8');
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    let batch;
    try { batch = JSON.parse(body); } catch (err) { res.writeHead(400); res.end(String(err)); return; }
    fs.appendFileSync(path.join(dir, `${session}.jsonl`), batch.map((e) => JSON.stringify(e)).join('\n') + '\n');
    for (const e of batch) {
      if (e.type !== 'samples') console.log(session.slice(-12), e.type, JSON.stringify(e).slice(0, 400));
    }
    res.writeHead(204);
    res.end();
  });
}).listen(port, '0.0.0.0', () => console.log(`collector listening on :${port}, writing to ${dir}`));

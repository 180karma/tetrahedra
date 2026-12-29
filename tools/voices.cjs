const http = require('node:http');
const path = require('node:path');
try { process.loadEnvFile(path.join(__dirname, '../.env')); } catch (err) {
  if (err.code !== 'ENOENT') throw err;
}
const key = process.env.ELEVENLABS_API_KEY;
if (!key) throw Error('Run npx -y @elevenlabs/cli@latest onboard init in the game folder first.');
http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const fail = code => res.writeHead(code).end();
  if (req.headers.host !== '127.0.0.1:8796' ||
      !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) &&
      !['https://tetrahedria.org','https://www.tetrahedria.org','https://180karma.github.io'].includes(origin)) return fail(403);
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Headers', 'X-Tetra-Voice, Content-Type');
  res.setHeader('Access-Control-Allow-Methods','GET, POST');
  res.setHeader('Access-Control-Allow-Private-Network','true');
  res.setHeader('Cache-Control','no-store');
  if (req.method === 'OPTIONS') return fail(204);
  if (req.headers['x-tetra-voice'] !== '1') return fail(403);
  const list = req.method === 'GET' && /^\/v2\/voices\?page_size=100(&next_page_token=[\w%.-]+)?$/.test(req.url);
  const speak = req.method === 'POST' && /^\/v1\/text-to-speech\/[\w-]+\?output_format=mp3_44100_128$/.test(req.url);
  if (!list && !speak) return fail(404);
  try {
    let body;
    if (speak) {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 32000) return fail(413);
      }
      const {text} = JSON.parse(raw);
      if (typeof text !== 'string' || !text.trim() || text.length > 5000) return fail(400);
      body = JSON.stringify({text, model_id:'eleven_multilingual_v2'});
    }
    const r = await fetch('https://api.elevenlabs.io'+req.url, {
      method:req.method, body, redirect:'error', signal:AbortSignal.timeout(55000),
      headers:{'xi-api-key':key,'Content-Type':'application/json'}
    });
    if (!r.ok) return fail(r.status);
    const data = list ? JSON.stringify(await r.json()) : Buffer.from(await r.arrayBuffer());
    res.setHeader('Content-Type',list?'application/json':'audio/mpeg');
    res.end(data);
  } catch { fail(502); }
}).listen(8796,'127.0.0.1',()=>console.log('Tetra voice helper ready. Stop with Ctrl+C after editing.'));

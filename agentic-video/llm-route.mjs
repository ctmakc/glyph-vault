// Shared by probe.mjs and record.mjs: the page's provider URL https://llm.local.test/v1 is a
// made-up host; Playwright forwards each request from Node to the local OpenAI-compatible
// router and answers the browser with CORS headers. The model answers for real.
export const PROVIDER = 'https://llm.local.test/v1';
export const ROUTER = process.env.ROUTER || 'http://127.0.0.1:8377/v1';
export const MODEL = process.env.MODEL || 'minimax-m3.1-flash';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};
export const llmLog = [];
let pending = 0;
export const inflight = () => pending;

export async function routeLlm(ctx) {
  // The runtime also asks the provider host for /agent-manifest.json (is it a mock router?): no.
  await ctx.route((url) => url.hostname === 'llm.local.test' && !url.pathname.startsWith('/v1/'), (route) => route.fulfill({ status: 404, headers: CORS, body: '' }));
  await ctx.route(`${PROVIDER}/**`, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    pending += 1;
    try { return await forward(route, req); } finally { pending -= 1; }
  });
}

async function forward(route, req) {
  {
    const path = req.url().slice(PROVIDER.length);
    const t0 = Date.now();
    const res = await fetch(ROUTER + path, {
      method: req.method(),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer local-router' },
      body: req.method() === 'POST' ? req.postData() : undefined,
    });
    const body = Buffer.from(await res.arrayBuffer());
    const text = body.toString('utf8');
    const entry = { path, status: res.status, ms: Date.now() - t0, model: (text.match(/"model":"([^"]+)"/) || [])[1] || '', tools: [...text.matchAll(/"name":"([a-z_]+)"/g)].map((m) => m[1]) };
    if (req.method() === 'POST') { try { entry.req = JSON.parse(req.postData()); } catch { /* ignore */ } }
    llmLog.push(entry);
    return route.fulfill({ status: res.status, headers: { ...CORS, 'Content-Type': res.headers.get('content-type') || 'application/json' }, body });
  }
}

// A saved setup, as the ⚙ AI model settings panel would store it after "Save and start".
export function seedSetup(model = MODEL) {
  return { version: 1, selectedId: 'local-router', updatedAt: new Date().toISOString(), profiles: [
    { id: 'local-router', name: 'Local router', key: 'local-router', model, router: PROVIDER, runner: false, updatedAt: new Date().toISOString() },
  ] };
}

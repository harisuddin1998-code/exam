const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const questions = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/questions.json'), 'utf8').replace(/^\uFEFF/, ''));
const resultFile = path.join(ROOT, 'data/results.json');
if (!fs.existsSync(resultFile)) fs.writeFileSync(resultFile, '[]');
const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const sessions = new Map();

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
function readBody(req) { return new Promise((resolve, reject) => { let raw = ''; req.on('data', c => { raw += c; if (raw.length > 2e6) reject(new Error('Payload too large')); }); req.on('end', () => { try { resolve(JSON.parse(raw || '{}')); } catch { reject(new Error('Invalid JSON')); } }); req.on('error', reject); }); }
function results() { return JSON.parse(fs.readFileSync(resultFile, 'utf8')); }
function saveResults(items) { fs.writeFileSync(resultFile, JSON.stringify(items, null, 2)); }
function publicQuestions() { return questions.map(({ id, category, type, question, options }) => ({ id, category, type, question, options })); }
function isAdmin(req) { const token = (req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith('admin_session=')); return token && sessions.has(token.split('=')[1]); }
function serveFile(req, res) {
  let file = req.url === '/admin' ? 'admin.html' : 'index.html';
  if (req.url.startsWith('/assets/')) file = req.url.slice(1);
  const full = path.join(ROOT, 'public', file);
  if (!full.startsWith(path.join(ROOT, 'public'))) return json(res, 403, { error: 'Forbidden' });
  fs.readFile(full, (err, data) => { if (err) return json(res, 404, { error: 'Not found' }); const ext = path.extname(full); const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.svg':'image/svg+xml' }; res.writeHead(200, { 'Content-Type': `${types[ext] || 'application/octet-stream'}; charset=utf-8` }); res.end(data); });
}
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'GET' && url.pathname === '/api/questions') return json(res, 200, { questions: publicQuestions(), durationMinutes: 60 });
    if (req.method === 'POST' && url.pathname === '/api/admin/login') { const body = await readBody(req); if (body.username !== ADMIN_USER || body.password !== ADMIN_PASSWORD) return json(res, 401, { error: 'Invalid credentials' }); const token = crypto.randomBytes(24).toString('hex'); sessions.set(token, Date.now()); res.setHeader('Set-Cookie', `admin_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800`); return json(res, 200, { ok: true }); }
    if (req.method === 'GET' && url.pathname === '/api/admin/results') { if (!isAdmin(req)) return json(res, 401, { error: 'Unauthorized' }); return json(res, 200, { results: results().sort((a,b) => new Date(b.submittedAt) - new Date(a.submittedAt)), totalQuestions: questions.length, categories: [...new Set(questions.map(q => q.category))] }); }
    if (req.method === 'POST' && url.pathname === '/api/submissions') {
      const body = await readBody(req); const name = String(body.name || '').trim().replace(/\s+/g, ' '); const answers = body.answers || {}; const startedAt = Number(body.startedAt); const durationSeconds = Math.max(0, Math.min(24 * 3600, Number(body.durationSeconds) || Math.round((Date.now() - startedAt) / 1000)));
      if (name.length < 2 || name.length > 100) return json(res, 400, { error: 'Please enter a valid name.' });
      let score = 0; questions.forEach(q => { if (String(answers[q.id] || '').toUpperCase() === q.answer.toUpperCase()) score++; });
      const item = { id: crypto.randomUUID(), name, score, total: questions.length, percentage: Math.round(score / questions.length * 100), durationSeconds, submittedAt: new Date().toISOString(), categoryBreakdown: questions.reduce((acc, q) => { acc[q.category] ||= { correct: 0, total: 0 }; acc[q.category].total++; if (String(answers[q.id] || '').toUpperCase() === q.answer.toUpperCase()) acc[q.category].correct++; return acc; }, {}) };
      const all = results(); all.push(item); saveResults(all); return json(res, 201, { result: item });
    }
    return serveFile(req, res);
  } catch (error) { console.error(error); return json(res, 500, { error: 'Something went wrong.' }); }
});
server.listen(PORT, () => console.log(`CSO Exams running on port ${PORT}`));

const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const { createClient } = require('@libsql/client');

try { require('fs').readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach(line => {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
}); } catch (_) {}

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
const PORT = Number(process.env.PORT || 3000);
const LOCATIONS = ["Department of Computer Science", "Department of Computer Engineering", "Department of Electrical Engineering", "Department of Civil Engineering", "Department of Mechanical Engineering", "Department of Chemical Engineering", "Department of Architectural Engineering & Design", "Department of Architecture", "Department of Chemistry", "Department of Physics", "Department of Mathematics", "Department of Geological Engineering", "Department of Metallurgical & Materials Engineering", "Department of Polymer & Process Engineering", "Department of Mining Engineering", "Department of Mechatronics & Control Engineering", "Department of Industrial & Manufacturing Engineering", "Department of Transportation Engineering & Management", "Department of City & Regional Planning", "Department of Product & Industrial Design", "Department of Humanities, Social Sciences & Modern Languages", "Institute of Data Science", "Institute of Environmental Engineering & Research", "Institute of Business & Management", "Automotive Engineering Centre", "Admin Block", "Lecture Theaters", "Computing Block", "Main Block Auditorium", "Ali Mardan Hall", "Allama Iqbal Hall", "Liaquat Hall", "Mahmood Ghaznavi Hall", "Muhammad Bin Qasim Hall", "Mumtaz Hall (East & West Wings)", "Quaid-e-Azam Hall", "Sir Syed Hall", "Zubair Hall", "Abdul Sattar Edhi Hall", "Sultan Mahmood Ghaznavi Hall", "Khalid Hall", "Tariq Hall", "Usman Hall", "Al-Zohra Hall", "Khadeeja Hall", "Ayesha Hall", "New Girls Hostel", "C Hall Girls Hostel", "Umer Hall", "D Hall", "Student Service Center (SSC)", "Boys SSC Cafeteria", "Girls Hostel Canteen", "Hostel Mess / Dining Areas", "Campus Tea & Snacks Points", "General Store / Food Shops near SSC"];

const db = createClient({
  url: process.env.TURSO_URL || 'file:campusnet.db',
  authToken: process.env.TURSO_AUTH_TOKEN || undefined
});

app.disable('x-powered-by');
app.use(express.json({ limit: '64kb' }));
app.use(express.static(path.join(__dirname, 'public')));

const buckets = new Map();
function rateLimit(req, res, next) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter(t => now - t < 60000);
  if (arr.length >= 60) return res.status(429).json({ error: 'Too many requests. Wait one minute.' });
  arr.push(now); buckets.set(key, arr); next();
}
app.use('/api', rateLimit);

function cleanIp(ip = '') {
  return String(ip).replace('::ffff:', '').replace('::1', '127.0.0.1');
}
function subnetOf(ip) {
  const p = cleanIp(ip).split('.');
  if (p.length !== 4) return 'Unknown subnet';
  const map = { '10': 'Campus Core VLAN', '172': 'Academic VLAN', '192': 'Local / Hotspot LAN', '127': 'Localhost (demo)' };
  return `${p[0]}.${p[1]}.${p[2]}.0/24 - ${map[p[0]] || 'Campus VLAN'}`;
}
function num(v, min, max) {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}
function diagnose(r) {
  if (r.packetLoss >= 10) return { level: 'red', text: 'Severe packet loss. Likely weak Wi-Fi signal, interference, or an overloaded access point.' };
  if (r.latency >= 180 && r.download >= 10) return { level: 'yellow', text: 'High latency but usable speed. Likely local Wi-Fi congestion or a busy access point.' };
  if (r.download < 3 && r.latency >= 120) return { level: 'red', text: 'Low throughput with high latency. Likely congestion on the campus link or access point.' };
  if (r.jitter >= 50) return { level: 'yellow', text: 'High jitter. Connection is unstable; voice/video calls may break.' };
  if (r.download < 5) return { level: 'yellow', text: 'Download speed is low. Check peak-hour congestion and signal strength.' };
  return { level: 'green', text: 'Healthy connection. Latency, loss and throughput are within normal range.' };
}
function quality(r) {
  let s = 100;
  s -= Math.min(35, Math.max(0, r.latency - 40) / 6);
  s -= Math.min(20, r.jitter / 3);
  s -= Math.min(30, r.packetLoss * 2.5);
  if (r.download < 25) s -= (25 - r.download) * 0.7;
  if (r.upload < 10) s -= (10 - r.upload) * 0.5;
  return Math.max(0, Math.min(100, Math.round(s)));
}
async function getLocations() {
  const rs = await db.execute('SELECT name FROM locations ORDER BY name');
  return rs.rows.map(r => r.name);
}
async function initDb() {
  await db.execute('CREATE TABLE IF NOT EXISTS locations (name TEXT PRIMARY KEY)');
  for (const loc of LOCATIONS) await db.execute({ sql: 'INSERT OR IGNORE INTO locations (name) VALUES (?)', args: [loc] });
  await db.execute(`CREATE TABLE IF NOT EXISTS results (
    id TEXT PRIMARY KEY, location TEXT NOT NULL, latency REAL NOT NULL, jitter REAL NOT NULL,
    packet_loss REAL NOT NULL, download REAL NOT NULL, upload REAL NOT NULL,
    ip TEXT, subnet TEXT, quality INTEGER, diagnosis TEXT, level TEXT, created_at TEXT NOT NULL
  )`);
}
function rowToResult(r) {
  return { id: r.id, location: r.location, latency: Number(r.latency), jitter: Number(r.jitter),
    packetLoss: Number(r.packet_loss), download: Number(r.download), upload: Number(r.upload),
    ip: r.ip, subnet: r.subnet, quality: Number(r.quality), diagnosis: r.diagnosis,
    level: r.level, createdAt: r.created_at };
}
async function allResults(limit = 300) {
  const rs = await db.execute({ sql: 'SELECT * FROM results ORDER BY created_at DESC LIMIT ?', args: [limit] });
  return rs.rows.map(rowToResult);
}
function analyse(rows, locations) {
  const byLoc = {};
  for (const loc of locations) {
    const list = rows.filter(r => r.location === loc);
    const latest = list[0] || null;
    const avg = k => list.length ? +(list.reduce((a, r) => a + r[k], 0) / list.length).toFixed(1) : null;
    byLoc[loc] = { location: loc, tests: list.length, latest,
      avgLatency: avg('latency'), avgDownload: avg('download'), avgUpload: avg('upload'),
      avgLoss: avg('packetLoss'), status: latest ? latest.level : 'grey' };
  }
  const hourly = Array.from({ length: 24 }, (_, h) => {
    const list = rows.filter(r => new Date(r.createdAt).getHours() === h);
    return { hour: h, tests: list.length,
      avgLatency: list.length ? +(list.reduce((a, r) => a + r.latency, 0) / list.length).toFixed(1) : null,
      avgDownload: list.length ? +(list.reduce((a, r) => a + r.download, 0) / list.length).toFixed(1) : null };
  });
  // Simple linear regression: latency vs hour -> predicted busiest (highest latency) hours
  const pts = hourly.filter(h => h.avgLatency !== null);
  let prediction = 'Collect tests at different hours to predict busy hours.';
  if (pts.length >= 3) {
    const n = pts.length, mx = pts.reduce((a, p) => a + p.hour, 0) / n, my = pts.reduce((a, p) => a + p.avgLatency, 0) / n;
    const den = pts.reduce((a, p) => a + (p.hour - mx) ** 2, 0) || 1;
    const slope = pts.reduce((a, p) => a + (p.hour - mx) * (p.avgLatency - my), 0) / den;
    const intercept = my - slope * mx;
    const ranked = Array.from({ length: 24 }, (_, h) => ({ h, y: intercept + slope * h })).sort((a, b) => b.y - a.y).slice(0, 3);
    prediction = `Predicted busiest hours: ${ranked.map(r => String(r.h).padStart(2, '0') + ':00').join(', ')} (linear regression of latency vs hour).`;
  }
  // Anomaly detection: latency above mean + 2 SD
  let anomalies = [];
  if (rows.length >= 5) {
    const mean = rows.reduce((a, r) => a + r.latency, 0) / rows.length;
    const sd = Math.sqrt(rows.reduce((a, r) => a + (r.latency - mean) ** 2, 0) / rows.length);
    anomalies = rows.filter(r => r.latency > mean + 2 * sd).slice(0, 5);
  }
  return { locations: Object.values(byLoc), hourly, prediction, anomalies,
    totalTests: rows.length,
    avgQuality: rows.length ? Math.round(rows.reduce((a, r) => a + r.quality, 0) / rows.length) : null };
}

app.get('/api/health', (req, res) => res.json({ ok: true, database: process.env.TURSO_URL ? 'Turso (cloud)' : 'Local SQLite file', time: new Date().toISOString() }));
app.get('/api/locations', async (req, res) => { try { res.json(await getLocations()); } catch (e) { res.status(500).json({ error: 'Database error' }); } });
app.post('/api/locations', async (req, res) => {
  const name = String((req.body || {}).name || '').trim().slice(0, 60);
  if (name.length < 2) return res.status(400).json({ error: 'Location name too short' });
  try { await db.execute({ sql: 'INSERT OR IGNORE INTO locations (name) VALUES (?)', args: [name] });
    res.status(201).json({ name, locations: await getLocations() }); }
  catch (e) { res.status(500).json({ error: 'Could not add location' }); }
});
app.get('/api/results', async (req, res) => {
  try { const rows = await allResults(300); res.json({ results: rows, analysis: analyse(rows, await getLocations()) }); }
  catch (e) { console.error(e); res.status(500).json({ error: 'Database error' }); }
});
app.post('/api/results', async (req, res) => {
  try {
    const b = req.body || {};
    if (!(await getLocations()).includes(b.location)) return res.status(400).json({ error: 'Invalid location' });
    const latency = num(b.latency, 0, 10000), jitter = num(b.jitter, 0, 10000),
      packetLoss = num(b.packetLoss, 0, 100), download = num(b.download, 0, 10000), upload = num(b.upload, 0, 10000);
    if ([latency, jitter, packetLoss, download, upload].includes(null)) return res.status(400).json({ error: 'Invalid measurement values' });
    const ip = cleanIp(req.headers['x-forwarded-for']?.split(',')[0] || req.socket.remoteAddress || '');
    const base = { location: b.location, latency, jitter, packetLoss, download, upload };
    const d = diagnose(base);
    const result = { id: crypto.randomUUID(), ...base, ip, subnet: subnetOf(ip),
      quality: quality(base), diagnosis: d.text, level: d.level, createdAt: new Date().toISOString() };
    await db.execute({ sql: `INSERT INTO results
      (id,location,latency,jitter,packet_loss,download,upload,ip,subnet,quality,diagnosis,level,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      args: [result.id, result.location, latency, jitter, packetLoss, download, upload, ip, result.subnet, result.quality, d.text, d.level, result.createdAt] });
    io.emit('new-result', result);
    res.status(201).json(result);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Could not save result' }); }
});

// Download test: streams random bytes; browser measures time and bytes.
app.get('/api/download', (req, res) => {
  const size = Math.min(20, Math.max(1, Number(req.query.mb || 5))) * 1024 * 1024;
  const chunk = crypto.randomBytes(64 * 1024);
  res.set({ 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store', 'Content-Length': size });
  let sent = 0;
  (function write() {
    while (sent < size) {
      const n = Math.min(chunk.length, size - sent); sent += n;
      if (!res.write(n === chunk.length ? chunk : chunk.subarray(0, n))) { res.once('drain', write); return; }
    }
    res.end();
  })();
});
// Upload test: counts received bytes.
app.post('/api/upload', express.raw({ type: '*/*', limit: '25mb' }), (req, res) => {
  res.json({ bytes: req.body ? req.body.length : 0 });
});
app.get('/api/ping', (req, res) => res.json({ pong: Date.now() }));

io.on('connection', socket => {
  socket.on('ping-test', (payload, ack) => { if (typeof ack === 'function') ack({ serverTime: Date.now(), seq: payload && payload.seq }); });
});

initDb().then(() => {
  server.listen(PORT, () => {
    console.log(`CampusNet Monitor running at http://localhost:${PORT}`);
    console.log(process.env.TURSO_URL ? 'Database: Turso (cloud)' : 'Database: local campusnet.db (add TURSO_URL + TURSO_AUTH_TOKEN in .env for Turso)');
  });
}).catch(e => { console.error('Database init failed:', e.message); process.exit(1); });

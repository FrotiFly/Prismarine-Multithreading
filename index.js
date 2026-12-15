const http = require('http');
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const config = require('./JSONS/config.json');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const NUM_BOTS = Math.max(1, Number(config.bots?.NumberOfBotsToSpawn) || 1);
const SPAWN_DELAY = Math.max(0, Number(config.Optimizations?.SpawnDelay) || 5000);

const LOG_DIR = path.join(__dirname, 'logs');
const DEBUG_LOG_FILE = path.join(LOG_DIR, 'debug.log');
const MAX_LOG_BYTES = 1500 * 1024;
const MAX_MEMORY_LOGS = 600;
const recentDebugLogs = [];

try {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  fs.writeFileSync(
    DEBUG_LOG_FILE,
    `=== Session started ${new Date().toISOString()} (${config.server.host}:${config.server.port}) ===\n`,
    'utf8'
  );
} catch (err) {
  console.warn('Could not initialize debug log file:', err?.message || err);
}

function appendDebugLog(line) {
  if (!line) return;
  const formatted = `${new Date().toISOString()} ${line}`;
  recentDebugLogs.push(formatted);
  if (recentDebugLogs.length > MAX_MEMORY_LOGS) {
    recentDebugLogs.splice(0, recentDebugLogs.length - MAX_MEMORY_LOGS);
  }
  try {
    if (fs.existsSync(DEBUG_LOG_FILE) && fs.statSync(DEBUG_LOG_FILE).size > MAX_LOG_BYTES) {
      const tail = recentDebugLogs.slice(-300).join('\n') + '\n';
      fs.writeFileSync(DEBUG_LOG_FILE, tail, 'utf8');
    } else {
      fs.appendFileSync(DEBUG_LOG_FILE, formatted + '\n', 'utf8');
    }
  } catch (_) {
    // Non-fatal log write failure
  }
}

const bots = [];
let isShuttingDown = false;

process.on('uncaughtException', (err) => {
  console.error('Unhandled error:', err?.stack || String(err));
});

process.on('unhandledRejection', (err) => {
  console.error('Unhandled rejection:', err instanceof Error ? err.stack || err.message : String(err));
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

class MCBot {
  constructor(username, botIndex = 0) {
    this.username = username;
    this.botIndex = botIndex;
    this.strategy = 'adaptive';
    this.host = config.server.host;
    this.port = Number(config.server.port);
    this.version = config.bots.Version;
    this.viewdistance = config.Optimizations.RenderDistance;
    this.status = 'initializing';
    this.lastEvent = 'Created';
    this.reconnectAttempts = 0;
    this.reconnectTimer = null;
    this.worker = null;
    this.updatedAt = new Date().toISOString();

    bots.push(this);
    this.initBot();
  }

  setState(status, lastEvent) {
    this.status = status;
    this.lastEvent = lastEvent;
    this.updatedAt = new Date().toISOString();
  }

  initBot() {
    if (isShuttingDown) return;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.setState('connecting', `Connecting to ${this.host}:${this.port}`);

    const worker = new Worker('./botWorker.js', {
      workerData: {
        username: this.username,
        botIndex: this.botIndex,
        host: this.host,
        port: this.port,
        version: this.version,
        ffa: Boolean(config.bots?.FFA),
        debug: Boolean(config.bots?.Debug || process.env.DEBUG === '1' || process.env.DEBUG === 'true'),
      },
    });
    this.worker = worker;

    worker.on('message', (message) => {
      if (this.worker !== worker) return;

      switch (message.type) {
        case 'botReady':
          this.setState('ready', 'Worker initialized');
          console.log(`[${this.username}] Worker initialized`);
          appendDebugLog(`[${this.username}][WORKER] Worker initialized`);
          break;
        case 'spawn':
          this.reconnectAttempts = 0;
          this.setState('spawned', 'Spawned in world');
          console.log(`[${this.username}] Spawned in world`);
          appendDebugLog(`[${this.username}][WORKER] Spawned in world`);
          break;
        case 'debugLog':
          if (message.entry) appendDebugLog(message.entry);
          break;
        case 'tactics':
          this.strategy = message.strategy || 'adaptive';
          this.updatedAt = new Date().toISOString();
          break;
        case 'kicked':
          this.setState('kicked', `Kicked: ${message.reason}`);
          console.log(`[${this.username}] Kicked: ${message.reason}`);
          appendDebugLog(`[${this.username}][WORKER] Kicked: ${message.reason}`);
          break;
        case 'end':
          this.setState('disconnected', `Disconnected: ${message.reason}`);
          console.log(`[${this.username}] Disconnected: ${message.reason}`);
          appendDebugLog(`[${this.username}][WORKER] Disconnected: ${message.reason}`);
          this.reconnect();
          break;
        case 'error':
          this.setState('error', `Error: ${message.error}`);
          console.error(`[${this.username}] Worker encountered an error:`, message.error);
          appendDebugLog(`[${this.username}][ERROR] ${message.error}`);
          this.reconnect();
          break;
        default:
          break;
      }
    });

    worker.on('error', (err) => {
      if (this.worker !== worker) return;
      const msg = err?.message || String(err);
      this.setState('error', `Worker thread error: ${msg}`);
      console.error(`[${this.username}] Worker thread error:`, msg);
      this.reconnect();
    });

    worker.on('exit', (code) => {
      if (this.worker !== worker) return;
      this.worker = null;
      if (!isShuttingDown && code !== 0 && !this.reconnectTimer) {
        this.setState('exited', `Worker exited with code ${code}`);
        console.warn(`[${this.username}] Worker exited with code ${code}`);
        this.reconnect();
      }
    });
  }

  reconnect() {
    if (isShuttingDown || this.reconnectTimer) return;

    if (this.worker) {
      const oldWorker = this.worker;
      this.worker = null;
      oldWorker.terminate().catch(() => {});
    }

    this.reconnectAttempts += 1;
    const delay = Math.min(30000, Math.max(5000, this.reconnectAttempts * 5000));

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      console.log(`[${this.username}] Attempting to reconnect (attempt #${this.reconnectAttempts})...`);
      this.initBot();
    }, delay);
  }

  destroy() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.worker) {
      const w = this.worker;
      this.worker = null;
      return w.terminate().catch(() => {});
    }
    return Promise.resolve();
  }

  toJSON() {
    return {
      username: this.username,
      strategy: this.strategy,
      host: this.host,
      port: this.port,
      version: this.version,
      status: this.status,
      lastEvent: this.lastEvent,
      reconnectAttempts: this.reconnectAttempts,
      updatedAt: this.updatedAt,
    };
  }
}

async function spawnBots() {
  const prefix = config.bots?.Username || 'jn';
  for (let i = 0; i < NUM_BOTS; i++) {
    if (isShuttingDown) break;
    const username = `${prefix}${i + 1}`;
    console.log(`${username} Attempting to connect`);
    new MCBot(username, i);
    if (i < NUM_BOTS - 1 && SPAWN_DELAY > 0) {
      await sleep(SPAWN_DELAY);
    }
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderStatusHtml() {
  const serverLabel = escapeHtml(`${config.server.host}:${config.server.port}`);
  const versionLabel = escapeHtml(config.bots.Version);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Prismarine Multithreading</title>
  <style>
    body { font-family: monospace; margin: 24px; background: #111; color: #eee; }
    h1 { margin-bottom: 8px; }
    .meta { color: #aaa; margin-bottom: 16px; }
    table { border-collapse: collapse; width: 100%; max-width: 900px; }
    th, td { border: 1px solid #333; padding: 8px 12px; text-align: left; }
    th { background: #1c1c1c; }
  </style>
</head>
<body>
  <h1>Prismarine Multithreading</h1>
  <div class="meta">Target Server: ${serverLabel} | Version: ${versionLabel} | Bots: ${NUM_BOTS}</div>
  <table>
    <thead>
      <tr>
        <th>Username</th>
        <th>Strategy</th>
        <th>Status</th>
        <th>Last Event</th>
        <th>Reconnects</th>
        <th>Updated</th>
      </tr>
    </thead>
    <tbody id="bots-body">
      <tr><td colspan="6">Loading worker status...</td></tr>
    </tbody>
  </table>
  <script>
    function createCell(text) {
      const td = document.createElement('td');
      td.textContent = text == null ? '' : String(text);
      return td;
    }

    async function refresh() {
      try {
        const res = await fetch('/api/status');
        const data = await res.json();
        const tbody = document.getElementById('bots-body');
        tbody.innerHTML = '';

        if (!data.bots || data.bots.length === 0) {
          const row = document.createElement('tr');
          const cell = document.createElement('td');
          cell.colSpan = 6;
          cell.textContent = 'Spawning bot workers...';
          row.appendChild(cell);
          tbody.appendChild(row);
          return;
        }

        for (const bot of data.bots) {
          const row = document.createElement('tr');
          row.appendChild(createCell(bot.username));
          row.appendChild(createCell(bot.strategy));
          row.appendChild(createCell(bot.status));
          row.appendChild(createCell(bot.lastEvent));
          row.appendChild(createCell(bot.reconnectAttempts));
          row.appendChild(createCell(bot.updatedAt));
          tbody.appendChild(row);
        }
      } catch (err) {
        console.error(err);
      }
    }

    refresh();
    setInterval(refresh, 2000);
  </script>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', activeWorkers: bots.length }));
    return;
  }

  if (req.url === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      server: config.server,
      botsConfig: config.bots,
      optimizations: config.Optimizations,
      bots: bots.map((b) => b.toJSON()),
    }));
    return;
  }

  if (req.url && req.url.startsWith('/api/logs')) {
    const urlObj = new URL(req.url, 'http://localhost');
    const botFilter = urlObj.searchParams.get('bot') || '';
    const limit = Math.max(1, Math.min(600, Number(urlObj.searchParams.get('limit')) || 200));
    const filtered = botFilter
      ? recentDebugLogs.filter((line) => line.includes(`[${botFilter}]`))
      : recentDebugLogs;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      logFile: DEBUG_LOG_FILE,
      count: Math.min(limit, filtered.length),
      logs: filtered.slice(-limit),
    }));
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(renderStatusHtml());
});

async function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`Received ${signal}, shutting down workers...`);
  await Promise.all(bots.map((b) => b.destroy()));
  server.close(() => process.exit(0));
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

server.listen(PORT, HOST, () => {
  console.log(`Prismarine-Multithreading status server listening on http://${HOST}:${PORT}`);
  spawnBots();
});
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');
const config = require('./JSONS/config.json');

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const NUM_BOTS = Math.max(1, Number(config.bots?.NumberOfBotsToSpawn) || 1);
const SPAWN_DELAY = Math.max(0, Number(config.Optimizations?.SpawnDelay) || 5000);

const LOG_DIR = path.join(__dirname, 'logs');
const DEBUG_LOG_FILE = path.join(LOG_DIR, 'debug.log');
const MAX_LOG_BYTES = 5 * 1024 * 1024;
const MAX_MEMORY_LOGS = 3000;
const recentDebugLogs = [];

try {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  if (fs.existsSync(DEBUG_LOG_FILE) && fs.statSync(DEBUG_LOG_FILE).size > MAX_LOG_BYTES) {
    const existing = fs.readFileSync(DEBUG_LOG_FILE, 'utf8').split('\n').slice(-2500).join('\n');
    fs.writeFileSync(DEBUG_LOG_FILE, existing + '\n', 'utf8');
  }
  fs.appendFileSync(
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
      const tail = recentDebugLogs.slice(-2500).join('\n') + '\n';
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
let botsEnabled = true;
let spawnSessionId = 0;
let lifecycleChain = Promise.resolve();

function readCpuTimesAggregate() {
  const cpus = os.cpus() || [];
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.irq + t.idle;
  }
  return { idle, total, cores: Math.max(1, cpus.length) };
}

function readSystemMemoryStats() {
  const fallbackTotal = os.totalmem();
  const fallbackFree = os.freemem();
  let totalBytes = fallbackTotal;
  let availableBytes = fallbackFree;

  try {
    if (fs.existsSync('/proc/meminfo')) {
      const meminfo = fs.readFileSync('/proc/meminfo', 'utf8');
      const totalMatch = meminfo.match(/^MemTotal:\s+(\d+)\s+kB/m);
      const availMatch = meminfo.match(/^MemAvailable:\s+(\d+)\s+kB/m);
      if (totalMatch) totalBytes = Number(totalMatch[1]) * 1024;
      if (availMatch) availableBytes = Number(availMatch[1]) * 1024;
    }
  } catch (_) {
    // Fall back to os.totalmem / os.freemem
  }

  const usedBytes = Math.max(0, totalBytes - availableBytes);
  const usedPercent = totalBytes > 0 ? (usedBytes / totalBytes) * 100 : 0;
  return {
    totalMB: Math.round(totalBytes / 1048576),
    usedMB: Math.round(usedBytes / 1048576),
    availableMB: Math.round(availableBytes / 1048576),
    usedPercent: Number(usedPercent.toFixed(1)),
  };
}

let prevSysCpu = readCpuTimesAggregate();
let prevProcCpu = process.cpuUsage();
let prevCpuSampleHr = process.hrtime.bigint();
let latestCpuSnapshot = {
  systemPercent: 0,
  processPercent: 0,
  processSingleCorePercent: 0,
  cores: prevSysCpu.cores,
  loadAvg1m: Number((os.loadavg()?.[0] || 0).toFixed(2)),
};

function sampleCpuMetrics() {
  const nowSys = readCpuTimesAggregate();
  const nowHr = process.hrtime.bigint();
  const elapsedUs = Number(nowHr - prevCpuSampleHr) / 1000;
  const procDelta = process.cpuUsage(prevProcCpu);

  const sysTotalDelta = nowSys.total - prevSysCpu.total;
  const sysIdleDelta = nowSys.idle - prevSysCpu.idle;
  const sysPct = sysTotalDelta > 0
    ? Math.max(0, Math.min(100, ((sysTotalDelta - sysIdleDelta) / sysTotalDelta) * 100))
    : latestCpuSnapshot.systemPercent;

  const procTotalUs = procDelta.user + procDelta.system;
  const corePct = elapsedUs > 0 ? Math.max(0, (procTotalUs / elapsedUs) * 100) : latestCpuSnapshot.processSingleCorePercent;
  const procNormPct = Math.max(0, Math.min(100, corePct / nowSys.cores));

  prevSysCpu = nowSys;
  prevProcCpu = process.cpuUsage();
  prevCpuSampleHr = nowHr;

  latestCpuSnapshot = {
    systemPercent: Number(sysPct.toFixed(1)),
    processPercent: Number(procNormPct.toFixed(1)),
    processSingleCorePercent: Number(corePct.toFixed(1)),
    cores: nowSys.cores,
    loadAvg1m: Number((os.loadavg()?.[0] || 0).toFixed(2)),
  };

  for (const bot of bots) {
    bot.sampleWorkerCpu();
  }
}

const cpuTimer = setInterval(sampleCpuMetrics, 1500);
if (typeof cpuTimer.unref === 'function') cpuTimer.unref();

function getSystemTelemetry() {
  const mem = process.memoryUsage();
  const sysMem = readSystemMemoryStats();
  const rssMB = Number((mem.rss / 1048576).toFixed(1));
  const heapUsedMB = Number((mem.heapUsed / 1048576).toFixed(1));
  const heapTotalMB = Number((mem.heapTotal / 1048576).toFixed(1));
  const rssOfSystemPercent = sysMem.totalMB > 0
    ? Number(((rssMB / sysMem.totalMB) * 100).toFixed(1))
    : 0;

  return {
    uptimeSec: Math.round(process.uptime()),
    cpu: latestCpuSnapshot,
    memory: {
      system: sysMem,
      process: {
        rssMB,
        heapUsedMB,
        heapTotalMB,
        rssOfSystemPercent,
      },
    },
  };
}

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
    this.lastElu = null;
    this.cpuPercent = 0;
    this.heapUsedMB = 0;
    this.heapTotalMB = 0;
    this.pingMs = null;
    this.updatedAt = new Date().toISOString();

    bots.push(this);
    this.initBot();
  }

  sampleWorkerCpu() {
    if (!this.worker?.performance?.eventLoopUtilization) {
      this.cpuPercent = 0;
      return;
    }
    try {
      const current = this.worker.performance.eventLoopUtilization();
      const delta = this.lastElu
        ? this.worker.performance.eventLoopUtilization(current, this.lastElu)
        : current;
      this.lastElu = current;
      this.cpuPercent = Number(Math.max(0, Math.min(100, (delta.utilization || 0) * 100)).toFixed(1));
    } catch (_) {
      // Worker may be shutting down
    }
  }

  setState(status, lastEvent) {
    this.status = status;
    this.lastEvent = lastEvent;
    this.updatedAt = new Date().toISOString();
  }

  initBot() {
    if (isShuttingDown || !botsEnabled) return;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.setState('connecting', `Connecting to ${this.host}:${this.port}`);
    this.lastElu = null;
    this.cpuPercent = 0;

    const password = config.bots?.Password || 'BotPass1234';

    const worker = new Worker('./botWorker.js', {
      workerData: {
        username: this.username,
        botIndex: this.botIndex,
        host: this.host,
        port: this.port,
        version: this.version,
        password,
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
        case 'auth':
          this.lastEvent = message.detail || 'Authenticating';
          this.updatedAt = new Date().toISOString();
          console.log(`[${this.username}] ${this.lastEvent}`);
          appendDebugLog(`[${this.username}][AUTH] ${this.lastEvent}`);
          break;
        case 'metrics':
          if (typeof message.heapUsedMB === 'number') this.heapUsedMB = message.heapUsedMB;
          if (typeof message.heapTotalMB === 'number') this.heapTotalMB = message.heapTotalMB;
          if (typeof message.pingMs === 'number') this.pingMs = message.pingMs;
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
          if (message.transient) {
            this.setState('reconnecting', `Connection retry: ${message.error}`);
            console.warn(`[${this.username}] Transient connection error: ${message.error}`);
            appendDebugLog(`[${this.username}][CONN] ${message.error}`);
          } else {
            this.setState('error', `Error: ${message.error}`);
            console.error(`[${this.username}] Worker encountered an error:`, message.error);
            appendDebugLog(`[${this.username}][ERROR] ${message.error}`);
          }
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
      this.lastElu = null;
      this.cpuPercent = 0;
      if (!isShuttingDown && botsEnabled && code !== 0 && !this.reconnectTimer) {
        this.setState('exited', `Worker exited with code ${code}`);
        console.warn(`[${this.username}] Worker exited with code ${code}`);
        this.reconnect();
      }
    });
  }

  reconnect() {
    if (isShuttingDown || !botsEnabled || this.reconnectTimer) return;

    if (this.worker) {
      const oldWorker = this.worker;
      this.worker = null;
      this.lastElu = null;
      this.cpuPercent = 0;
      oldWorker.terminate().catch(() => {});
    }

    this.reconnectAttempts += 1;
    const delay = Math.min(30000, Math.max(5000, this.reconnectAttempts * 5000));

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (isShuttingDown || !botsEnabled) return;
      console.log(`[${this.username}] Attempting to reconnect (attempt #${this.reconnectAttempts})...`);
      this.initBot();
    }, delay);
  }

  async stopBot() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.worker) {
      const w = this.worker;
      this.worker = null;
      this.lastElu = null;
      this.cpuPercent = 0;
      this.heapUsedMB = 0;
      this.heapTotalMB = 0;
      this.pingMs = null;
      try {
        w.postMessage({ type: 'disconnect' });
      } catch (_) {}
      await sleep(120);
      await w.terminate().catch(() => {});
    }
    this.setState('stopped', 'Stopped by user');
  }

  destroy() {
    return this.stopBot();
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
      cpuPercent: this.cpuPercent,
      heapUsedMB: this.heapUsedMB,
      heapTotalMB: this.heapTotalMB,
      pingMs: this.pingMs,
      updatedAt: this.updatedAt,
    };
  }
}

async function spawnBots(sessionId = spawnSessionId) {
  const prefix = config.bots?.Username || 'hnn';
  for (let i = 0; i < NUM_BOTS; i++) {
    if (isShuttingDown || !botsEnabled || sessionId !== spawnSessionId) break;
    const username = `${prefix}${i + 1}`;
    console.log(`${username} Attempting to connect`);
    new MCBot(username, i);
    if (i < NUM_BOTS - 1 && SPAWN_DELAY > 0) {
      const deadline = Date.now() + SPAWN_DELAY;
      while (Date.now() < deadline) {
        if (isShuttingDown || !botsEnabled || sessionId !== spawnSessionId) return;
        await sleep(Math.min(200, deadline - Date.now()));
      }
    }
  }
}

function runLifecycleTask(task) {
  lifecycleChain = lifecycleChain.then(task, task);
  return lifecycleChain;
}

function stopAllBots() {
  return runLifecycleTask(async () => {
    botsEnabled = false;
    spawnSessionId += 1;
    console.log('[SYSTEM] Stopping all bots from dashboard...');
    appendDebugLog('[SYSTEM] Stopping all bots from dashboard');
    await Promise.all(bots.map((b) => b.stopBot()));
  });
}

function startAllBots() {
  return runLifecycleTask(async () => {
    if (isShuttingDown) return;
    if (botsEnabled && bots.some((b) => b.worker || b.reconnectTimer)) {
      return;
    }
    botsEnabled = true;
    const sessionId = ++spawnSessionId;
    await Promise.all(bots.map((b) => b.stopBot()));
    bots.length = 0;
    console.log('[SYSTEM] Starting all bots from dashboard...');
    appendDebugLog('[SYSTEM] Starting all bots from dashboard');
    spawnBots(sessionId).catch((err) => {
      console.error('Failed to spawn bots:', err?.message || err);
    });
  });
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
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #0b1120;
      --surface: #0f172a;
      --surface-alt: #131c31;
      --border: #1e293b;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --dim: #64748b;
      --ok: #22c55e;
      --warn: #f59e0b;
      --err: #ef4444;
      --accent: #38bdf8;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px 24px 40px;
      background: var(--bg);
      color: var(--text);
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 14px;
      line-height: 1.5;
      letter-spacing: 0.01em;
    }
    .container { max-width: 1120px; margin: 0 auto; }
    .topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 18px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 24px;
    }
    h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 700;
      letter-spacing: -0.015em;
      color: var(--text);
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .sep { color: var(--dim); }
    .section-title {
      margin: 0 0 12px;
      font-size: 14px;
      font-weight: 600;
      color: var(--muted);
    }
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 28px;
    }
    @media (max-width: 900px) {
      .metrics-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 520px) {
      .metrics-grid { grid-template-columns: 1fr; }
    }
    .metric-card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 16px;
    }
    .metric-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
    }
    .metric-label {
      font-size: 13px;
      font-weight: 500;
      color: var(--muted);
    }
    .metric-state {
      font-size: 12px;
      font-weight: 600;
    }
    .state-ok { color: var(--ok); }
    .state-warn { color: var(--warn); }
    .state-err { color: var(--err); }
    .metric-value {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 26px;
      font-weight: 600;
      line-height: 1.2;
      color: var(--text);
      margin-bottom: 10px;
    }
    .meter-track {
      height: 5px;
      width: 100%;
      background: #1e293b;
      border-radius: 999px;
      overflow: hidden;
      margin-bottom: 10px;
    }
    .meter-fill {
      height: 100%;
      width: 100%;
      transform-origin: left center;
      transform: scaleX(0);
      transition: transform 200ms cubic-bezier(0.16, 1, 0.3, 1);
      background: var(--ok);
    }
    .meter-fill.state-warn { background: var(--warn); }
    .meter-fill.state-err { background: var(--err); }
    .metric-sub {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 12px;
      color: var(--dim);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .table-wrap {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th, td {
      padding: 10px 14px;
      border-bottom: 1px solid var(--border);
      text-align: left;
      white-space: nowrap;
    }
    th {
      background: var(--surface-alt);
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
    }
    tr:last-child td { border-bottom: none; }
    tbody tr:hover { background: rgba(255, 255, 255, 0.02); }
    .num {
      text-align: right;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
    }
    .mono {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
      font-size: 12px;
    }
    .truncate {
      max-width: 240px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .error-banner {
      display: none;
      margin-bottom: 16px;
      padding: 10px 14px;
      border: 1px solid rgba(239, 68, 68, 0.4);
      background: rgba(239, 68, 68, 0.08);
      color: #fecaca;
      border-radius: 8px;
      font-size: 13px;
    }
    .topbar-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px;
    }
    .bot-controls {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .btn {
      appearance: none;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      padding: 7px 14px;
      border-radius: 6px;
      cursor: pointer;
      transition: background 140ms ease, border-color 140ms ease, opacity 140ms ease;
    }
    .btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .btn-start {
      background: rgba(34, 197, 94, 0.14);
      border-color: rgba(34, 197, 94, 0.45);
      color: #86efac;
    }
    .btn-start:hover:not(:disabled) {
      background: rgba(34, 197, 94, 0.24);
    }
    .btn-stop {
      background: rgba(239, 68, 68, 0.14);
      border-color: rgba(239, 68, 68, 0.45);
      color: #fca5a5;
    }
    .btn-stop:hover:not(:disabled) {
      background: rgba(239, 68, 68, 0.24);
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="topbar">
      <h1>Prismarine Multithreading</h1>
      <div class="topbar-right">
        <div class="meta">
          <span>${serverLabel}</span>
          <span class="sep" aria-hidden="true">&middot;</span>
          <span>MC ${versionLabel}</span>
          <span class="sep" aria-hidden="true">&middot;</span>
          <span id="meta-workers">${NUM_BOTS} workers</span>
          <span class="sep" aria-hidden="true">&middot;</span>
          <span id="meta-uptime">Uptime --</span>
        </div>
        <div class="bot-controls">
          <button id="btn-start" class="btn btn-start" type="button" onclick="controlBots('start')">Start Bots</button>
          <button id="btn-stop" class="btn btn-stop" type="button" onclick="controlBots('stop')">Stop All Bots</button>
        </div>
      </div>
    </header>

    <div id="error-banner" class="error-banner" role="status"></div>

    <h2 class="section-title">System &amp; Runtime Resources</h2>
    <section class="metrics-grid" aria-label="Resource utilization">
      <div class="metric-card">
        <div class="metric-head">
          <span class="metric-label">System CPU</span>
          <span id="sys-cpu-state" class="metric-state state-ok">Nominal</span>
        </div>
        <div id="sys-cpu-val" class="metric-value">--%</div>
        <div class="meter-track"><div id="sys-cpu-bar" class="meter-fill"></div></div>
        <div id="sys-cpu-sub" class="metric-sub">Sampling cores...</div>
      </div>

      <div class="metric-card">
        <div class="metric-head">
          <span class="metric-label">Node Process CPU</span>
          <span id="proc-cpu-state" class="metric-state state-ok">Nominal</span>
        </div>
        <div id="proc-cpu-val" class="metric-value">--%</div>
        <div class="meter-track"><div id="proc-cpu-bar" class="meter-fill"></div></div>
        <div id="proc-cpu-sub" class="metric-sub">All workers + server</div>
      </div>

      <div class="metric-card">
        <div class="metric-head">
          <span class="metric-label">System Memory</span>
          <span id="sys-mem-state" class="metric-state state-ok">Nominal</span>
        </div>
        <div id="sys-mem-val" class="metric-value">--%</div>
        <div class="meter-track"><div id="sys-mem-bar" class="meter-fill"></div></div>
        <div id="sys-mem-sub" class="metric-sub">Sampling host RAM...</div>
      </div>

      <div class="metric-card">
        <div class="metric-head">
          <span class="metric-label">Process Memory (RSS)</span>
          <span id="proc-mem-state" class="metric-state state-ok">Nominal</span>
        </div>
        <div id="proc-mem-val" class="metric-value">-- MB</div>
        <div class="meter-track"><div id="proc-mem-bar" class="meter-fill"></div></div>
        <div id="proc-mem-sub" class="metric-sub">Main heap -- MB</div>
      </div>
    </section>

    <h2 class="section-title">Bot Workers</h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Username</th>
            <th>Strategy</th>
            <th>Status</th>
            <th class="num">Worker CPU</th>
            <th class="num">Heap Used</th>
            <th>Last Event</th>
            <th class="num">Reconnects</th>
            <th class="num">Updated</th>
          </tr>
        </thead>
        <tbody id="bots-body">
          <tr><td colspan="8">Loading worker status...</td></tr>
        </tbody>
      </table>
    </div>
  </div>

  <script>
    function createCell(text, cls) {
      const td = document.createElement('td');
      if (cls) td.className = cls;
      td.textContent = text == null ? '' : String(text);
      return td;
    }

    function formatUptime(sec) {
      if (!Number.isFinite(sec)) return '--';
      const h = Math.floor(sec / 3600);
      const m = Math.floor((sec % 3600) / 60);
      const s = sec % 60;
      if (h > 0) return h + 'h ' + m + 'm';
      if (m > 0) return m + 'm ' + s + 's';
      return s + 's';
    }

    function applySeverity(el, barEl, pct) {
      const level = pct >= 85 ? 'err' : pct >= 65 ? 'warn' : 'ok';
      const label = level === 'err' ? 'High' : level === 'warn' ? 'Elevated' : 'Nominal';
      el.textContent = label;
      el.className = 'metric-state state-' + level;
      barEl.className = 'meter-fill' + (level === 'ok' ? '' : ' state-' + level);
      const scale = Math.max(0, Math.min(1, pct / 100));
      barEl.style.transform = 'scaleX(' + scale.toFixed(3) + ')';
    }

    function updateTelemetry(sys) {
      if (!sys) return;
      document.getElementById('meta-uptime').textContent = 'Uptime ' + formatUptime(sys.uptimeSec);

      const cpu = sys.cpu || {};
      const sysPct = Number(cpu.systemPercent || 0);
      const procPct = Number(cpu.processPercent || 0);
      const procCorePct = Number(cpu.processSingleCorePercent || 0);

      document.getElementById('sys-cpu-val').textContent = sysPct.toFixed(1) + '%';
      document.getElementById('sys-cpu-sub').textContent =
        (cpu.cores || 1) + ' cores · load ' + Number(cpu.loadAvg1m || 0).toFixed(2);
      applySeverity(
        document.getElementById('sys-cpu-state'),
        document.getElementById('sys-cpu-bar'),
        sysPct
      );

      document.getElementById('proc-cpu-val').textContent = procPct.toFixed(1) + '%';
      document.getElementById('proc-cpu-sub').textContent =
        procCorePct.toFixed(1) + '% single-core eq.';
      applySeverity(
        document.getElementById('proc-cpu-state'),
        document.getElementById('proc-cpu-bar'),
        procPct
      );

      const mem = sys.memory || {};
      const sysMem = mem.system || {};
      const procMem = mem.process || {};
      const memPct = Number(sysMem.usedPercent || 0);

      document.getElementById('sys-mem-val').textContent = memPct.toFixed(1) + '%';
      document.getElementById('sys-mem-sub').textContent =
        (sysMem.usedMB || 0) + ' / ' + (sysMem.totalMB || 0) + ' MB used';
      applySeverity(
        document.getElementById('sys-mem-state'),
        document.getElementById('sys-mem-bar'),
        memPct
      );

      const rssMB = Number(procMem.rssMB || 0);
      const rssPct = Number(procMem.rssOfSystemPercent || 0);
      document.getElementById('proc-mem-val').textContent = rssMB.toFixed(0) + ' MB';
      document.getElementById('proc-mem-sub').textContent =
        'Main heap ' + Number(procMem.heapUsedMB || 0).toFixed(1) + ' / ' + Number(procMem.heapTotalMB || 0).toFixed(1) + ' MB';
      applySeverity(
        document.getElementById('proc-mem-state'),
        document.getElementById('proc-mem-bar'),
        rssPct
      );
    }

    let controlBusy = false;

    function syncControlButtons(botsEnabled) {
      if (controlBusy) return;
      const startBtn = document.getElementById('btn-start');
      const stopBtn = document.getElementById('btn-stop');
      startBtn.textContent = 'Start Bots';
      stopBtn.textContent = 'Stop All Bots';
      startBtn.disabled = Boolean(botsEnabled);
      stopBtn.disabled = !Boolean(botsEnabled);
    }

    async function controlBots(action) {
      if (controlBusy) return;
      controlBusy = true;
      const startBtn = document.getElementById('btn-start');
      const stopBtn = document.getElementById('btn-stop');
      const errBanner = document.getElementById('error-banner');
      startBtn.disabled = true;
      stopBtn.disabled = true;
      if (action === 'stop') stopBtn.textContent = 'Stopping...';
      else startBtn.textContent = 'Starting...';

      try {
        const res = await fetch('/api/bots/' + action, { method: 'POST' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        errBanner.style.display = 'none';
      } catch (err) {
        errBanner.textContent = 'Failed to ' + action + ' bots (' + (err.message || err) + ').';
        errBanner.style.display = 'block';
      } finally {
        controlBusy = false;
        await refresh();
      }
    }

    async function refresh() {
      const errBanner = document.getElementById('error-banner');
      try {
        const res = await fetch('/api/status');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        errBanner.style.display = 'none';

        syncControlButtons(data.botsEnabled !== false);
        updateTelemetry(data.system);

        const bots = data.bots || [];
        const spawnedCount = bots.filter((b) => b.status === 'spawned').length;
        document.getElementById('meta-workers').textContent =
          data.botsEnabled === false
            ? 'Stopped'
            : spawnedCount + '/' + bots.length + ' spawned';

        const tbody = document.getElementById('bots-body');
        tbody.innerHTML = '';

        if (bots.length === 0) {
          const row = document.createElement('tr');
          const cell = document.createElement('td');
          cell.colSpan = 8;
          cell.textContent = data.botsEnabled === false
            ? 'All bots stopped. Click Start Bots to join.'
            : 'Spawning bot workers...';
          row.appendChild(cell);
          tbody.appendChild(row);
          return;
        }

        for (const bot of bots) {
          const row = document.createElement('tr');
          const statusCls = bot.status === 'spawned'
            ? 'state-ok'
            : (bot.status === 'error' || bot.status === 'kicked' || bot.status === 'exited' || bot.status === 'stopped')
              ? 'state-err'
              : 'state-warn';
          const updatedTime = bot.updatedAt ? new Date(bot.updatedAt).toLocaleTimeString() : '--';
          const cpuText = typeof bot.cpuPercent === 'number' ? bot.cpuPercent.toFixed(1) + '%' : '--';
          const heapText = bot.heapUsedMB > 0 ? bot.heapUsedMB.toFixed(1) + ' MB' : '--';

          row.appendChild(createCell(bot.username, 'mono'));
          row.appendChild(createCell(bot.strategy));
          row.appendChild(createCell(bot.status, statusCls));
          row.appendChild(createCell(cpuText, 'num'));
          row.appendChild(createCell(heapText, 'num'));
          row.appendChild(createCell(bot.lastEvent, 'truncate'));
          row.appendChild(createCell(bot.reconnectAttempts, 'num'));
          row.appendChild(createCell(updatedTime, 'num'));
          tbody.appendChild(row);
        }
      } catch (err) {
        errBanner.textContent = 'Unable to refresh worker status (' + (err.message || err) + ').';
        errBanner.style.display = 'block';
      }
    }

    refresh();
    setInterval(refresh, 2000);
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', botsEnabled, activeWorkers: bots.length }));
    return;
  }

  if (req.url === '/api/bots/stop' && req.method === 'POST') {
    await stopAllBots();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, botsEnabled, bots: bots.map((b) => b.toJSON()) }));
    return;
  }

  if (req.url === '/api/bots/start' && req.method === 'POST') {
    await startAllBots();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, botsEnabled, bots: bots.map((b) => b.toJSON()) }));
    return;
  }

  if (req.url === '/api/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      botsEnabled,
      server: config.server,
      botsConfig: config.bots,
      optimizations: config.Optimizations,
      system: getSystemTelemetry(),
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
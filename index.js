const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Worker } = require('worker_threads');
const config = require('./JSONS/config.json');
const { summarizeBotForTable, readOpponentProfilesFile } = require('./JS/BotTelemetry.js');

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
    this.debugMode = Boolean(config.bots?.Debug || process.env.DEBUG === '1' || process.env.DEBUG === 'true');
    this.telemetry = null;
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
        case 'telemetry':
          if (message.telemetry) {
            this.telemetry = message.telemetry;
            if (typeof message.telemetry?.combat?.debugMode === 'boolean') {
              this.debugMode = message.telemetry.combat.debugMode;
            }
            if (typeof message.telemetry?.motion?.pingMs === 'number') {
              this.pingMs = message.telemetry.motion.pingMs;
            }
            this.updatedAt = new Date().toISOString();
          }
          break;
        case 'debugLog':
          if (message.entry) appendDebugLog(message.entry);
          break;
        case 'tactics':
          this.strategy = message.strategy || 'adaptive';
          this.updatedAt = new Date().toISOString();
          break;
        case 'kicked':
          this.telemetry = null;
          this.setState('kicked', `Kicked: ${message.reason}`);
          console.log(`[${this.username}] Kicked: ${message.reason}`);
          appendDebugLog(`[${this.username}][WORKER] Kicked: ${message.reason}`);
          break;
        case 'end':
          this.telemetry = null;
          this.setState('disconnected', `Disconnected: ${message.reason}`);
          console.log(`[${this.username}] Disconnected: ${message.reason}`);
          appendDebugLog(`[${this.username}][WORKER] Disconnected: ${message.reason}`);
          this.reconnect();
          break;
        case 'error':
          this.telemetry = null;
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
      this.telemetry = null;
      try {
        w.postMessage({ type: 'disconnect' });
      } catch (_) {}
      await sleep(120);
      await w.terminate().catch(() => {});
    }
    this.telemetry = null;
    this.setState('stopped', 'Stopped by user');
  }

  setDebugMode(enabled) {
    this.debugMode = Boolean(enabled);
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'setDebug', enabled: this.debugMode });
      } catch (_) {}
    }
    appendDebugLog(`[${this.username}][WORKER] Debug mode set to ${this.debugMode ? 'ON' : 'OFF'}`);
  }

  async forceReconnect() {
    await this.stopBot();
    if (!isShuttingDown && botsEnabled) {
      this.reconnectAttempts = 0;
      this.initBot();
    }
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
      debugMode: this.debugMode,
      summary: summarizeBotForTable(this.telemetry, { debugMode: this.debugMode }),
      updatedAt: this.updatedAt,
    };
  }

  toDetailJSON() {
    return {
      ...this.toJSON(),
      telemetry: this.telemetry,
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
  <title>Prismarine Control — Sword PvP Fleet Telemetry</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/dashboard.css" />
</head>
<body>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand-block">
        <h1 class="brand-title">Prismarine Control</h1>
        <div class="meta-line">
          <span>${serverLabel}</span>
          <span class="sep" aria-hidden="true">&middot;</span>
          <span>MC ${versionLabel}</span>
          <span class="sep" aria-hidden="true">&middot;</span>
          <span id="meta-workers">${NUM_BOTS} workers</span>
          <span class="sep" aria-hidden="true">&middot;</span>
          <span id="meta-uptime">Uptime --</span>
        </div>
      </div>
      <div class="topbar-actions">
        <nav class="nav-tabs" aria-label="Dashboard Views">
          <button type="button" class="nav-tab active" data-view="fleet">Fleet &amp; Inspector</button>
          <button type="button" class="nav-tab" data-view="profiles">Opponent Memory</button>
        </nav>
        <div class="bot-controls">
          <button id="btn-start" class="btn btn-start" type="button">Start Bots</button>
          <button id="btn-stop" class="btn btn-stop" type="button">Stop All Bots</button>
        </div>
      </div>
    </header>

    <div id="error-banner" class="error-banner" role="status"></div>

    <main>
      <section id="view-fleet">
        <div class="section-header">
          <h2 class="section-title">System &amp; Runtime Resources</h2>
        </div>
        <div class="metrics-grid" aria-label="Resource utilization">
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
              <span class="metric-label">Host Memory</span>
              <span id="sys-mem-state" class="metric-state state-ok">Nominal</span>
            </div>
            <div id="sys-mem-val" class="metric-value">--%</div>
            <div class="meter-track"><div id="sys-mem-bar" class="meter-fill"></div></div>
            <div id="sys-mem-sub" class="metric-sub">Sampling host RAM...</div>
          </div>

          <div class="metric-card">
            <div class="metric-head">
              <span class="metric-label">Process RSS</span>
              <span id="proc-mem-state" class="metric-state state-ok">Nominal</span>
            </div>
            <div id="proc-mem-val" class="metric-value">-- MB</div>
            <div class="meter-track"><div id="proc-mem-bar" class="meter-fill"></div></div>
            <div id="proc-mem-sub" class="metric-sub">Main heap -- MB</div>
          </div>
        </div>

        <div class="table-panel">
          <div class="table-toolbar">
            <div>
              <span class="section-title" style="color:var(--text)">Bot Roster</span>
              <span class="section-hint" style="margin-left:10px">Click any bot to inspect inventory, durability, vitals, and CombatAI</span>
            </div>
            <input id="fleet-search" class="table-search" type="search" placeholder="Filter bots or targets..." />
          </div>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Bot</th>
                  <th>Status</th>
                  <th class="num">Ping</th>
                  <th class="num">HP / Gaps</th>
                  <th class="num">Armor</th>
                  <th>Combat / Event</th>
                  <th class="num">Combo / Bal</th>
                  <th class="num">CPU / Heap</th>
                  <th class="num">Updated</th>
                </tr>
              </thead>
              <tbody id="bots-body">
                <tr><td colspan="9" class="state-dim">Loading worker status...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section id="view-profiles" style="display:none">
        <div class="table-panel" style="margin-bottom:16px">
          <div class="table-toolbar">
            <div>
              <span class="section-title" style="color:var(--text)">Saved Opponent Playstyle Memory</span>
              <span class="section-hint" style="margin-left:10px">Persisted counter-weights carried across rounds &amp; restarts</span>
            </div>
            <input id="profiles-search" class="table-search" type="search" placeholder="Search opponent or style..." />
          </div>
          <div class="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Detected Style</th>
                  <th>Adapted Counter</th>
                  <th class="num">Rounds</th>
                  <th class="num">Trades W / L</th>
                  <th class="num">Win Rate</th>
                  <th>Jump Reset</th>
                  <th class="num">Updated</th>
                </tr>
              </thead>
              <tbody id="profiles-body">
                <tr><td colspan="8" class="state-dim">Loading opponent profiles...</td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <div id="profile-detail-panel" class="panel-block" style="display:none"></div>
      </section>
    </main>
  </div>

  <div id="inspector-backdrop" class="inspector-backdrop"></div>
  <aside id="inspector-drawer" class="inspector-drawer" aria-hidden="true" aria-label="Bot Telemetry Inspector">
    <div class="inspector-head">
      <div class="inspector-title-group">
        <div id="insp-title" class="inspector-bot-title">--</div>
        <div id="insp-sub" class="inspector-sub">--</div>
      </div>
      <div class="inspector-head-actions">
        <button id="btn-insp-debug" type="button" class="btn btn-sm">Debug: OFF</button>
        <button id="btn-insp-reconnect" type="button" class="btn btn-sm">Reconnect</button>
        <button id="btn-insp-close" type="button" class="btn btn-sm">Close</button>
      </div>
    </div>
    <div class="inspector-tabs" role="tablist">
      <button type="button" class="insp-tab active" data-insp-tab="gear">Vitals &amp; Inventory</button>
      <button type="button" class="insp-tab" data-insp-tab="combat">Combat &amp; AI Brain</button>
      <button type="button" class="insp-tab" data-insp-tab="logs">Bot Logs</button>
    </div>
    <div id="inspector-body" class="inspector-body"></div>
  </aside>

  <script src="/dashboard.js"></script>
</body>
</html>`;
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 16384) raw = raw.slice(0, 16384);
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || '/', 'http://localhost');
  const pathname = urlObj.pathname;

  if (pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'ok', botsEnabled, activeWorkers: bots.length }));
    return;
  }

  if (pathname === '/dashboard.css') {
    const cssPath = path.join(__dirname, 'public', 'dashboard.css');
    try {
      const content = fs.readFileSync(cssPath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(content);
    } catch (_) {
      res.writeHead(404);
      res.end('Not found');
    }
    return;
  }

  if (pathname === '/dashboard.js') {
    const jsPath = path.join(__dirname, 'public', 'dashboard.js');
    try {
      const content = fs.readFileSync(jsPath, 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(content);
    } catch (_) {
      res.writeHead(404);
      res.end('Not found');
    }
    return;
  }

  if (pathname === '/api/bots/stop' && req.method === 'POST') {
    await stopAllBots();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, botsEnabled, bots: bots.map((b) => b.toJSON()) }));
    return;
  }

  if (pathname === '/api/bots/start' && req.method === 'POST') {
    await startAllBots();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, botsEnabled, bots: bots.map((b) => b.toJSON()) }));
    return;
  }

  const botActionMatch = pathname.match(/^\/api\/bots\/([^/]+)\/(debug|reconnect)$/);
  if (botActionMatch && req.method === 'POST') {
    const targetName = decodeURIComponent(botActionMatch[1]);
    const action = botActionMatch[2];
    const targetBot = bots.find((b) => b.username === targetName);
    if (!targetBot) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Bot not found' }));
      return;
    }
    if (action === 'debug') {
      const body = await readJsonBody(req);
      const next = typeof body.enabled === 'boolean' ? body.enabled : !targetBot.debugMode;
      targetBot.setDebugMode(next);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, username: targetBot.username, debugMode: targetBot.debugMode }));
      return;
    }
    if (action === 'reconnect') {
      await targetBot.forceReconnect();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, username: targetBot.username, status: targetBot.status }));
      return;
    }
  }

  const botDetailMatch = pathname.match(/^\/api\/bot\/([^/]+)$/);
  if (botDetailMatch) {
    const targetName = decodeURIComponent(botDetailMatch[1]);
    const targetBot = bots.find((b) => b.username === targetName);
    if (!targetBot) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Bot not found' }));
      return;
    }
    const botLogs = recentDebugLogs.filter((line) => line.includes(`[${targetBot.username}]`)).slice(-160);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ bot: targetBot.toDetailJSON(), logs: botLogs }));
    return;
  }

  if (pathname === '/api/profiles') {
    const profiles = readOpponentProfilesFile(path.join(__dirname, 'JSONS', 'opponent_profiles.json'));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ count: profiles.length, profiles }));
    return;
  }

  if (pathname === '/api/status') {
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

  if (pathname === '/api/logs') {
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
'use strict';

(function initDashboard() {
  const state = {
    view: 'fleet', // 'fleet' | 'profiles'
    selectedBot: null,
    inspectorTab: 'gear', // 'gear' | 'combat' | 'logs'
    inspectedSlot: null,
    searchFleet: '',
    searchProfiles: '',
    searchLogs: '',
    selectedProfileKey: null,
    controlBusy: false,
    latestStatus: null,
    latestBotDetail: null,
    latestProfiles: [],
    latestLogs: [],
  };

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  function formatTimeAgo(ts) {
    if (!ts) return '--';
    const sec = Math.max(0, Math.floor((Date.now() - Number(ts)) / 1000));
    if (sec < 60) return sec + 's ago';
    const m = Math.floor(sec / 60);
    if (m < 60) return m + 'm ago';
    const h = Math.floor(m / 60);
    return h + 'h ago';
  }

  function materialColor(name = '') {
    const n = String(name).toLowerCase();
    if (n.includes('netherite')) return { fill: '#6b656e', stroke: '#a19aa6' };
    if (n.includes('diamond')) return { fill: '#38bdf8', stroke: '#bae6fd' };
    if (n.includes('iron')) return { fill: '#cbd5e1', stroke: '#f8fafc' };
    if (n.includes('golden') || n.includes('gold')) return { fill: '#eab308', stroke: '#fef08a' };
    if (n.includes('chainmail')) return { fill: '#94a3b8', stroke: '#cbd5e1' };
    if (n.includes('stone')) return { fill: '#78716c', stroke: '#a8a29e' };
    if (n.includes('wooden') || n.includes('wood')) return { fill: '#a16207', stroke: '#ca8a04' };
    if (n.includes('turtle')) return { fill: '#22c55e', stroke: '#86efac' };
    return { fill: '#94a3b8', stroke: '#e2e8f0' };
  }

  function renderItemSvg(item, size = 22) {
    if (!item || !item.name) return '';
    const mat = materialColor(item.name);
    const cat = item.category || 'item';

    if (cat === 'sword') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M18.5 3.5L20.5 5.5L10.5 15.5L8.5 13.5L18.5 3.5Z" fill="${mat.fill}" stroke="${mat.stroke}" stroke-width="1.3"/>
        <path d="M6.5 12.5L11.5 17.5M6 18L4 20M8.5 15.5L6 18" stroke="#ca8a04" stroke-width="2" stroke-linecap="round"/>
      </svg>`;
    }
    if (cat === 'axe') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M13 5L19 6L17 12L12 10L13 5Z" fill="${mat.fill}" stroke="${mat.stroke}" stroke-width="1.3"/>
        <path d="M14 9L5 19" stroke="#a16207" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`;
    }
    if (cat === 'helmet') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 12C5 7.5 8 5 12 5C16 5 19 7.5 19 12V18H15V13H9V18H5V12Z" fill="${mat.fill}" stroke="${mat.stroke}" stroke-width="1.3"/>
      </svg>`;
    }
    if (cat === 'chestplate') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 6L9 5L12 8L15 5L19 6L20 11L17 12V19H7V12L4 11L5 6Z" fill="${mat.fill}" stroke="${mat.stroke}" stroke-width="1.3"/>
      </svg>`;
    }
    if (cat === 'leggings') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M6 5H18V19H14V11H10V19H6V5Z" fill="${mat.fill}" stroke="${mat.stroke}" stroke-width="1.3"/>
      </svg>`;
    }
    if (cat === 'boots') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 8H10V15H12V19H4V15H5V8ZM14 8H19V15H20V19H12V15H14V8Z" fill="${mat.fill}" stroke="${mat.stroke}" stroke-width="1.3"/>
      </svg>`;
    }
    if (cat === 'shield') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M6 4H18V13C18 17 12 20 12 20C12 20 6 17 6 13V4Z" fill="#78350f" stroke="#cbd5e1" stroke-width="1.8"/>
        <path d="M12 6V17" stroke="#b45309" stroke-width="1.4"/>
      </svg>`;
    }
    if (cat === 'totem') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M8 5H16V9H20V13H16V20H8V13H4V9H8V5Z" fill="#eab308" stroke="#fef08a" stroke-width="1.2"/>
        <rect x="9.5" y="8" width="1.8" height="1.8" fill="#22c55e"/>
        <rect x="12.7" y="8" width="1.8" height="1.8" fill="#22c55e"/>
      </svg>`;
    }
    if (cat === 'gapple') {
      const glow = item.name === 'enchanted_golden_apple' ? '#c084fc' : '#fef08a';
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M12 6C8.5 6 6 8.6 6 12.2C6 16.4 8.7 19.5 12 19.5C15.3 19.5 18 16.4 18 12.2C18 8.6 15.5 6 12 6Z" fill="#eab308" stroke="${glow}" stroke-width="1.4"/>
        <path d="M12 6V3.5M12 4.5L15 3.5" stroke="#22c55e" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`;
    }
    if (cat === 'potion') {
      const pot = String(item.potion || '').toLowerCase();
      let liq = '#a855f7';
      if (pot.includes('healing') || pot.includes('regeneration')) liq = '#ef4444';
      else if (pot.includes('swiftness')) liq = '#38bdf8';
      else if (pot.includes('strength')) liq = '#f97316';
      else if (pot.includes('fire_resistance')) liq = '#f59e0b';
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M10 4H14V7L17.5 11.5C18 12.3 18 13.4 17.6 14.4L16.5 18.5H7.5L6.4 14.4C6 13.4 6 12.3 6.5 11.5L10 7V4Z" fill="#0f172a" stroke="#cbd5e1" stroke-width="1.3"/>
        <path d="M7.6 13.5H16.4L15.6 17.5H8.4L7.6 13.5Z" fill="${liq}"/>
      </svg>`;
    }
    if (cat === 'cobweb') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4 4L20 20M20 4L4 20M12 3V21M3 12H21" stroke="#cbd5e1" stroke-width="1.2"/>
        <circle cx="12" cy="12" r="5" stroke="#94a3b8" stroke-width="1.2"/>
      </svg>`;
    }
    if (cat === 'pearl') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="6.5" fill="#0f766e" stroke="#5eead4" stroke-width="1.4"/>
        <circle cx="10" cy="10" r="1.8" fill="#99f6e4"/>
      </svg>`;
    }
    if (cat === 'xp') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M10 4H14V7L17 12V19H7V12L10 7V4Z" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.3"/>
        <rect x="8" y="13" width="8" height="5" fill="#84cc16"/>
      </svg>`;
    }
    if (cat === 'ranged' || cat === 'arrow') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M5 19L19 5M19 5H13M19 5V11" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>`;
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="5.5" y="5.5" width="13" height="13" rx="2" fill="#334155" stroke="#94a3b8" stroke-width="1.3"/>
    </svg>`;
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

  function updateSystemTelemetry(sys) {
    if (!sys) return;
    document.getElementById('meta-uptime').textContent = 'Uptime ' + formatUptime(sys.uptimeSec);

    const cpu = sys.cpu || {};
    const sysPct = Number(cpu.systemPercent || 0);
    const procPct = Number(cpu.processPercent || 0);
    const procCorePct = Number(cpu.processSingleCorePercent || 0);

    document.getElementById('sys-cpu-val').textContent = sysPct.toFixed(1) + '%';
    document.getElementById('sys-cpu-sub').textContent =
      (cpu.cores || 1) + ' cores · load ' + Number(cpu.loadAvg1m || 0).toFixed(2);
    applySeverity(document.getElementById('sys-cpu-state'), document.getElementById('sys-cpu-bar'), sysPct);

    document.getElementById('proc-cpu-val').textContent = procPct.toFixed(1) + '%';
    document.getElementById('proc-cpu-sub').textContent = procCorePct.toFixed(1) + '% single-core eq.';
    applySeverity(document.getElementById('proc-cpu-state'), document.getElementById('proc-cpu-bar'), procPct);

    const mem = sys.memory || {};
    const sysMem = mem.system || {};
    const procMem = mem.process || {};
    const memPct = Number(sysMem.usedPercent || 0);

    document.getElementById('sys-mem-val').textContent = memPct.toFixed(1) + '%';
    document.getElementById('sys-mem-sub').textContent =
      (sysMem.usedMB || 0) + ' / ' + (sysMem.totalMB || 0) + ' MB used';
    applySeverity(document.getElementById('sys-mem-state'), document.getElementById('sys-mem-bar'), memPct);

    const rssMB = Number(procMem.rssMB || 0);
    const rssPct = Number(procMem.rssOfSystemPercent || 0);
    document.getElementById('proc-mem-val').textContent = rssMB.toFixed(0) + ' MB';
    document.getElementById('proc-mem-sub').textContent =
      'Main heap ' + Number(procMem.heapUsedMB || 0).toFixed(1) + ' / ' + Number(procMem.heapTotalMB || 0).toFixed(1) + ' MB';
    applySeverity(document.getElementById('proc-mem-state'), document.getElementById('proc-mem-bar'), rssPct);
  }

  function statusTone(status) {
    if (status === 'spawned') return 'ok';
    if (status === 'error' || status === 'kicked' || status === 'exited' || status === 'stopped') return 'err';
    return 'warn';
  }

  function renderBotRoster(data) {
    const bots = data?.bots || [];
    const filter = state.searchFleet.trim().toLowerCase();
    const visibleBots = filter
      ? bots.filter(
          (b) =>
            b.username.toLowerCase().includes(filter) ||
            String(b.status || '').toLowerCase().includes(filter) ||
            String(b.summary?.targetUsername || '').toLowerCase().includes(filter)
        )
      : bots;

    const tbody = document.getElementById('bots-body');
    if (visibleBots.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="state-dim">${
        data?.botsEnabled === false
          ? 'All bots stopped. Select Start Bots to connect.'
          : filter
            ? 'No bot workers match "' + esc(filter) + '".'
            : 'Spawning bot workers...'
      }</td></tr>`;
      return;
    }

    tbody.innerHTML = visibleBots
      .map((bot) => {
        const s = bot.summary || {};
        const tone = statusTone(bot.status);
        const isSelected = state.selectedBot === bot.username;
        const pingText = typeof bot.pingMs === 'number' ? `${bot.pingMs} ms` : '--';

        let hpCell = '<span class="state-dim">--</span>';
        if (typeof s.health === 'number') {
          const hpTone = s.health <= 7 ? 'state-err' : s.health <= 12 ? 'state-warn' : 'state-ok';
          const absText = s.absorption > 0 ? ` <span class="state-gold">+${s.absorption.toFixed(1)}</span>` : '';
          hpCell = `<span class="${hpTone}">${s.health.toFixed(1)}</span>${absText} <span class="state-dim">/ ${s.gapples || 0}g</span>`;
        }

        let armorCell = '<span class="state-dim">--</span>';
        if (typeof s.armorPct === 'number') {
          const armTone = s.armorPct <= 25 ? 'state-err' : s.armorPct <= 55 ? 'state-warn' : 'state-ok';
          armorCell = `<span class="${armTone}">${s.armorPct.toFixed(0)}%</span>`;
          if (typeof s.lowestArmorPct === 'number' && s.lowestArmorPct < s.armorPct - 8) {
            armorCell += ` <span class="state-dim">(min ${s.lowestArmorPct.toFixed(0)}%)</span>`;
          }
        }

        let combatCell = `<span class="bot-sub-text">${esc(bot.lastEvent || '--')}</span>`;
        if (s.inCombat || (s.targetUsername && bot.status === 'spawned')) {
          const distStr = typeof s.targetDistance === 'number' ? ` ${s.targetDistance.toFixed(2)}b` : '';
          combatCell = `<span class="state-accent mono">${esc(s.swordState)}</span> <span class="state-dim">vs</span> <span class="mono">${esc(s.targetUsername || 'scan')}</span><span class="state-dim mono">${esc(distStr)}</span>`;
        } else if (bot.status === 'spawned') {
          combatCell = `<span class="mono state-dim">${esc(s.swordState || 'IDLE')}</span>`;
        }

        let balanceCell = '<span class="state-dim">--</span>';
        if (bot.status === 'spawned' || typeof s.health === 'number') {
          const bal = Number(s.recentTradeBalance || 0);
          const balCls = bal > 0 ? 'state-ok' : bal < 0 ? 'state-err' : 'state-dim';
          balanceCell = `<span class="mono">${s.comboStreak || 0}x</span> <span class="sep">·</span> <span class="mono ${balCls}">${bal >= 0 ? '+' : ''}${bal}</span>`;
        }

        const cpuText = typeof bot.cpuPercent === 'number' ? bot.cpuPercent.toFixed(1) + '%' : '--';
        const heapText = bot.heapUsedMB > 0 ? bot.heapUsedMB.toFixed(0) + 'MB' : '--';
        const updatedTime = bot.updatedAt ? new Date(bot.updatedAt).toLocaleTimeString() : '--';

        return `<tr class="bot-row${isSelected ? ' selected' : ''}" data-bot="${esc(bot.username)}">
          <td>
            <button type="button" class="bot-name-btn" data-select-bot="${esc(bot.username)}">
              <span class="status-dot dot-${tone}" aria-hidden="true"></span>
              <span>${esc(bot.username)}</span>
            </button>
          </td>
          <td class="state-${tone}">${esc(bot.status)}</td>
          <td class="num">${esc(pingText)}</td>
          <td class="num">${hpCell}</td>
          <td class="num">${armorCell}</td>
          <td class="truncate">${combatCell}</td>
          <td class="num">${balanceCell}</td>
          <td class="num">${esc(cpuText)} <span class="state-dim">/ ${esc(heapText)}</span></td>
          <td class="num state-dim">${esc(updatedTime)}</td>
        </tr>`;
      })
      .join('');
  }

  function renderHeartsHtml(hp, absorption) {
    const safeHp = Math.max(0, Math.min(20, Number(hp || 0)));
    const full = Math.floor(safeHp / 2);
    const half = safeHp - full * 2 >= 0.75 ? 1 : 0;
    let html = '';
    for (let i = 0; i < 10; i++) {
      let color = '#1e293b';
      if (i < full) color = '#ef4444';
      else if (i === full && half) color = '#f97316';
      html += `<svg class="heart-svg" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 10.5L1.8 6.5C0.8 5.5 0.8 3.8 1.9 2.8C2.9 1.9 4.4 2 5.4 3L6 3.7L6.6 3C7.6 2 9.1 1.9 10.1 2.8C11.2 3.8 11.2 5.5 10.2 6.5L6 10.5Z" fill="${color}"/></svg>`;
    }
    const absHearts = Math.ceil(Math.max(0, Number(absorption || 0)) / 2);
    for (let i = 0; i < Math.min(6, absHearts); i++) {
      html += `<svg class="heart-svg" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 10.5L1.8 6.5C0.8 5.5 0.8 3.8 1.9 2.8C2.9 1.9 4.4 2 5.4 3L6 3.7L6.6 3C7.6 2 9.1 1.9 10.1 2.8C11.2 3.8 11.2 5.5 10.2 6.5L6 10.5Z" fill="#eab308"/></svg>`;
    }
    return html;
  }

  function findSlotByNumber(telemetry, slotNum) {
    if (!telemetry?.inventory) return null;
    const inv = telemetry.inventory;
    const armorList = [inv.armor?.helmet, inv.armor?.chestplate, inv.armor?.leggings, inv.armor?.boots];
    for (const a of armorList) {
      if (a && a.slot === slotNum) return a;
    }
    if (inv.offhand && inv.offhand.slot === slotNum) return inv.offhand;
    for (const h of inv.hotbar || []) {
      if (h.slot === slotNum) return h.item;
    }
    for (const m of inv.main || []) {
      if (m.slot === slotNum) return m.item;
    }
    return null;
  }

  function renderInspectorVitalsAndGear(botRecord, t) {
    if (!t) {
      return `
        <div class="notice-box">
          <div>
            <strong>${esc(botRecord.username)}</strong> is currently <span class="state-${statusTone(botRecord.status)}">${esc(botRecord.status)}</span> (${esc(botRecord.lastEvent || 'waiting for connection')}).
            Live inventory, durability, and combat vitals stream automatically once spawned into the Minecraft world.
          </div>
        </div>
        <div class="combat-stats-grid">
          <div class="kv-cell"><div class="kv-label">Worker CPU</div><div class="kv-value mono">${typeof botRecord.cpuPercent === 'number' ? botRecord.cpuPercent.toFixed(1) + '%' : '--'}</div></div>
          <div class="kv-cell"><div class="kv-label">Heap Memory</div><div class="kv-value mono">${botRecord.heapUsedMB > 0 ? botRecord.heapUsedMB.toFixed(1) + ' MB' : '--'}</div></div>
          <div class="kv-cell"><div class="kv-label">Reconnects</div><div class="kv-value mono">${botRecord.reconnectAttempts || 0}</div></div>
          <div class="kv-cell"><div class="kv-label">Saved Opponents</div><div class="kv-value mono">${state.latestProfiles.length}</div></div>
        </div>
      `;
    }

    const v = t.vitals || {};
    const m = t.motion || {};
    const c = t.combat || {};
    const inv = t.inventory || {};
    const totals = inv.totals || {};

    const hpVal = typeof v.health === 'number' ? v.health.toFixed(1) : '--';
    const hpPct = typeof v.health === 'number' ? Math.max(0, Math.min(100, (v.health / 20) * 100)) : 0;
    const hpTone = v.health <= 7 ? 'err' : v.health <= 13 ? 'warn' : 'ok';

    const foodVal = typeof v.food === 'number' ? v.food.toFixed(0) : '--';
    const satVal = typeof v.saturation === 'number' ? v.saturation.toFixed(1) : '--';
    const foodPct = typeof v.food === 'number' ? Math.max(0, Math.min(100, (v.food / 20) * 100)) : 0;
    const foodTone = v.food <= 8 ? 'err' : v.food <= 16 ? 'warn' : 'ok';

    const activeHotbarItem = (inv.hotbar || [])[inv.activeHotbarIndex]?.item || null;

    const gearEntries = [
      ['Helmet', inv.armor?.helmet],
      ['Chestplate', inv.armor?.chestplate],
      ['Leggings', inv.armor?.leggings],
      ['Boots', inv.armor?.boots],
      ['Mainhand', activeHotbarItem],
      ['Offhand', inv.offhand],
    ];

    const gearHtml = gearEntries
      .map(([slotLabel, item]) => {
        if (!item) {
          return `<div class="gear-item">
            <div class="gear-item-top">
              <div class="gear-icon-box"><span class="state-dim mono">--</span></div>
              <div class="gear-meta">
                <div class="gear-slot-name">${esc(slotLabel)}</div>
                <div class="gear-item-name state-dim">Empty</div>
              </div>
            </div>
          </div>`;
        }
        const d = item.durability;
        const duraLine = d
          ? `<div class="gear-dura-line mono"><span>${d.current}/${d.max}</span><span class="state-${d.tone}">${d.pct.toFixed(0)}%</span></div>
             <div class="meter-track" style="margin-bottom:2px"><div class="meter-fill state-${d.tone}" style="transform:scaleX(${(d.pct / 100).toFixed(3)})"></div></div>`
          : `<div class="gear-dura-line mono"><span class="state-dim">Qty ${item.count}</span></div>`;
        const encLine = item.enchants?.length
          ? `<div class="gear-enchants" title="${esc(item.enchants.map((e) => e.label).join(', '))}">${esc(item.enchants.map((e) => e.label).join(' · '))}</div>`
          : '';
        return `<div class="gear-item">
          <div class="gear-item-top">
            <div class="gear-icon-box">${renderItemSvg(item, 22)}</div>
            <div class="gear-meta">
              <div class="gear-slot-name">${esc(slotLabel)}</div>
              <div class="gear-item-name" title="${esc(item.displayName)}">${esc(item.displayName)}</div>
            </div>
          </div>
          ${duraLine}
          ${encLine}
        </div>`;
      })
      .join('');

    const renderSlot = (entry, isHotbar = false) => {
      const item = entry.item;
      const slotNum = entry.slot;
      const isInspected = state.inspectedSlot === slotNum;
      const classes = [
        'inv-slot',
        isHotbar && entry.active ? 'active-hotbar' : '',
        isInspected ? 'inspected' : '',
      ]
        .filter(Boolean)
        .join(' ');

      if (!item) {
        return `<button type="button" class="${classes}" data-inv-slot="${slotNum}" aria-label="Empty slot ${slotNum}"></button>`;
      }

      const d = item.durability;
      const duraColor = d ? (d.tone === 'err' ? '#ef4444' : d.tone === 'warn' ? '#f59e0b' : '#22c55e') : null;
      const qtyHtml = item.count > 1 ? `<span class="inv-slot-qty">${item.count}</span>` : '';
      const glintHtml = item.enchants?.length ? '<span class="inv-slot-glint" aria-hidden="true"></span>' : '';
      const duraBar = d
        ? `<span class="inv-slot-dura"><span style="width:${d.pct.toFixed(0)}%;background:${duraColor}"></span></span>`
        : '';

      return `<button type="button" class="${classes}" data-inv-slot="${slotNum}" title="${esc(item.displayName)}">${renderItemSvg(item, 24)}${glintHtml}${qtyHtml}${duraBar}</button>`;
    };

    const inspectedItem = state.inspectedSlot != null
      ? findSlotByNumber(t, state.inspectedSlot)
      : activeHotbarItem;

    let slotDetailHtml = '<span class="state-dim">Click or hover any inventory slot to inspect enchantments, potion effects, and durability.</span>';
    if (inspectedItem) {
      const d = inspectedItem.durability
        ? `${inspectedItem.durability.current}/${inspectedItem.durability.max} (${inspectedItem.durability.pct.toFixed(1)}%)`
        : `Stack ×${inspectedItem.count}`;
      const pot = inspectedItem.potion ? ` · Potion: ${inspectedItem.potion.replace(/_/g, ' ')}` : '';
      const enc = inspectedItem.enchants?.length
        ? inspectedItem.enchants.map((e) => e.label).join(', ')
        : 'No enchantments';
      slotDetailHtml = `
        <div><strong>${esc(inspectedItem.displayName)}</strong> <span class="state-dim mono">slot ${inspectedItem.slot}</span>${esc(pot)}</div>
        <div class="mono"><span class="state-accent">${esc(d)}</span> <span class="sep">·</span> <span style="color:#a5b4fc">${esc(enc)}</span></div>
      `;
    }

    return `
      <div class="vitals-grid">
        <div class="vital-box">
          <div class="vital-top">
            <span class="vital-label">Health</span>
            <span class="vital-val mono state-${hpTone}">${hpVal}${v.absorption > 0 ? ` <span class="state-gold">+${v.absorption.toFixed(1)}</span>` : ''}</span>
          </div>
          <div class="hearts-row">${renderHeartsHtml(v.health, v.absorption)}</div>
          <div class="meter-track" style="margin-bottom:0"><div class="meter-fill state-${hpTone}" style="transform:scaleX(${(hpPct / 100).toFixed(3)})"></div></div>
        </div>
        <div class="vital-box">
          <div class="vital-top">
            <span class="vital-label">Hunger</span>
            <span class="vital-val mono state-${foodTone}">${foodVal}/20</span>
          </div>
          <div class="meter-track" style="margin:6px 0 6px"><div class="meter-fill state-${foodTone}" style="transform:scaleX(${(foodPct / 100).toFixed(3)})"></div></div>
          <div class="mono state-dim" style="font-size:11px">Sat ${satVal} · XP Lv ${v.xpLevel || 0} (${Number(v.xpProgress || 0).toFixed(0)}%)</div>
        </div>
        <div class="vital-box">
          <div class="vital-top">
            <span class="vital-label">Survival Engine</span>
            <span class="vital-val mono state-accent">Band ${c.band || 1}</span>
          </div>
          <div class="mono" style="font-size:12px;margin-bottom:4px">Phase: <strong>${esc(c.healingPhase || 'IDLE')}</strong></div>
          <div class="mono state-dim" style="font-size:11px">Danger ${Number(c.dangerScore || 0).toFixed(2)}${c.lethalPopCheck ? ' · LETHAL POP' : ''}${m.isEating ? ' · EATING' : ''}</div>
        </div>
      </div>

      <div class="panel-block">
        <div class="block-head">
          <span class="block-title">Equipped Armor &amp; Hands</span>
          <span class="mono state-dim" style="font-size:11px">Avg Armor Wear ${typeof inv.armorDurabilityPct === 'number' ? inv.armorDurabilityPct.toFixed(1) + '%' : '--'}</span>
        </div>
        <div class="gear-grid">${gearHtml}</div>
      </div>

      <div class="supplies-grid">
        <div class="supply-cell"><span class="supply-label">Gapples</span><span class="supply-count mono state-gold">${(totals.gapples || 0) + (totals.enchantedGapples || 0)}</span></div>
        <div class="supply-cell"><span class="supply-label">Totems</span><span class="supply-count mono state-ok">${totals.totems || 0}</span></div>
        <div class="supply-cell"><span class="supply-label">Heal Pots</span><span class="supply-count mono state-err">${totals.healingPots || 0}</span></div>
        <div class="supply-cell"><span class="supply-label">Speed Pots</span><span class="supply-count mono state-accent">${totals.swiftPots || 0}</span></div>
        <div class="supply-cell"><span class="supply-label">Cobwebs</span><span class="supply-count mono">${totals.cobwebs || 0}</span></div>
        <div class="supply-cell"><span class="supply-label">Arrows</span><span class="supply-count mono">${totals.arrows || 0}</span></div>
      </div>

      <div class="panel-block">
        <div class="block-head">
          <span class="block-title">Full Inventory (36 Slots)</span>
          <span class="mono state-dim" style="font-size:11px">Active Hotbar #${(inv.activeHotbarIndex || 0) + 1}</span>
        </div>
        <div class="inv-section-label">Hotbar (Slots 1–9)</div>
        <div class="inv-grid-9">${(inv.hotbar || []).map((entry) => renderSlot(entry, true)).join('')}</div>
        <div id="slot-detail-bar" class="slot-detail-bar" style="margin:8px 0 10px">${slotDetailHtml}</div>
        <div class="inv-section-label">Main Storage (Slots 9–35)</div>
        <div class="inv-grid-9">${(inv.main || []).map((entry) => renderSlot(entry, false)).join('')}</div>
      </div>
    `;
  }

  function renderInspectorCombatAndAi(botRecord, t) {
    if (!t) {
      const profiles = state.latestProfiles || [];
      return `
        <div class="notice-box">
          <div>Bot is currently offline/connecting (${esc(botRecord.status)}). Persistent CombatAI opponent profiles saved on disk (${profiles.length}) will automatically load when combat starts.</div>
        </div>
      `;
    }

    const c = t.combat || {};
    const ai = t.ai || {};
    const ctrl = t.controls || {};

    const keys = [
      ['W', ctrl.forward],
      ['A', ctrl.left],
      ['S', ctrl.back],
      ['D', ctrl.right],
      ['SPR', ctrl.sprint],
      ['JMP', ctrl.jump],
      ['SNK', ctrl.sneak],
    ];

    const weightsEntries = Object.entries(ai.weights || {});
    const bucketEntries = Object.entries(ai.bucketStats || {});

    const targetHpText =
      typeof c.targetHp === 'number'
        ? c.targetHp.toFixed(1)
        : typeof c.targetEstimatedHp === 'number'
          ? `~${c.targetEstimatedHp.toFixed(1)}`
          : '--';

    return `
      <div class="combat-stats-grid">
        <div class="kv-cell"><div class="kv-label">Sword State</div><div class="kv-value mono state-accent">${esc(c.swordState)}</div></div>
        <div class="kv-cell"><div class="kv-label">Action Tag</div><div class="kv-value mono">${esc(c.actionTag)}</div></div>
        <div class="kv-cell"><div class="kv-label">Target</div><div class="kv-value mono">${esc(c.targetUsername || 'None')}${c.targetShielding ? ' [SHD]' : ''}</div></div>
        <div class="kv-cell"><div class="kv-label">Target HP</div><div class="kv-value mono">${esc(targetHpText)}</div></div>
        <div class="kv-cell"><div class="kv-label">Dist / Reach</div><div class="kv-value mono">${c.targetDistance != null ? `${c.targetDistance.toFixed(2)}b` : '--'} / ${c.targetReach != null ? `${c.targetReach.toFixed(2)}b` : '--'}</div></div>
        <div class="kv-cell"><div class="kv-label">Cooldown</div><div class="kv-value mono">${c.cooldownPct ?? 100}%</div></div>
        <div class="kv-cell"><div class="kv-label">Accuracy</div><div class="kv-value mono">${c.accuracyPct != null ? `${c.accuracyPct.toFixed(1)}%` : '--'} (${c.landedSwings}/${c.landedSwings + c.missedSwings})</div></div>
        <div class="kv-cell"><div class="kv-label">Streak / Crits</div><div class="kv-value mono">${c.comboStreak || 0}x · ${c.tradeCritsLanded || 0} tc</div></div>
      </div>

      <div class="panel-block">
        <div class="keys-layout">
          <div>
            <div class="block-title" style="margin-bottom:6px">Active Physics Controls</div>
            <div class="keys-cluster">
              ${keys.map(([lbl, on]) => `<span class="key-cap${on ? ' pressed' : ''}">${lbl}</span>`).join('')}
            </div>
          </div>
          <div class="mono" style="font-size:12px;text-align:right">
            <div>Hits +${c.consecutiveHitsLanded || 0} / -${c.consecutiveHitsTaken || 0} · Bal ${c.recentTradeBalance >= 0 ? '+' : ''}${c.recentTradeBalance || 0}</div>
            <div class="state-dim">FFA: ${c.ffaMode ? 'ON' : 'OFF'} · Extra Threats: ${c.secondaryTargets || 0}</div>
          </div>
        </div>
      </div>

      <div class="panel-block">
        <div class="block-head">
          <span class="block-title">Opponent Adaptation &amp; Style Memory</span>
          <span class="mono state-dim" style="font-size:11px">Stage ${ai.adaptationStage || 0} · ${ai.profileCount || 0} saved</span>
        </div>
        <div class="adapt-stats-grid">
          <div class="kv-cell"><div class="kv-label">Detected Style</div><div class="kv-value mono state-warn">${esc(ai.opponentStyle)}</div></div>
          <div class="kv-cell"><div class="kv-label">Adapted Counter</div><div class="kv-value mono state-ok">${esc(ai.adaptedCounter)}</div></div>
          <div class="kv-cell"><div class="kv-label">Est Enemy Cooldown</div><div class="kv-value mono">${ai.opponentEstimatedCooldown || 625} ms</div></div>
          <div class="kv-cell"><div class="kv-label">Trades Won / Lost</div><div class="kv-value mono">${ai.tradesWon || 0}W / ${ai.tradesLost || 0}L${ai.opponentJumpResetDetected ? ' · Jump Reset' : ''}</div></div>
        </div>
      </div>

      ${bucketEntries.length ? `<div class="panel-block">
        <div class="block-head"><span class="block-title">Bucket Bandit Outcomes</span></div>
        <div class="combat-stats-grid">
          ${bucketEntries.map(([name, st]) => {
            const total = (st.wins || 0) + (st.losses || 0);
            const wr = total > 0 ? Math.round((st.wins / total) * 100) + '%' : '--';
            return `<div class="kv-cell"><div class="kv-label">${esc(name)}</div><div class="kv-value mono">${st.wins || 0}W-${st.losses || 0}L <span class="state-dim">${wr}</span></div></div>`;
          }).join('')}
        </div>
      </div>` : ''}

      ${weightsEntries.length ? `<div class="panel-block">
        <div class="block-head"><span class="block-title">Live CombatAI Weights (${weightsEntries.length})</span></div>
        <div class="weights-grid">
          ${weightsEntries.map(([k, val]) => {
            const num = Math.max(0, Math.min(1, Number(val || 0)));
            return `<div class="weight-row">
              <span class="weight-name mono">${esc(k)}</span>
              <div class="meter-track" style="margin:0"><div class="meter-fill state-accent" style="transform:scaleX(${num.toFixed(3)})"></div></div>
              <span class="num" style="font-size:11px">${num.toFixed(2)}</span>
            </div>`;
          }).join('')}
        </div>
      </div>` : ''}
    `;
  }

  function renderInspectorLogs(botRecord) {
    const filter = state.searchLogs.trim().toLowerCase();
    const lines = filter
      ? state.latestLogs.filter((l) => l.toLowerCase().includes(filter))
      : state.latestLogs;

    return `
      <div class="logs-toolbar">
        <input id="logs-filter-input" class="table-search" type="search" placeholder="Filter ${esc(botRecord.username)} logs..." value="${esc(state.searchLogs)}" style="flex:1" />
        <button id="btn-refresh-logs" class="btn btn-sm" type="button">Refresh Logs</button>
      </div>
      <div class="logs-box">${lines.length ? esc(lines.join('\n')) : 'No logs captured yet for ' + esc(botRecord.username) + '.'}</div>
    `;
  }

  function formatSlotDetailHtml(item) {
    if (!item) {
      return '<span class="state-dim">Click or hover any inventory slot to inspect enchantments, potion effects, and durability.</span>';
    }
    const d = item.durability
      ? `${item.durability.current}/${item.durability.max} (${item.durability.pct.toFixed(1)}%)`
      : `Stack ×${item.count}`;
    const pot = item.potion ? ` · Potion: ${item.potion.replace(/_/g, ' ')}` : '';
    const enc = item.enchants?.length
      ? item.enchants.map((e) => e.label).join(', ')
      : 'No enchantments';
    return `
      <div><strong>${esc(item.displayName)}</strong> <span class="state-dim mono">slot ${item.slot}</span>${esc(pot)}</div>
      <div class="mono"><span class="state-accent">${esc(d)}</span> <span class="sep">·</span> <span style="color:#a5b4fc">${esc(enc)}</span></div>
    `;
  }

  function renderInspector() {
    const drawer = document.getElementById('inspector-drawer');
    const backdrop = document.getElementById('inspector-backdrop');
    if (!state.selectedBot) {
      drawer.classList.remove('open');
      backdrop.classList.remove('open');
      drawer.setAttribute('aria-hidden', 'true');
      return;
    }

    drawer.classList.add('open');
    backdrop.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');

    const botRecord =
      state.latestBotDetail?.username === state.selectedBot
        ? state.latestBotDetail
        : (state.latestStatus?.bots || []).find((b) => b.username === state.selectedBot) || {
            username: state.selectedBot,
            status: 'unknown',
            lastEvent: '--',
          };

    const t = botRecord.telemetry || null;
    const tone = statusTone(botRecord.status);
    const m = t?.motion || {};
    const posStr = m.pos ? `${m.pos.x.toFixed(1)}, ${m.pos.y.toFixed(1)}, ${m.pos.z.toFixed(1)}` : 'no world pos';
    const pingStr = typeof (m.pingMs ?? botRecord.pingMs) === 'number' ? `${m.pingMs ?? botRecord.pingMs} ms` : '-- ms';
    const stance = m.pos
      ? `${m.onGround ? 'Grounded' : 'Airborne'}${m.isSprinting ? ' · Sprint' : ''}`
      : botRecord.status;

    const debugEnabled = Boolean(t?.combat?.debugMode ?? botRecord.debugMode ?? botRecord.summary?.debugMode);

    document.getElementById('insp-title').innerHTML = `
      <span class="status-dot dot-${tone}" aria-hidden="true"></span>
      <span class="mono">${esc(botRecord.username)}</span>
      <span class="state-${tone}" style="font-size:12px;font-weight:600">${esc(botRecord.status)}</span>
    `;
    document.getElementById('insp-sub').innerHTML = `
      <span class="mono">${esc(pingStr)}</span>
      <span class="sep">&middot;</span>
      <span class="mono">${esc(posStr)}</span>
      <span class="sep">&middot;</span>
      <span>${esc(stance)}</span>
    `;

    const debugBtn = document.getElementById('btn-insp-debug');
    debugBtn.textContent = debugEnabled ? 'Debug: ON' : 'Debug: OFF';
    debugBtn.className = 'btn btn-sm' + (debugEnabled ? ' btn-active' : '');

    document.querySelectorAll('.insp-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.inspTab === state.inspectorTab);
    });

    const bodyEl = document.getElementById('inspector-body');
    const prevScroll = bodyEl.scrollTop;
    const activeFilter = document.activeElement?.id === 'logs-filter-input';
    if (state.inspectorTab === 'gear') {
      bodyEl.innerHTML = renderInspectorVitalsAndGear(botRecord, t);
    } else if (state.inspectorTab === 'combat') {
      bodyEl.innerHTML = renderInspectorCombatAndAi(botRecord, t);
    } else if (activeFilter) {
      const box = bodyEl.querySelector('.logs-box');
      if (box) {
        const filter = state.searchLogs.trim().toLowerCase();
        const lines = filter ? state.latestLogs.filter((l) => l.toLowerCase().includes(filter)) : state.latestLogs;
        box.textContent = lines.length ? lines.join('\n') : 'No logs captured yet for ' + botRecord.username + '.';
      }
    } else {
      bodyEl.innerHTML = renderInspectorLogs(botRecord);
    }
    bodyEl.scrollTop = prevScroll;
  }

  function renderProfilesView() {
    const tbody = document.getElementById('profiles-body');
    const detailWrap = document.getElementById('profile-detail-panel');
    const filter = state.searchProfiles.trim().toLowerCase();
    const list = filter
      ? state.latestProfiles.filter(
          (p) =>
            p.username.toLowerCase().includes(filter) ||
            String(p.opponentStyle || '').toLowerCase().includes(filter) ||
            String(p.adaptedCounter || '').toLowerCase().includes(filter)
        )
      : state.latestProfiles;

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="state-dim">${
        filter ? 'No saved opponents match "' + esc(filter) + '".' : 'No opponent playstyle profiles saved yet.'
      }</td></tr>`;
      detailWrap.style.display = 'none';
      return;
    }

    if (!state.selectedProfileKey || !list.some((p) => p.key === state.selectedProfileKey)) {
      state.selectedProfileKey = list[0].key;
    }

    tbody.innerHTML = list
      .map((p) => {
        const selected = p.key === state.selectedProfileKey;
        const wr = p.winRatePct != null ? p.winRatePct.toFixed(0) + '%' : '--';
        return `<tr class="bot-row${selected ? ' selected' : ''}" data-profile-key="${esc(p.key)}">
          <td class="mono" style="font-weight:600">${esc(p.username)}</td>
          <td class="mono state-warn">${esc(p.opponentStyle)}</td>
          <td class="mono state-ok">${esc(p.adaptedCounter)}</td>
          <td class="num">${p.roundsFought}</td>
          <td class="num">${p.totalTradesWon}W / ${p.totalTradesLost}L</td>
          <td class="num">${wr}</td>
          <td class="mono">${p.jumpResetDetected ? '<span class="state-accent">Yes</span>' : '<span class="state-dim">No</span>'}</td>
          <td class="num state-dim">${esc(formatTimeAgo(p.updatedAt))}</td>
        </tr>`;
      })
      .join('');

    const active = list.find((p) => p.key === state.selectedProfileKey);
    if (active) {
      detailWrap.style.display = 'block';
      const weights = Object.entries(active.weights || {});
      const buckets = Object.entries(active.bucketStats || {});
      detailWrap.innerHTML = `
        <div class="block-head">
          <span class="block-title">Saved Counter Profile: ${esc(active.username)}</span>
          <span class="mono state-dim" style="font-size:11px">Est CD ${active.opponentEstimatedCooldown}ms · ${active.roundsFought} rounds</span>
        </div>
        ${buckets.length ? `<div class="combat-stats-grid" style="margin-bottom:12px">
          ${buckets.map(([b, s]) => `<div class="kv-cell"><div class="kv-label">${esc(b)}</div><div class="kv-value mono">${s.wins || 0}W - ${s.losses || 0}L</div></div>`).join('')}
        </div>` : ''}
        <div class="weights-grid">
          ${weights.map(([k, val]) => {
            const num = Math.max(0, Math.min(1, Number(val || 0)));
            return `<div class="weight-row">
              <span class="weight-name mono">${esc(k)}</span>
              <div class="meter-track" style="margin:0"><div class="meter-fill state-accent" style="transform:scaleX(${num.toFixed(3)})"></div></div>
              <span class="num" style="font-size:11px">${num.toFixed(2)}</span>
            </div>`;
          }).join('')}
        </div>
      `;
    }
  }

  function syncViewVisibility() {
    const fleetSec = document.getElementById('view-fleet');
    const profilesSec = document.getElementById('view-profiles');
    fleetSec.style.display = state.view === 'fleet' ? 'block' : 'none';
    profilesSec.style.display = state.view === 'profiles' ? 'block' : 'none';
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === state.view);
    });
  }

  function syncControlButtons(botsEnabled) {
    if (state.controlBusy) return;
    const startBtn = document.getElementById('btn-start');
    const stopBtn = document.getElementById('btn-stop');
    startBtn.textContent = 'Start Bots';
    stopBtn.textContent = 'Stop All Bots';
    startBtn.disabled = Boolean(botsEnabled);
    stopBtn.disabled = !Boolean(botsEnabled);
  }

  async function controlBots(action) {
    if (state.controlBusy) return;
    state.controlBusy = true;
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
      state.controlBusy = false;
      await refreshStatus();
    }
  }

  async function fetchBotDetail(username) {
    if (!username) return;
    try {
      const res = await fetch('/api/bot/' + encodeURIComponent(username));
      if (!res.ok) return;
      const data = await res.json();
      if (state.selectedBot === username && data.bot) {
        state.latestBotDetail = data.bot;
        if (Array.isArray(data.logs)) state.latestLogs = data.logs;
        renderInspector();
      }
    } catch (_) {}
  }

  async function fetchProfiles() {
    try {
      const res = await fetch('/api/profiles');
      if (!res.ok) return;
      const data = await res.json();
      state.latestProfiles = data.profiles || [];
      if (state.view === 'profiles') renderProfilesView();
    } catch (_) {}
  }

  async function refreshStatus() {
    const errBanner = document.getElementById('error-banner');
    try {
      const res = await fetch('/api/status');
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      state.latestStatus = data;
      errBanner.style.display = 'none';

      syncControlButtons(data.botsEnabled !== false);
      updateSystemTelemetry(data.system);

      const bots = data.bots || [];
      const spawnedCount = bots.filter((b) => b.status === 'spawned').length;
      document.getElementById('meta-workers').textContent =
        data.botsEnabled === false ? 'Stopped' : spawnedCount + '/' + bots.length + ' spawned';

      renderBotRoster(data);
      if (state.selectedBot) {
        await fetchBotDetail(state.selectedBot);
      }
    } catch (err) {
      errBanner.textContent = 'Unable to refresh worker status (' + (err.message || err) + ').';
      errBanner.style.display = 'block';
    }
  }

  async function toggleSelectedBotDebug() {
    if (!state.selectedBot) return;
    const bot = state.latestBotDetail || (state.latestStatus?.bots || []).find((b) => b.username === state.selectedBot);
    const current = Boolean(bot?.telemetry?.combat?.debugMode ?? bot?.debugMode ?? bot?.summary?.debugMode);
    try {
      await fetch('/api/bots/' + encodeURIComponent(state.selectedBot) + '/debug', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !current }),
      });
      await fetchBotDetail(state.selectedBot);
    } catch (_) {}
  }

  async function reconnectSelectedBot() {
    if (!state.selectedBot) return;
    try {
      await fetch('/api/bots/' + encodeURIComponent(state.selectedBot) + '/reconnect', { method: 'POST' });
      await refreshStatus();
    } catch (_) {}
  }

  function selectBot(username) {
    state.selectedBot = username;
    state.inspectedSlot = null;
    if (state.latestStatus) renderBotRoster(state.latestStatus);
    renderInspector();
    fetchBotDetail(username);
  }

  function closeInspector() {
    state.selectedBot = null;
    if (state.latestStatus) renderBotRoster(state.latestStatus);
    renderInspector();
  }

  // Event Delegation & Bindings
  document.addEventListener('click', (ev) => {
    const navBtn = ev.target.closest('.nav-tab');
    if (navBtn) {
      state.view = navBtn.dataset.view;
      syncViewVisibility();
      if (state.view === 'profiles') fetchProfiles();
      return;
    }

    const botTrigger = ev.target.closest('[data-select-bot], tr.bot-row[data-bot]');
    if (botTrigger) {
      const name = botTrigger.dataset.selectBot || botTrigger.dataset.bot;
      if (name) selectBot(name);
      return;
    }

    const profileRow = ev.target.closest('tr[data-profile-key]');
    if (profileRow) {
      state.selectedProfileKey = profileRow.dataset.profileKey;
      renderProfilesView();
      return;
    }

    const inspTab = ev.target.closest('.insp-tab');
    if (inspTab) {
      state.inspectorTab = inspTab.dataset.inspTab;
      renderInspector();
      if (state.inspectorTab === 'logs' && state.selectedBot) fetchBotDetail(state.selectedBot);
      return;
    }

    const invSlot = ev.target.closest('[data-inv-slot]');
    if (invSlot) {
      state.inspectedSlot = Number(invSlot.dataset.invSlot);
      renderInspector();
      return;
    }

    if (ev.target.id === 'btn-refresh-logs' && state.selectedBot) {
      fetchBotDetail(state.selectedBot);
    }
  });

  document.addEventListener('mouseover', (ev) => {
    const invSlot = ev.target.closest('[data-inv-slot]');
    if (!invSlot || state.inspectedSlot != null) return;
    const detailBar = document.getElementById('slot-detail-bar');
    const t = state.latestBotDetail?.telemetry || null;
    if (!detailBar || !t) return;
    const item = findSlotByNumber(t, Number(invSlot.dataset.invSlot));
    detailBar.innerHTML = formatSlotDetailHtml(item);
  });

  document.addEventListener('input', (ev) => {
    if (ev.target.id === 'fleet-search') {
      state.searchFleet = ev.target.value;
      if (state.latestStatus) renderBotRoster(state.latestStatus);
    } else if (ev.target.id === 'profiles-search') {
      state.searchProfiles = ev.target.value;
      renderProfilesView();
    } else if (ev.target.id === 'logs-filter-input') {
      state.searchLogs = ev.target.value;
      const box = document.querySelector('#inspector-body .logs-box');
      if (box) {
        const filter = state.searchLogs.trim().toLowerCase();
        const lines = filter ? state.latestLogs.filter((l) => l.toLowerCase().includes(filter)) : state.latestLogs;
        box.textContent = lines.length ? lines.join('\n') : 'No matching log lines.';
      }
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && state.selectedBot) {
      closeInspector();
    }
  });

  document.getElementById('btn-start').addEventListener('click', () => controlBots('start'));
  document.getElementById('btn-stop').addEventListener('click', () => controlBots('stop'));
  document.getElementById('btn-insp-close').addEventListener('click', closeInspector);
  document.getElementById('inspector-backdrop').addEventListener('click', closeInspector);
  document.getElementById('btn-insp-debug').addEventListener('click', toggleSelectedBotDebug);
  document.getElementById('btn-insp-reconnect').addEventListener('click', reconnectSelectedBot);

  syncViewVisibility();
  refreshStatus();
  fetchProfiles();
  setInterval(refreshStatus, 1500);
  setInterval(fetchProfiles, 5000);
})();

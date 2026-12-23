/**
 * MANDATORY REFERENCE: `../sword gamesense.txt`
 * Before changing target switching or engagement priorities here, reference
 * `sword gamesense.txt` to align with Sword PvP state and disengage/neutral rules.
 */

class TargetSystem {
  /**
   * Multi-target tracking & damage-weighted 1vN outnumbered target selector.
   * Handles 1v1, 1v2, 1v3, 1v4+ or FFA third-parties:
   * - Tracks damage dealt & taken per attacker
   * - Auto-detects un-allied players who jump into the fight
   * - Computes crowd geometry (surrounded / pinched state & open escape vector)
   *
   * @param {import('mineflayer').Bot} bot
   */
  constructor(bot) {
    this.bot = bot;
    /** @type {string[]} */
    this.targets = [];
    /** @type {Set<string>} */
    this.allies = new Set();
    this.autoDetectAttackers = true;
    this.ffaMode = false;
    this.ffaPersistent = false;
    this.lastFfaRefreshAt = 0;
    this.currentTarget = '';
    this.lastSwitchAt = 0;
    this.switchCooldownMs = 300;

    /**
     * @type {Map<string, {
     *   damageDealt: number,
     *   damageTaken: number,
     *   hitsLanded: number,
     *   hitsTaken: number,
     *   lastSwingAt: number,
     *   lastHitMeAt: number,
     *   lastHitByMeAt: number,
     *   lastHealth: number
     * }>}
     */
    this.stats = new Map();
    this.recentSwingers = []; // [{ username, at }]
  }

  addAlly(username) {
    if (username && username !== this.bot.username) {
      this.allies.add(username);
      this.removeTarget(username);
    }
  }

  removeAlly(username) {
    this.allies.delete(username);
  }

  ensureStats(username) {
    if (!this.stats.has(username)) {
      const entity = this.bot.players[username]?.entity;
      this.stats.set(username, {
        damageDealt: 0,
        damageTaken: 0,
        hitsLanded: 0,
        hitsTaken: 0,
        lastSwingAt: 0,
        lastHitMeAt: 0,
        lastHitByMeAt: 0,
        lastHealth: entity?.health ?? 20,
      });
    }
    return this.stats.get(username);
  }

  /**
   * @param {string[]} usernames
   */
  setTargets(usernames = []) {
    const cleaned = [
      ...new Set(
        usernames.filter((u) => u && u !== this.bot.username && !this.allies.has(u))
      ),
    ];
    this.targets = cleaned;
    for (const u of cleaned) {
      this.ensureStats(u);
    }
    this.currentTarget = cleaned[0] || '';
    this.lastSwitchAt = Date.now();
  }

  addTarget(username) {
    if (!username || username === this.bot.username || this.allies.has(username)) return;
    if (!this.targets.includes(username)) {
      this.targets.push(username);
    }
    this.ensureStats(username);
    if (!this.currentTarget) {
      this.currentTarget = username;
    }
  }

  removeTarget(username) {
    this.targets = this.targets.filter((u) => u !== username);
    if (this.currentTarget === username) {
      this.currentTarget = this.selectBestTarget(true) || '';
    }
    return this.targets.length;
  }

  removeTargetByEntity(entity) {
    if (!entity) return this.targets.length;
    const match = this.targets.find((u) => this.bot.players[u]?.entity?.id === entity.id);
    if (match) {
      return this.removeTarget(match);
    }
    return this.targets.length;
  }

  setFfaMode(enabled) {
    this.ffaMode = Boolean(enabled);
    this.ffaPersistent = Boolean(enabled);
    if (this.ffaMode) {
      return this.pickRandomFfaTarget();
    }
    this.targets = [];
    this.currentTarget = '';
    return '';
  }

  getLiveFfaCandidates() {
    const candidates = [];
    for (const [username, player] of Object.entries(this.bot.players || {})) {
      if (!username || username === this.bot.username || this.allies.has(username)) continue;
      const entity = player?.entity;
      if (!entity?.position || entity.isValid === false) continue;
      if (typeof entity.health === 'number' && entity.health <= 0) continue;
      candidates.push(username);
    }
    return candidates;
  }

  syncFfaTargetsInSight() {
    if (!this.ffaMode) return [];
    this.lastFfaRefreshAt = Date.now();
    const candidates = this.getLiveFfaCandidates();
    this.targets = candidates;
    for (const u of candidates) {
      this.ensureStats(u);
    }
    if (this.currentTarget && !candidates.includes(this.currentTarget)) {
      this.currentTarget = '';
    }
    return candidates;
  }

  onEntitySpawn(entity) {
    if (!this.ffaMode || !entity || entity.type !== 'player') return false;
    const username = entity.username;
    if (!username || username === this.bot.username || this.allies.has(username)) return false;
    if (typeof entity.health === 'number' && entity.health <= 0) return false;
    this.addTarget(username);
    return true;
  }

  pickRandomFfaTarget() {
    const now = Date.now();
    const candidates = this.syncFfaTargetsInSight();

    if (candidates.length === 0) {
      this.currentTarget = '';
      return '';
    }

    const botPos = this.bot.entity?.position;
    let pool = candidates;
    if (botPos) {
      const nearby = candidates.filter((u) => {
        const pos = this.bot.players[u]?.entity?.position;
        return pos && botPos.distanceTo(pos) <= 40;
      });
      if (nearby.length > 0) {
        pool = nearby;
      }
    }

    const picked = pool[Math.floor(Math.random() * pool.length)];
    this.currentTarget = picked;
    this.lastSwitchAt = now;
    return picked;
  }

  clear(preserveFfa = false) {
    if (!preserveFfa && !this.ffaPersistent) {
      this.ffaMode = false;
    }
    this.targets = [];
    this.currentTarget = '';
    this.stats.clear();
    this.recentSwingers = [];
  }

  hasTargets() {
    return this.targets.length > 0 || this.ffaMode || this.ffaPersistent;
  }

  getTargets() {
    return [...this.targets];
  }

  getTargetUsername() {
    if (this.currentTarget && this.targets.includes(this.currentTarget)) {
      return this.currentTarget;
    }
    return this.selectBestTarget(true) || '';
  }

  getTargetEntity() {
    const username = this.getTargetUsername();
    if (!username) return null;
    return this.bot.players[username]?.entity || null;
  }

  getTargetStats(username) {
    return username ? this.ensureStats(username) : null;
  }

  /**
   * Return all active secondary attackers (sorted nearest first).
   */
  getSecondaryThreats() {
    const primary = this.getTargetUsername();
    const botPos = this.bot.entity?.position;
    if (!botPos) return [];

    const threats = [];
    for (const username of this.targets) {
      if (username === primary) continue;
      const entity = this.bot.players[username]?.entity;
      if (!entity?.position) continue;
      const distance = botPos.distanceTo(entity.position);
      const stat = this.ensureStats(username);
      threats.push({
        username,
        entity,
        distance,
        damageTaken: stat.damageTaken,
        lastHitMeAt: stat.lastHitMeAt,
        lastSwingAt: stat.lastSwingAt,
      });
    }
    threats.sort((a, b) => a.distance - b.distance);
    return threats;
  }

  /**
   * Analyze 1vN outnumbered crowd geometry:
   * - How many attackers are active / within close melee range
   * - Whether the bot is pinched/surrounded (>110 deg angular spread)
   * - Best horizontal escape/reposition direction away from the crowd centroid
   */
  getCrowdMetrics() {
    const botPos = this.bot.entity?.position;
    if (!botPos || this.targets.length <= 1) {
      return {
        attackerCount: this.targets.length,
        closeAttackerCount: this.targets.length,
        isOutnumbered: false,
        isSurrounded: false,
        escapeVector: null,
        secondaryThreats: [],
      };
    }

    const now = Date.now();
    const active = [];
    const closeAngles = [];
    let recentAttackers = 0;
    let sumFromEnemiesX = 0;
    let sumFromEnemiesZ = 0;

    for (const username of this.targets) {
      const entity = this.bot.players[username]?.entity;
      if (!entity?.position) continue;
      const dx = entity.position.x - botPos.x;
      const dz = entity.position.z - botPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 14) continue;

      active.push({ username, entity, dist });
      const stat = this.stats.get(username);
      const recentlyHitMe = stat && now - stat.lastHitMeAt < 2200 && dist <= 7.5;
      if (recentlyHitMe) {
        recentAttackers += 1;
      }
      if (dist <= 4.8 || recentlyHitMe) {
        closeAngles.push(Math.atan2(dz, dx));
        const inv = 1 / Math.max(0.5, dist);
        sumFromEnemiesX -= (dx / Math.max(0.01, dist)) * inv;
        sumFromEnemiesZ -= (dz / Math.max(0.01, dist)) * inv;
      }
    }

    // Check max angular gap vs surround spread
    let isSurrounded = false;
    if (closeAngles.length >= 2) {
      closeAngles.sort((a, b) => a - b);
      let maxGap = 0;
      for (let i = 0; i < closeAngles.length; i++) {
        const next = i === closeAngles.length - 1 ? closeAngles[0] + Math.PI * 2 : closeAngles[i + 1];
        maxGap = Math.max(maxGap, next - closeAngles[i]);
      }
      // If largest empty sector is < 250 deg (meaning enemies span > 110 deg around us)
      isSurrounded = maxGap < (Math.PI * 2 - 1.92);
    }

    const escLen = Math.hypot(sumFromEnemiesX, sumFromEnemiesZ);
    const escapeVector =
      escLen > 0.01
        ? { x: sumFromEnemiesX / escLen, z: sumFromEnemiesZ / escLen }
        : null;

    return {
      attackerCount: active.length,
      closeAttackerCount: closeAngles.length,
      isOutnumbered: closeAngles.length >= 2 || recentAttackers >= 2,
      isSurrounded,
      escapeVector,
      secondaryThreats: this.getSecondaryThreats(),
    };
  }

  /**
   * Track swings from known targets (and nearby un-allied players if autoDetectAttackers is enabled).
   * @param {import('prismarine-entity').Entity} entity
   */
  onEntitySwing(entity) {
    if (!entity || !this.bot.entity?.position) return;

    let username = this.targets.find((u) => this.bot.players[u]?.entity?.id === entity.id);
    if (!username && this.autoDetectAttackers && entity.type === 'player' && entity.username) {
      if (entity.username !== this.bot.username && !this.allies.has(entity.username)) {
        const dist = this.bot.entity.position.distanceTo(entity.position);
        if (dist <= 5.0) {
          username = entity.username;
        }
      }
    }

    if (!username) return;

    const now = Date.now();
    if (this.targets.includes(username)) {
      this.ensureStats(username).lastSwingAt = now;
    }

    this.recentSwingers.push({ username, at: now });
    if (this.recentSwingers.length > 15) {
      this.recentSwingers.shift();
    }
  }

  recordHitDealt(username, amount = 6) {
    if (!username) return;
    const stat = this.ensureStats(username);
    stat.hitsLanded += 1;
    stat.damageDealt += Math.max(0, amount);
    stat.lastHitByMeAt = Date.now();
  }

  rollbackHitDealt(username, amount = 6) {
    if (!username) return;
    const stat = this.stats.get(username);
    if (!stat) return;
    stat.hitsLanded = Math.max(0, stat.hitsLanded - 1);
    stat.damageDealt = Math.max(0, stat.damageDealt - Math.max(0, amount));
  }

  /**
   * Attribute damage taken by the bot to the attacker in 1vN fights;
   * automatically adds surprise attackers to the target array when in combat.
   *
   * @param {import('prismarine-entity').Entity} entity
   */
  onEntityHurt(entity) {
    if (!entity || !this.bot.entity?.position) return;
    const now = Date.now();

    if (entity.id === this.bot.entity.id) {
      let attacker = null;
      let bestScore = -Infinity;

      const candidates = new Set(this.targets);
      if (this.autoDetectAttackers) {
        for (const s of this.recentSwingers) {
          if (now - s.at <= 500 && !this.allies.has(s.username)) {
            candidates.add(s.username);
          }
        }
      }

      for (const username of candidates) {
        const te = this.bot.players[username]?.entity;
        if (!te?.position) continue;
        const dist = this.bot.entity.position.distanceTo(te.position);
        if (dist > 5.0) continue;

        let lastSwingAt = this.stats.get(username)?.lastSwingAt || 0;
        for (let i = this.recentSwingers.length - 1; i >= 0; i--) {
          if (this.recentSwingers[i].username === username) {
            lastSwingAt = Math.max(lastSwingAt, this.recentSwingers[i].at);
            break;
          }
        }

        const swingRecency = lastSwingAt > 0 ? Math.max(0, 600 - (now - lastSwingAt)) : 0;
        const score = swingRecency * 2 - dist * 100;
        if (score > bestScore) {
          bestScore = score;
          attacker = username;
        }
      }

      if (attacker) {
        if (this.autoDetectAttackers && this.bot.combat?.inCombat && !this.targets.includes(attacker)) {
          this.addTarget(attacker);
        }
        const stat = this.ensureStats(attacker);
        stat.hitsTaken += 1;
        stat.damageTaken += 5;
        stat.lastHitMeAt = now;
      }
      return;
    }

    const targetName = this.targets.find((u) => this.bot.players[u]?.entity?.id === entity.id);
    if (targetName) {
      const stat = this.ensureStats(targetName);
      const currentHp = entity.health ?? stat.lastHealth;
      const delta = Math.max(1, stat.lastHealth - currentHp);
      stat.lastHealth = currentHp;
      if (now - stat.lastHitByMeAt < 650) {
        stat.damageDealt += delta;
      }
    }
  }

  /**
   * Score every live target across any 1vN outnumbered array.
   * @param {boolean} force
   */
  selectBestTarget(force = false) {
    if (this.ffaMode || this.ffaPersistent) {
      this.ffaMode = true;
      const now = Date.now();
      const refreshInterval = this.targets.length === 0 ? 120 : 200;
      if (force || now - this.lastFfaRefreshAt >= refreshInterval) {
        this.syncFfaTargetsInSight();
      }
      const curEntity = this.currentTarget ? this.bot.players[this.currentTarget]?.entity : null;
      const curAlive = Boolean(curEntity?.position && curEntity.isValid !== false && (curEntity.health ?? 20) > 0);
      if (!curAlive) {
        this.currentTarget = '';
      }
    }

    if (this.targets.length === 0) {
      this.currentTarget = '';
      return '';
    }

    if (this.targets.length === 1) {
      this.currentTarget = this.targets[0];
      return this.currentTarget;
    }

    const botPos = this.bot.entity?.position;
    if (!botPos) return this.currentTarget || this.targets[0];

    const now = Date.now();
    const comboStreak = this.bot.combat?.comboStreak ?? 0;

    let bestUsername = this.currentTarget;
    let bestScore = -Infinity;
    let currentScore = -Infinity;

    for (const username of this.targets) {
      const entity = this.bot.players[username]?.entity;
      if (!entity?.position) continue;

      const dist = botPos.distanceTo(entity.position);
      const stat = this.ensureStats(username);
      const hp = entity.health ?? 20;

      // 1. Proximity / immediate melee threat
      let score = Math.max(0, 14 - dist) * 8;
      if (dist <= 3.1) score += 50;
      else if (dist <= 4.5) score += 22;

      // 2. Damage-taken threat weight (focus whoever is dealing the most damage!)
      const recentDmgBonus = now - stat.lastHitMeAt < 2200 ? 40 : 0;
      score += Math.min(90, stat.damageTaken * 2.2) + recentDmgBonus;

      // 3. Finish-off priority (reduce 1vN -> 1v(N-1) as fast as possible!)
      if (hp <= 6.5) score += dist <= 4.2 ? 95 : 70;
      else if (hp <= 10.5) score += 38;
      score += Math.min(35, stat.damageDealt * 0.8);

      // 4. Continuity / hysteresis (avoid breaking an active combo unless flanked closely)
      if (username === this.currentTarget) {
        const activeComboHold = comboStreak >= 1 && dist <= 3.2 && now - stat.lastHitByMeAt < 1200;
        const lowHpLock = hp <= 6.5 && dist <= 3.8 ? 35 : 0;
        score += (activeComboHold ? 65 : (comboStreak >= 1 && dist <= 3.3 ? 42 : 16)) + lowHpLock;
        currentScore = score;
      }

      if (score > bestScore) {
        bestScore = score;
        bestUsername = username;
      }
    }

    if (!bestUsername) {
      return this.currentTarget || this.targets[0];
    }

    const curDist = this.currentTarget && this.bot.players[this.currentTarget]?.entity?.position
      ? botPos.distanceTo(this.bot.players[this.currentTarget].entity.position)
      : Infinity;
    const bestDist = this.bot.players[bestUsername]?.entity?.position
      ? botPos.distanceTo(this.bot.players[bestUsername].entity.position)
      : Infinity;
    const urgentFlankSwitch = curDist > 4.2 && bestDist <= 2.8;
    const effectiveCooldown = urgentFlankSwitch ? 200 : this.switchCooldownMs;

    if (
      force ||
      !this.currentTarget ||
      !this.bot.players[this.currentTarget]?.entity ||
      (bestUsername !== this.currentTarget &&
        now - this.lastSwitchAt >= effectiveCooldown &&
        bestScore > currentScore + (urgentFlankSwitch ? 15 : 25))
    ) {
      this.currentTarget = bestUsername;
      this.lastSwitchAt = now;
    }

    return this.currentTarget;
  }
}

function loadTargetSystem(bot) {
  bot.targetSystem = new TargetSystem(bot);
}

module.exports = loadTargetSystem;
module.exports.TargetSystem = TargetSystem;

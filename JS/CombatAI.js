/**
 * MANDATORY REFERENCE: `../sword gamesense.txt`
 * Whenever changing anything in this file, ALWAYS reference `sword gamesense.txt`
 * first to verify what you are doing, check exact 1.9+/1.21 Sword PvP mechanics,
 * counter tables, and gamesense rules, and confirm what the bot should aim for.
 */

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

class CombatAI {
  /**
   * Fully Dynamic Adaptive Melee Mastery Brain:
   * - Three Core Pillars: Deflections, D-Crits & D-Crit Backstabs, and Insane Edge-Spacing Combos
   * - Seamless Combo -> Lunge -> D-Crit -> Pass-Through Backstab -> Edge-Spacing Combo Chaining
   * - Live per-fight weight adaptation (no fixed playstyles, zero passive stalling, zero deliberate whiffs)
   *
   * @param {import('mineflayer').Bot} bot
   * @param {import('./Combat').Combat} combat
   */
  constructor(bot, combat) {
    this.bot = bot;
    this.combat = combat;
    this.botIndex = 0;

    this.weights = this.createInitialWeights(0);

    this.lastTargetSwingAt = 0;
    this.lastDeflectSwingSeenAt = 0;
    this.pendingDeflectCheckAt = 0;
    this.targetShieldDisabledUntil = 0;
    this.lastRecoveryCheckAt = 0;
    this.lastOffhandCheckAt = 0;

    // Opponent pattern & style logging (sliding 10s window + lifetime fallback)
    this.opponentAttackTimestamps = [];
    this.recentOpponentEvents = [];
    this.lastEventAtByType = new Map();
    this.opponentEstimatedCooldown = 625;
    this.opponentStyle = 'unknown';
    this.opponentCritAttempts = 0;
    this.opponentConsecutiveCrits = 0;
    this.opponentNoKBCrits = 0;
    this.opponentSprintHits = 0;
    this.opponentShieldUseCount = 0;
    this.opponentSCritCount = 0;
    this.opponentBackoutCount = 0;
    this.opponentJumpResetDetected = false;
    this.opponentLastOnGround = true;
    this.opponentJumpResetAt = 0;

    // Live reinforcement, rolling bucket bandits & mirror-match breaking
    this.adaptationStage = 0;
    this.adaptedCounter = 'combo_dcrit_mastery';
    this.lastActionTag = 'combo_sprint';
    this.tradesWon = 0;
    this.tradesLost = 0;
    this.techStats = new Map();
    this.recentTradeLog = [];
    this.bucketStats = {
      fast_trade: { wins: 0, losses: 0 },
      delayed_combo: { wins: 0, losses: 0 },
      crit_chain: { wins: 0, losses: 0 },
      deflect_strafe: { wins: 0, losses: 0 },
    };
    this.tradeEventsSinceDecay = 0;
    this.critSuppressionUntil = 0;
    this.groundedSuppressionUntil = 0;
    this.whiffBaitUntil = 0;
    this.lastWhiffBaitArmAt = 0;
    this.mirrorDetected = false;
    this.mutualSwingSyncCount = 0;
    this.recentMutualSyncAt = [];
    this.tempoMixupPhase = 0;
    this.lastTempoRotateAt = 0;
    this.deflectAttempts = 0;
    this.deflectSuccesses = 0;
    this.deflectPunishUntil = 0;
    this.consecutiveFastCrits = 0;
    this.targetStillTicks = 0;
    this.lastCounterCheckAt = 0;
    this.lastTurnbackArmAt = 0;
    this.lastSHoldDeflectArmAt = 0;
    this.lastDoubleJumpArmAt = 0;
    this.lastThreeBlockerArmAt = 0;

    // Persistent Per-Target Memory & Sticky Winning Playstyle Lock
    this.targetProfiles = new Map();
    this.currentTargetKey = '';
    this.lockedBucket = null;
    this.lockedAt = 0;
    this.lockedLossesInRow = 0;
    this.lockedWindow = [];
    this.lockCooldownUntil = 0;

    // 5-State Competitive Sword State Machine
    this.swordState = 'ENGAGE_NEUTRAL';
    this.flyoutUntil = 0;
    this.flyoutStartedAt = 0;
    this.lastFlyoutEndedAt = 0;
    this.lastFlyoutHadCrit = false;
    this.quickComboUntil = 0;
    this.quickComboStartHits = 0;
    this.spacingResetUntil = 0;
    this.lastSpacingResetAt = 0;

    // Effective target HP & recent pressure estimator (works even on servers hiding raw entity.health!)
    this.trackedTargetName = '';
    this.targetEstimatedHp = 20;
    this.targetLastReportedHp = 20;
    this.serverReportsHealth = false;
    this.targetWasUsingNonShield = false;
    this.targetEatingStartedAt = 0;
    this.recentDamageEvents = [];
    this.prevEnemyYaw = null;
    this.prevEnemyYawAt = 0;
    this.enemyYawVel = 0;
  }

  createInitialWeights(botIndex = 0) {
    const offset = ((Number(botIndex) || 0) % 5 - 2) * 0.04;
    return {
      critAggro: clamp(0.86 + offset, 0.58, 0.99),
      comboToCrit: clamp(0.90 - offset * 0.5, 0.68, 0.99),
      lungeDCrit: clamp(0.84 + offset * 0.5, 0.55, 0.99),
      dCritBackStab: clamp(0.86 - offset * 0.5, 0.58, 0.99),
      deflect: clamp(0.80 + offset, 0.50, 0.98),
      noKBCrit: clamp(0.76 + offset, 0.42, 0.96),
      pCrit: clamp(0.80 - offset, 0.45, 0.97),
      doubleCrit: clamp(0.88 + offset * 0.5, 0.55, 0.99),
      uppercut: clamp(0.72 - offset * 0.5, 0.35, 0.95),
      sidesweep: clamp(0.60 + offset, 0.25, 0.95),
      backsweep: clamp(0.56 - offset, 0.25, 0.95),
      fallingSprintHit: clamp(0.62 + offset * 0.5, 0.25, 0.95),
      followupSweep: clamp(0.64 - offset * 0.5, 0.25, 0.95),
      sHoldDeflect: clamp(0.60 + offset, 0.30, 0.90),
      pickHit: clamp(0.68 - offset, 0.30, 0.95),
      strafe: clamp(0.40 + offset * 0.5, 0.20, 0.62),
      straightLine: clamp(0.90 - offset * 0.3, 0.78, 0.98),
    };
  }

  createEmptyBucketStats() {
    return {
      fast_trade: { wins: 0, losses: 0 },
      delayed_combo: { wins: 0, losses: 0 },
      crit_chain: { wins: 0, losses: 0 },
      deflect_strafe: { wins: 0, losses: 0 },
    };
  }

  cloneBucketStats(stats = {}) {
    const out = this.createEmptyBucketStats();
    for (const k of Object.keys(out)) {
      if (stats[k]) {
        out[k] = {
          wins: Number(stats[k].wins) || 0,
          losses: Number(stats[k].losses) || 0,
        };
      }
    }
    return out;
  }

  normalizeTargetKey(name) {
    return typeof name === 'string' ? name.trim().toLowerCase() : '';
  }

  saveCurrentTargetProfile() {
    if (!this.currentTargetKey) return;
    const clonedTech = new Map();
    for (const [k, v] of this.techStats.entries()) {
      clonedTech.set(k, { wins: Number(v.wins) || 0, losses: Number(v.losses) || 0 });
    }
    this.targetProfiles.set(this.currentTargetKey, {
      weights: { ...this.weights },
      bucketStats: this.cloneBucketStats(this.bucketStats),
      techStats: clonedTech,
      opponentStyle: this.opponentStyle || 'unknown',
      opponentEstimatedCooldown: this.opponentEstimatedCooldown || 625,
      tradesWon: this.tradesWon || 0,
      tradesLost: this.tradesLost || 0,
      lockedBucket: this.lockedBucket || null,
      lockedAt: this.lockedAt || 0,
      lockedLossesInRow: this.lockedLossesInRow || 0,
      lockedWindow: Array.isArray(this.lockedWindow) ? [...this.lockedWindow] : [],
      lockCooldownUntil: this.lockCooldownUntil || 0,
      adaptedCounter: this.adaptedCounter || 'combo_dcrit_mastery',
    });
  }

  loadTargetProfile(targetName) {
    const key = this.normalizeTargetKey(targetName);
    this.currentTargetKey = key;
    const saved = key ? this.targetProfiles.get(key) : null;
    if (saved) {
      this.weights = { ...saved.weights };
      this.bucketStats = this.cloneBucketStats(saved.bucketStats);
      this.techStats = new Map();
      if (saved.techStats) {
        for (const [k, v] of saved.techStats.entries()) {
          this.techStats.set(k, { wins: Number(v.wins) || 0, losses: Number(v.losses) || 0 });
        }
      }
      this.opponentStyle = saved.opponentStyle || 'unknown';
      this.opponentEstimatedCooldown = saved.opponentEstimatedCooldown || 625;
      this.tradesWon = saved.tradesWon || 0;
      this.tradesLost = saved.tradesLost || 0;
      this.lockedBucket = saved.lockedBucket || null;
      this.lockedAt = saved.lockedAt || 0;
      this.lockedLossesInRow = saved.lockedLossesInRow || 0;
      this.lockedWindow = Array.isArray(saved.lockedWindow) ? [...saved.lockedWindow] : [];
      this.lockCooldownUntil = saved.lockCooldownUntil || 0;
      this.adaptedCounter = saved.lockedBucket
        ? `locked_${saved.lockedBucket}`
        : (saved.adaptedCounter || 'combo_dcrit_mastery');
      return true;
    }

    this.weights = this.createInitialWeights(this.botIndex);
    this.bucketStats = this.createEmptyBucketStats();
    this.techStats = new Map();
    this.opponentStyle = 'unknown';
    this.opponentEstimatedCooldown = 625;
    this.tradesWon = 0;
    this.tradesLost = 0;
    this.lockedBucket = null;
    this.lockedAt = 0;
    this.lockedLossesInRow = 0;
    this.lockedWindow = [];
    this.lockCooldownUntil = 0;
    this.adaptedCounter = 'combo_dcrit_mastery';
    return false;
  }

  switchTargetProfile(targetName) {
    const nextKey = this.normalizeTargetKey(targetName);
    if (!nextKey || nextKey === this.currentTargetKey) return;
    this.saveCurrentTargetProfile();
    this.loadTargetProfile(nextKey);
    // Clear transient per-duel combat timers so previous opponent streaks/swings never bleed into the new FFA target
    this.lastTargetSwingAt = 0;
    this.lastDeflectSwingSeenAt = 0;
    this.pendingDeflectCheckAt = 0;
    this.targetShieldDisabledUntil = 0;
    this.opponentAttackTimestamps = [];
    this.recentOpponentEvents = [];
    this.lastEventAtByType.clear();
    this.opponentCritAttempts = 0;
    this.opponentConsecutiveCrits = 0;
    this.opponentNoKBCrits = 0;
    this.opponentSprintHits = 0;
    this.opponentShieldUseCount = 0;
    this.opponentSCritCount = 0;
    this.opponentBackoutCount = 0;
    this.opponentJumpResetDetected = false;
    this.recentTradeLog = [];
    this.critSuppressionUntil = 0;
    this.groundedSuppressionUntil = 0;
    this.whiffBaitUntil = 0;
    this.mirrorDetected = false;
    this.mutualSwingSyncCount = 0;
    this.recentMutualSyncAt = [];
    this.deflectPunishUntil = 0;
    this.consecutiveFastCrits = 0;
    this.targetStillTicks = 0;
    this.swordState = 'ENGAGE_NEUTRAL';
    this.flyoutUntil = 0;
    this.flyoutStartedAt = 0;
    this.lastFlyoutEndedAt = 0;
    this.lastFlyoutHadCrit = false;
    this.quickComboUntil = 0;
    this.quickComboStartHits = 0;
    this.spacingResetUntil = 0;
    this.prevEnemyYaw = null;
    this.prevEnemyYawAt = 0;
    this.enemyYawVel = 0;
  }

  setBotIdentity(botIndex = 0) {
    this.botIndex = Number(botIndex) || 0;
    if (!this.currentTargetKey || !this.targetProfiles.has(this.currentTargetKey)) {
      this.weights = this.createInitialWeights(this.botIndex);
    }
    this.tempoMixupPhase = this.botIndex % 3;
  }

  resetOpponentLog(nextTargetName = '') {
    this.saveCurrentTargetProfile();
    const resolvedTarget = nextTargetName || this.combat?.targetUsername || '';
    const loadedExisting = this.loadTargetProfile(resolvedTarget);

    this.opponentAttackTimestamps = [];
    this.recentOpponentEvents = [];
    this.lastEventAtByType.clear();
    if (!loadedExisting) {
      this.opponentEstimatedCooldown = 625;
      this.opponentStyle = 'unknown';
      this.adaptedCounter = 'combo_dcrit_mastery';
      this.tradesWon = 0;
      this.tradesLost = 0;
    }
    this.opponentCritAttempts = 0;
    this.opponentConsecutiveCrits = 0;
    this.opponentNoKBCrits = 0;
    this.opponentSprintHits = 0;
    this.opponentShieldUseCount = 0;
    this.opponentSCritCount = 0;
    this.opponentBackoutCount = 0;
    this.opponentJumpResetDetected = false;
    this.adaptationStage = 0;
    this.lastActionTag = 'combo_sprint';
    this.recentTradeLog = [];
    this.tradeEventsSinceDecay = 0;
    this.critSuppressionUntil = 0;
    this.groundedSuppressionUntil = 0;
    this.whiffBaitUntil = 0;
    this.lastWhiffBaitArmAt = 0;
    this.mirrorDetected = false;
    this.mutualSwingSyncCount = 0;
    this.recentMutualSyncAt = [];
    this.tempoMixupPhase = this.botIndex % 3;
    this.lastTempoRotateAt = 0;
    this.deflectAttempts = 0;
    this.deflectSuccesses = 0;
    this.deflectPunishUntil = 0;
    this.consecutiveFastCrits = 0;
    this.targetStillTicks = 0;
    this.pendingDeflectCheckAt = 0;
    this.swordState = 'ENGAGE_NEUTRAL';
    this.flyoutUntil = 0;
    this.flyoutStartedAt = 0;
    this.lastFlyoutEndedAt = 0;
    this.lastFlyoutHadCrit = false;
    this.quickComboUntil = 0;
    this.quickComboStartHits = 0;
    this.spacingResetUntil = 0;
    this.lastSpacingResetAt = 0;
    this.trackedTargetName = resolvedTarget || '';
    this.targetEstimatedHp = 20;
    this.targetLastReportedHp = 20;
    this.serverReportsHealth = false;
    this.targetWasUsingNonShield = false;
    this.targetEatingStartedAt = 0;
    this.recentDamageEvents = [];
    this.prevEnemyYaw = null;
    this.prevEnemyYawAt = 0;
    this.enemyYawVel = 0;
  }

  nudgeWeight(key, delta, min = 0.20, max = 0.99) {
    if (typeof this.weights[key] !== 'number') return;
    this.weights[key] = clamp(this.weights[key] + delta, min, max);
  }

  getActionBucket(tag, wasCritHit = false) {
    if (
      wasCritHit ||
      tag === 'lunge_dcrit' ||
      tag === 'strafe_dcrit' ||
      tag === 'strafe_flyout_crit' ||
      tag === 'flyout_crit' ||
      tag === 'flyout_lunge_uppercut' ||
      tag === 'double_crit' ||
      tag === 'dcrit_backstab' ||
      tag === 'p_crit' ||
      tag === 'nokb_crit' ||
      tag === 'uppercut' ||
      tag === 'agro_crit_spam' ||
      tag === 'crit'
    ) {
      return 'crit_chain';
    }
    if (tag === 'delayed_sprint' || tag === 'sprint_sweep') {
      return 'delayed_combo';
    }
    if (
      tag === 'sidesweep' ||
      tag === 'backsweep' ||
      tag === 's_hold_deflect' ||
      tag === 'deflect_punish' ||
      tag === 'reverse_deflect' ||
      tag === 'whiff_bait'
    ) {
      return 'deflect_strafe';
    }
    return 'fast_trade';
  }

  getBucketPerf(bucket) {
    const now = Date.now();
    let wins = 0;
    let losses = 0;
    for (const entry of this.recentTradeLog) {
      if (now - entry.at <= 9000 && entry.bucket === bucket) {
        if (entry.won) wins += 1;
        else losses += 1;
      }
    }
    const stat = this.bucketStats[bucket];
    if (stat) {
      wins += stat.wins * 0.4;
      losses += stat.losses * 0.4;
    }
    const total = wins + losses;
    return { total, rate: total >= 1.5 ? wins / total : 0.5 };
  }

  pushOpponentEvent(type, now = Date.now(), throttleMs = 0) {
    if (throttleMs > 0) {
      const prevAt = this.lastEventAtByType.get(type) || 0;
      if (now - prevAt < throttleMs) return;
      this.lastEventAtByType.set(type, now);
    }
    this.recentOpponentEvents.push({ at: now, type });
    if (this.recentOpponentEvents.length > 40) {
      this.recentOpponentEvents.shift();
    }
  }

  recordTradeOutcome(won, actionTag = this.lastActionTag, wasCritHit = false, meta = {}) {
    const now = Date.now();
    const targetName = this.combat?.targetUsername || this.trackedTargetName || '';
    if (targetName && !this.currentTargetKey) {
      this.currentTargetKey = this.normalizeTargetKey(targetName);
    }

    const tag = actionTag || 'combo_sprint';
    const stat = this.techStats.get(tag) || { wins: 0, losses: 0 };
    const bucket = this.getActionBucket(tag, wasCritHit);
    const botAirborne = Boolean(meta.botWasAirborne);
    const enemyAirborne = Boolean(meta.enemyWasAirborne);

    // Keep proven statistics intact while a winning playstyle is locked; gentle decay only when still exploring
    if (!this.lockedBucket) {
      this.tradeEventsSinceDecay += 1;
      if (this.tradeEventsSinceDecay >= 10) {
        this.tradeEventsSinceDecay = 0;
        for (const s of this.techStats.values()) {
          s.wins *= 0.90;
          s.losses *= 0.90;
        }
        for (const b of Object.values(this.bucketStats)) {
          b.wins *= 0.90;
          b.losses *= 0.90;
        }
      }
    }

    if (won) {
      this.tradesWon += 1;
      stat.wins += 1;
      if (this.bucketStats[bucket]) this.bucketStats[bucket].wins += 1;
      this.consecutiveFastCrits = wasCritHit ? this.consecutiveFastCrits + 1 : 0;
      const estDmg = wasCritHit ? 4.4 : 2.8;
      this.targetEstimatedHp = clamp(this.targetEstimatedHp - estDmg, 0.5, 20);
      this.recentDamageEvents.push({ at: now, dmg: estDmg });
      if (this.recentDamageEvents.length > 16) this.recentDamageEvents.shift();
    } else {
      this.tradesLost += 1;
      stat.losses += 1;
      if (this.bucketStats[bucket]) this.bucketStats[bucket].losses += 1;
      this.consecutiveFastCrits = 0;
    }
    this.techStats.set(tag, stat);

    this.recentTradeLog.push({ at: now, won, bucket, botAirborne, enemyAirborne, actionTag: tag });
    this.recentTradeLog = this.recentTradeLog.filter((e) => now - e.at <= 10000).slice(-14);

    // Evaluate Persistent Playstyle Lock: lock onto what works, hold through fluke hits, unlock ONLY if truly countered
    if (this.lockedBucket) {
      this.lockedWindow.push(Boolean(won));
      if (this.lockedWindow.length > 5) this.lockedWindow.shift();
      this.lockedLossesInRow = won ? 0 : this.lockedLossesInRow + 1;
      const recentWinsCount = this.lockedWindow.filter(Boolean).length;
      const windowLossRateBroken = this.lockedWindow.length >= 4 && (recentWinsCount / this.lockedWindow.length) < 0.35;
      if (this.lockedLossesInRow >= 3 || (this.combat?.consecutiveHitsTaken || 0) >= 3 || windowLossRateBroken) {
        this.lockedBucket = null;
        this.lockedLossesInRow = 0;
        this.lockedWindow = [];
        this.lockCooldownUntil = now + 2200;
        this.adaptedCounter = 're_adapting';
      } else {
        // Still winning overall with locked playstyle -> keep suppressions off & never throw away the working weights on 1-2 fluke hits!
        if (this.lockedBucket === 'crit_chain') {
          this.critSuppressionUntil = 0;
        } else if (this.lockedBucket === 'fast_trade' || this.lockedBucket === 'delayed_combo') {
          this.groundedSuppressionUntil = 0;
        }
        this.adaptedCounter = `locked_${this.lockedBucket}`;
        if (!won) {
          this.saveCurrentTargetProfile();
          return;
        }
      }
    } else if (now >= this.lockCooldownUntil && won) {
      const recentBucketEvents = this.recentTradeLog.filter((e) => now - e.at <= 7500 && e.bucket === bucket);
      const recentCleanStreak = recentBucketEvents.length >= 4 && recentBucketEvents.every((e) => e.won) && this.tradesWon >= this.tradesLost + 2;
      const bStat = this.bucketStats[bucket] || { wins: 0, losses: 0 };
      const bTotal = bStat.wins + bStat.losses;
      const cumulativeDominant = bStat.wins >= 5 && (bStat.wins - bStat.losses) >= 3 && (bStat.wins / Math.max(1, bTotal)) >= 0.65;
      if (recentCleanStreak || cumulativeDominant) {
        this.lockedBucket = bucket;
        this.lockedAt = now;
        this.lockedLossesInRow = 0;
        this.lockedWindow = [true];
        this.adaptedCounter = `locked_${bucket}`;
        if (bucket === 'crit_chain') this.critSuppressionUntil = 0;
        if (bucket === 'fast_trade' || bucket === 'delayed_combo') this.groundedSuppressionUntil = 0;
      }
    }

    // Fast Rolling Counter-Adaptation (runs when unlocked, or purely reinforces when locked + winning)
    if (!this.lockedBucket) {
      const recentWindow = this.recentTradeLog.filter((e) => now - e.at <= 4000);
      const airborneLosses = recentWindow.filter((e) => !e.won && e.botAirborne).length;
      const groundedLosses = recentWindow.filter((e) => !e.won && !e.botAirborne).length;
      const critWins = recentWindow.filter((e) => e.won && e.bucket === 'crit_chain').length;

      if (airborneLosses >= 3) {
        this.critSuppressionUntil = Math.max(this.critSuppressionUntil, now + 1500);
        this.nudgeWeight('critAggro', -0.06);
        this.nudgeWeight('doubleCrit', -0.06);
        this.nudgeWeight('deflect', 0.08);
        this.nudgeWeight('pickHit', 0.08);
        this.nudgeWeight('sidesweep', 0.07);
      } else if (critWins >= 1) {
        this.critSuppressionUntil = 0;
      }

      if (groundedLosses >= 2 && airborneLosses === 0) {
        this.groundedSuppressionUntil = Math.max(this.groundedSuppressionUntil, now + 2600);
        this.nudgeWeight('lungeDCrit', 0.08);
        this.nudgeWeight('pCrit', 0.08);
        this.nudgeWeight('uppercut', 0.08);
        this.nudgeWeight('sidesweep', 0.08);
        if (now - this.lastTempoRotateAt > 1100) {
          this.tempoMixupPhase = (this.tempoMixupPhase + 1) % 3;
          this.lastTempoRotateAt = now;
        }
      }
    }

    if (won) {
      if (tag === 'lunge_dcrit' || tag === 'double_crit') {
        this.nudgeWeight('lungeDCrit', 0.07);
        this.nudgeWeight('doubleCrit', 0.07);
        this.nudgeWeight('comboToCrit', 0.05);
        this.nudgeWeight('straightLine', 0.05);
      } else if (tag === 'dcrit_backstab') {
        this.nudgeWeight('dCritBackStab', 0.08);
        this.nudgeWeight('doubleCrit', 0.06);
      } else if (tag === 's_hold_deflect' || tag === 'deflect_punish' || tag === 'whiff_bait') {
        this.nudgeWeight('deflect', 0.07);
        this.nudgeWeight('sHoldDeflect', 0.07);
        this.nudgeWeight('strafe', 0.05);
      } else if (tag === 'three_blocker') {
        this.nudgeWeight('straightLine', 0.06);
        this.nudgeWeight('comboToCrit', 0.04);
      } else if (tag === 'crit' || tag === 'agro_crit_spam') {
        this.nudgeWeight('critAggro', 0.06);
        this.nudgeWeight('comboToCrit', 0.05);
      } else if (tag === 'nokb_crit') {
        this.nudgeWeight('noKBCrit', 0.08);
        this.nudgeWeight('straightLine', 0.04);
      } else if (tag === 'p_crit') {
        this.nudgeWeight('pCrit', 0.09);
      } else if (tag === 'uppercut') {
        this.nudgeWeight('uppercut', 0.08);
      } else if (tag === 'sidesweep') {
        this.nudgeWeight('sidesweep', 0.09);
        this.nudgeWeight('strafe', 0.06);
      } else if (tag === 'backsweep') {
        this.nudgeWeight('backsweep', 0.09);
        this.nudgeWeight('strafe', 0.05);
      } else if (tag === 'falling_sprint') {
        this.nudgeWeight('fallingSprintHit', 0.09);
      } else if (tag === 'pick_hit') {
        this.nudgeWeight('pickHit', 0.08);
      } else {
        this.nudgeWeight('comboToCrit', 0.05);
        this.nudgeWeight('lungeDCrit', 0.04);
        this.nudgeWeight('straightLine', 0.04);
      }
      this.saveCurrentTargetProfile();
      return;
    }

    // Out-traded while unlocked -> fast counter-weight shift within 1-2 losses
    if (tag === 'lunge_dcrit' || tag === 'double_crit' || tag === 'crit') {
      this.nudgeWeight('deflect', 0.08);
      this.nudgeWeight('sHoldDeflect', 0.07);
      this.nudgeWeight('dCritBackStab', 0.06);
      this.nudgeWeight('sidesweep', 0.06);
      this.nudgeWeight('strafe', 0.03, 0.20, 0.62);
    } else if (tag === 'nokb_crit') {
      this.nudgeWeight('noKBCrit', -0.08);
      this.nudgeWeight('sidesweep', 0.07);
      this.nudgeWeight('sHoldDeflect', 0.07);
      this.nudgeWeight('deflect', 0.08);
      this.nudgeWeight('strafe', 0.03, 0.20, 0.62);
    } else if (tag === 'combo_sprint' || tag === 'three_blocker' || tag === 'delayed_sprint') {
      this.nudgeWeight('deflect', 0.08);
      this.nudgeWeight('sidesweep', 0.07);
      this.nudgeWeight('pickHit', 0.09);
      this.nudgeWeight('lungeDCrit', 0.07);
      this.nudgeWeight('strafe', 0.03, 0.20, 0.62);
    } else {
      this.nudgeWeight('deflect', 0.08);
      this.nudgeWeight('pickHit', 0.08);
      this.nudgeWeight('straightLine', 0.04, 0.78, 0.98);
    }
    this.saveCurrentTargetProfile();
  }

  onTargetSwing(targetEntity) {
    const now = Date.now();
    this.lastTargetSwingAt = now;
    this.opponentAttackTimestamps.push(now);
    if (this.opponentAttackTimestamps.length > 20) {
      this.opponentAttackTimestamps.shift();
    }

    if (this.combat?.lastAttackAt > 0 && Math.abs(now - this.combat.lastAttackAt) <= 95) {
      this.mutualSwingSyncCount += 1;
      this.recentMutualSyncAt.push(now);
    }

    const enemyWeaponName = targetEntity?.equipment?.[0]?.name || targetEntity?.heldItem?.name;
    if (enemyWeaponName && this.combat?.getWeaponStats) {
      const stats = this.combat.getWeaponStats(enemyWeaponName);
      if (stats?.cooldownMs) {
        this.opponentEstimatedCooldown = stats.cooldownMs;
      }
    } else if (this.opponentAttackTimestamps.length >= 2) {
      const len = this.opponentAttackTimestamps.length;
      const delta = this.opponentAttackTimestamps[len - 1] - this.opponentAttackTimestamps[len - 2];
      if (delta >= 250 && delta <= 1700) {
        this.opponentEstimatedCooldown = Math.round(this.opponentEstimatedCooldown * 0.55 + delta * 0.45);
      }
    }

    if (targetEntity) {
      const trackedVel = this.combat?.trackedTargetVel;
      const vy = trackedVel ? trackedVel.y : (targetEntity.velocity?.y ?? 0);
      const horiz = trackedVel
        ? Math.hypot(trackedVel.x, trackedVel.z)
        : Math.hypot(targetEntity.velocity?.x ?? 0, targetEntity.velocity?.z ?? 0);
      const airborne = this.combat?.targetAirborneTicks > 0 || !targetEntity.onGround;
      if (airborne && vy < -0.06) {
        this.opponentCritAttempts += 1;
        this.opponentConsecutiveCrits += 1;
        this.pushOpponentEvent('crit', now);
        if (horiz >= 0.13) {
          this.opponentNoKBCrits += 1;
          this.pushOpponentEvent('nokb_crit', now);
        }
      } else {
        this.opponentConsecutiveCrits = 0;
        this.opponentSprintHits += 1;
        this.pushOpponentEvent('sprint', now);
      }
    }

    // If we were actively deflecting when they swung, check in 140ms if we dodged it cleanly!
    if (
      this.combat.mode === 'deflect' ||
      now < this.combat.sHoldDeflectUntil ||
      now < this.whiffBaitUntil ||
      this.combat.reverseDeflectWindow
    ) {
      this.lastDeflectSwingSeenAt = now;
      this.pendingDeflectCheckAt = now + 140;
    }

    this.classifyOpponentStyle(now);
  }

  observeOpponentPhysics(ctx) {
    const te = ctx.targetEntity;
    if (!te) return;

    // Confirm successful deflection if opponent swung during our deflect/whiff-bait and missed us!
    if (this.pendingDeflectCheckAt > 0 && ctx.now >= this.pendingDeflectCheckAt) {
      this.pendingDeflectCheckAt = 0;
      if (this.combat.lastHurtAt < this.lastDeflectSwingSeenAt - 20) {
        this.deflectSuccesses += 1;
        this.deflectPunishUntil = ctx.now + 750; // Immediate punish window: Lunge into D-Crit / Backstab!
        this.nudgeWeight('deflect', 0.06);
      }
    }

    if (typeof te.yaw === 'number') {
      if (typeof this.prevEnemyYaw === 'number' && this.prevEnemyYawAt > 0) {
        const dtTicks = Math.max(0.5, (ctx.now - this.prevEnemyYawAt) / 50);
        const instantVel = normalizeAngle(te.yaw - this.prevEnemyYaw) / dtTicks;
        this.enemyYawVel = this.enemyYawVel * 0.4 + instantVel * 0.6;
      }
      this.prevEnemyYaw = te.yaw;
      this.prevEnemyYawAt = ctx.now;
    }

    const targetOnGround = typeof ctx.targetOnGround === 'boolean' ? ctx.targetOnGround : Boolean(te.onGround);
    const targetVelY = typeof ctx.targetVelY === 'number' ? ctx.targetVelY : (te.velocity?.y ?? 0);

    if (
      this.opponentLastOnGround &&
      !targetOnGround &&
      targetVelY > 0.22 &&
      ctx.now - this.combat.lastTargetHurtAt < 280
    ) {
      this.opponentJumpResetDetected = true;
      this.opponentJumpResetAt = ctx.now;
      this.pushOpponentEvent('jump_reset', ctx.now, 280);
    } else if (ctx.now - this.opponentJumpResetAt > 2500) {
      this.opponentJumpResetDetected = false;
    }
    this.opponentLastOnGround = targetOnGround;

    if (ctx.targetShielding) {
      this.opponentShieldUseCount += 1;
      this.pushOpponentEvent('shield', ctx.now, 260);
    }
    if (ctx.targetRetreating && ctx.distance > 2.65 && ctx.distance < 4.5) {
      this.opponentBackoutCount += 1;
      this.pushOpponentEvent('backout', ctx.now, 260);
    }
    if (!targetOnGround && targetVelY < -0.06 && ctx.targetRetreating) {
      this.opponentSCritCount += 1;
      this.pushOpponentEvent('scrit', ctx.now, 260);
    }

    if (ctx.now - this.lastCounterCheckAt > 350) {
      this.lastCounterCheckAt = ctx.now;
      this.classifyOpponentStyle(ctx.now);
      this.updateDynamicAdaptation(ctx);
    }
  }

  classifyOpponentStyle(now = Date.now()) {
    this.recentOpponentEvents = this.recentOpponentEvents.filter((e) => now - e.at <= 10000);
    const counts = { crit: 0, nokb_crit: 0, sprint: 0, scrit: 0, shield: 0, backout: 0, jump_reset: 0 };
    for (const e of this.recentOpponentEvents) {
      if (counts[e.type] !== undefined) counts[e.type] += 1;
    }

    if (counts.shield >= 3) {
      this.opponentStyle = 'shield_turtle';
    } else if (counts.scrit >= 3) {
      this.opponentStyle = 'scritter';
    } else if (counts.nokb_crit >= 3) {
      this.opponentStyle = 'nokb_brawler';
    } else if (counts.crit >= 3 || (this.opponentCritAttempts >= 4 && this.opponentConsecutiveCrits >= 2)) {
      this.opponentStyle = 'crit_spammer';
    } else if (counts.backout >= 4) {
      this.opponentStyle = 'baiter';
    } else if (counts.sprint >= 2 && (this.combat.consecutiveHitsTaken >= 1 || this.tradesLost > this.tradesWon)) {
      this.opponentStyle = 'combo_player';
    } else if (this.recentOpponentEvents.length >= 2 || this.opponentAttackTimestamps.length >= 2) {
      this.opponentStyle = 'aggressive';
    } else {
      this.opponentStyle = 'unknown';
    }

    this.recentMutualSyncAt = this.recentMutualSyncAt.filter((t) => now - t <= 6000);
    const recentLosingOrEven = this.tradesLost >= 2 && this.tradesWon <= this.tradesLost;
    this.mirrorDetected = Boolean(
      (this.opponentEstimatedCooldown >= 560 &&
        this.opponentEstimatedCooldown <= 680 &&
        recentLosingOrEven &&
        (this.recentMutualSyncAt.length >= 2 || (counts.jump_reset >= 1 && this.combat.consecutiveHitsTaken >= 1)))
    );
  }

  updateDynamicAdaptation(ctx) {
    // When a winning playstyle is locked against this opponent, keep it steady instead of thrashing weights!
    if (this.lockedBucket) {
      this.adaptationStage = 0;
      this.adaptedCounter = `locked_${this.lockedBucket}`;
      return;
    }

    const balance = this.combat.recentTradeBalance || 0;
    const hardLosing = this.combat.consecutiveHitsTaken >= 2 || balance <= -2;
    const losing = this.combat.consecutiveHitsTaken >= 1 || balance <= -1 || this.mirrorDetected;
    this.adaptationStage = hardLosing ? 2 : (losing || this.opponentStyle !== 'unknown' ? 1 : 0);

    if (ctx.now - this.lastTempoRotateAt > 1800 && (hardLosing || this.mirrorDetected)) {
      this.tempoMixupPhase = (this.tempoMixupPhase + 1) % 3;
      this.lastTempoRotateAt = ctx.now;
    }

    if (ctx.now < this.critSuppressionUntil) {
      this.adaptedCounter = 'grounded_anti_air_combo';
      return;
    }
    if (this.mirrorDetected) {
      const mirrorLabels = ['mirror_whiff_bait', 'mirror_angle_delay', 'mirror_crit_break'];
      this.adaptedCounter = mirrorLabels[this.tempoMixupPhase % 3];
    }

    switch (this.opponentStyle) {
      case 'crit_spammer':
        this.nudgeWeight('deflect', 0.08);
        this.nudgeWeight('sHoldDeflect', 0.08);
        this.nudgeWeight('pCrit', 0.07);
        this.nudgeWeight('dCritBackStab', 0.06);
        if (ctx.isHighPing) this.nudgeWeight('fallingSprintHit', 0.08);
        else this.nudgeWeight('backsweep', 0.08);
        if (!this.mirrorDetected) this.adaptedCounter = 'deflect_into_dcrit';
        break;
      case 'scritter':
        this.nudgeWeight('lungeDCrit', 0.08);
        this.nudgeWeight('pCrit', 0.09);
        this.nudgeWeight('noKBCrit', 0.07);
        this.nudgeWeight('uppercut', 0.08);
        if (!this.mirrorDetected) this.adaptedCounter = 'lunge_dcrit_crush';
        break;
      case 'nokb_brawler':
        this.nudgeWeight('sidesweep', 0.09);
        this.nudgeWeight('dCritBackStab', 0.08);
        this.nudgeWeight('sHoldDeflect', 0.08);
        this.nudgeWeight('deflect', 0.08);
        if (!this.mirrorDetected) this.adaptedCounter = 'sidesweep_dcrit_backstab';
        break;
      case 'combo_player':
        this.nudgeWeight('deflect', 0.08);
        this.nudgeWeight('pickHit', 0.09);
        this.nudgeWeight('sidesweep', 0.08);
        this.nudgeWeight('lungeDCrit', 0.07);
        if (!this.mirrorDetected) this.adaptedCounter = 'deflect_steal_combo';
        break;
      case 'baiter':
        this.nudgeWeight('fallingSprintHit', 0.09);
        this.nudgeWeight('followupSweep', 0.08);
        this.nudgeWeight('lungeDCrit', 0.08);
        if (!this.mirrorDetected) this.adaptedCounter = 'lunge_falling_sprint_dcrit';
        break;
      case 'shield_turtle':
        this.nudgeWeight('dCritBackStab', 0.09);
        this.nudgeWeight('doubleCrit', 0.08);
        if (!this.mirrorDetected) this.adaptedCounter = 'axe_flank_backstab';
        break;
      default:
        this.nudgeWeight('comboToCrit', 0.04);
        this.nudgeWeight('lungeDCrit', 0.04);
        if (!this.mirrorDetected) this.adaptedCounter = 'combo_dcrit_mastery';
        break;
    }
    this.saveCurrentTargetProfile();
  }

  markTargetShieldDisabled(durationMs = 5000) {
    this.targetShieldDisabledUntil = Date.now() + durationMs;
  }

  isTargetRetreating(botPos, targetEntity, velOverride = null) {
    const vel = velOverride || targetEntity?.velocity;
    const tPos = targetEntity?.position;
    if (!botPos || !tPos || !vel) return false;

    const toTargetX = tPos.x - botPos.x;
    const toTargetZ = tPos.z - botPos.z;
    const len = Math.hypot(toTargetX, toTargetZ);
    if (len < 0.01 || Math.hypot(vel.x, vel.z) < 0.05) return false;

    return (vel.x * toTargetX + vel.z * toTargetZ) / len > 0.07;
  }

  isTargetApproaching(botPos, targetEntity, velOverride = null) {
    const vel = velOverride || targetEntity?.velocity;
    const tPos = targetEntity?.position;
    if (!botPos || !tPos || !vel) return false;

    const toBotX = botPos.x - tPos.x;
    const toBotZ = botPos.z - tPos.z;
    const len = Math.hypot(toBotX, toBotZ);
    if (len < 0.01) return false;

    return (vel.x * toBotX + vel.z * toBotZ) / len > 0.07;
  }

  isTargetFacingAway(botPos, targetEntity) {
    if (!botPos || !targetEntity?.position || typeof targetEntity.yaw !== 'number') return false;
    const dist = botPos.distanceTo(targetEntity.position);
    if (dist < 1.85) return false;
    const dx = botPos.x - targetEntity.position.x;
    const dz = botPos.z - targetEntity.position.z;
    const angleToBot = Math.atan2(-dx, -dz);
    return Math.abs(normalizeAngle(targetEntity.yaw - angleToBot)) > 1.65;
  }

  isTargetUsingNonShieldItem(targetEntity) {
    if (!targetEntity) return false;
    const handFlags = Number(targetEntity.metadata?.[8] ?? 0);
    if ((handFlags & 0x01) === 0) return false;
    const activeOffhand = (handFlags & 0x02) !== 0;
    const activeItemName = activeOffhand
      ? targetEntity.equipment?.[1]?.name || ''
      : targetEntity.equipment?.[0]?.name || targetEntity.heldItem?.name || '';
    if (!activeItemName || activeItemName === 'shield' || activeItemName === 'bow' || activeItemName === 'crossbow') {
      return false;
    }
    return (
      activeItemName.includes('golden_apple') ||
      activeItemName.includes('potion') ||
      activeItemName.includes('apple') ||
      activeItemName.includes('cooked_') ||
      activeItemName.includes('steak') ||
      activeItemName.includes('porkchop') ||
      activeItemName.includes('mutton') ||
      activeItemName.includes('chicken') ||
      activeItemName.includes('bread') ||
      activeItemName.includes('carrot') ||
      activeItemName.includes('potato') ||
      activeItemName.includes('melon') ||
      activeItemName.includes('berries') ||
      activeItemName.includes('bottle') ||
      activeItemName.includes('bucket') ||
      activeItemName.includes('stew') ||
      activeItemName.includes('soup') ||
      activeItemName.includes('chorus_fruit') ||
      activeItemName.includes('kelp')
    );
  }

  onTargetDamaged(targetEntity) {
    if (!targetEntity) return;
    if (typeof targetEntity.health === 'number' && targetEntity.health < this.targetLastReportedHp) {
      const delta = this.targetLastReportedHp - targetEntity.health;
      this.targetEstimatedHp = clamp(Math.min(this.targetEstimatedHp, targetEntity.health), 0.5, 20);
      this.targetLastReportedHp = targetEntity.health;
      const now = Date.now();
      this.recentDamageEvents.push({ at: now, dmg: Math.max(1, delta) });
      if (this.recentDamageEvents.length > 16) this.recentDamageEvents.shift();
    }
  }

  syncTargetHealthModel(ctx, targetEatingOrUsing) {
    const targetName = this.combat.targetUsername || ctx.targetEntity?.username || '';
    if (targetName && this.normalizeTargetKey(targetName) !== this.currentTargetKey) {
      this.switchTargetProfile(targetName);
    }
    if (targetName && targetName !== this.trackedTargetName) {
      const switchedTargets = Boolean(this.trackedTargetName);
      this.trackedTargetName = targetName;
      if (switchedTargets || this.recentDamageEvents.length === 0) {
        const initialHp = typeof ctx.targetEntity?.health === 'number' ? ctx.targetEntity.health : 20;
        this.targetEstimatedHp = initialHp;
        this.targetLastReportedHp = initialHp;
        this.serverReportsHealth = Boolean(typeof ctx.targetEntity?.health === 'number' && ctx.targetEntity.health < 20);
        this.targetWasUsingNonShield = false;
        this.targetEatingStartedAt = 0;
        this.recentDamageEvents = [];
      }
    }

    const now = ctx.now;
    const rawHp = ctx.targetEntity?.health;
    if (typeof rawHp === 'number') {
      if (rawHp < 20) {
        this.serverReportsHealth = true;
        if (rawHp < this.targetEstimatedHp) {
          this.targetEstimatedHp = rawHp;
        } else if (rawHp > this.targetLastReportedHp + 0.5) {
          this.targetEstimatedHp = rawHp;
        }
      } else if (this.targetLastReportedHp < 20 && rawHp >= 20) {
        this.targetEstimatedHp = 20;
      }
      this.targetLastReportedHp = rawHp;
    }

    // Track completed eat/pot heals vs interrupted eats
    if (targetEatingOrUsing && !this.targetWasUsingNonShield) {
      this.targetEatingStartedAt = now;
    } else if (!targetEatingOrUsing && this.targetWasUsingNonShield) {
      if (now - this.targetEatingStartedAt >= 1350) {
        this.targetEstimatedHp = clamp(this.targetEstimatedHp + 7, 1, 20);
        this.recentDamageEvents = [];
      }
    }
    this.targetWasUsingNonShield = targetEatingOrUsing;

    // Gentle natural saturation regen decay over long lulls
    if (now - this.combat.lastHitLandedOnTarget > 4500 && this.targetEstimatedHp < 20) {
      this.targetEstimatedHp = Math.min(20, this.targetEstimatedHp + 0.12);
    }

    this.recentDamageEvents = this.recentDamageEvents.filter((e) => now - e.at <= 4500);
    const recentDamageBurst = this.recentDamageEvents.reduce((sum, e) => sum + e.dmg, 0);
    const reportedHp = typeof rawHp === 'number' ? rawHp : 20;
    if (typeof rawHp === 'number' && rawHp < 20) {
      this.serverReportsHealth = true;
      this.targetEstimatedHp = rawHp;
    } else if (!this.serverReportsHealth && (this.targetEstimatedHp <= 3.0 || recentDamageBurst >= 20)) {
      // Server hides raw entity.health (stays 20) -> prevent permanent false low-HP lock
      this.targetEstimatedHp = 16;
      this.recentDamageEvents = [];
    } else if (this.targetEstimatedHp <= 3.0 && recentDamageBurst >= 24) {
      this.targetEstimatedHp = 12;
      this.recentDamageEvents = [];
    }
    const effectiveTargetHp = Math.min(reportedHp, this.targetEstimatedHp);
    return { effectiveTargetHp, recentDamageBurst };
  }

  isTargetNearWall(botPos, targetEntity) {
    if (!botPos || !targetEntity?.position || typeof this.bot.blockAt !== 'function') return false;
    const dx = targetEntity.position.x - botPos.x;
    const dz = targetEntity.position.z - botPos.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) return false;

    const dirX = dx / len;
    const dirZ = dz / len;
    for (const step of [1.05, 1.55]) {
      const checkPos = targetEntity.position.offset(dirX * step, 0.5, dirZ * step);
      const block = this.bot.blockAt(checkPos);
      if (block && block.boundingBox === 'block' && !block.name?.includes('air')) {
        return true;
      }
    }
    return false;
  }

  getDynamicCycleTargets(ctx, effectiveTargetHp) {
    const fastPerf = this.getBucketPerf('fast_trade');
    const delayPerf = this.getBucketPerf('delayed_combo');
    const critPerf = this.getBucketPerf('crit_chain');
    const comboRate = Math.max(fastPerf.rate, delayPerf.rate);
    const critSuppressed = (ctx.now || Date.now()) < this.critSuppressionUntil;

    // Locked winning playstyle -> hold onto the winning cycle instead of wandering!
    if (this.lockedBucket === 'crit_chain' && !critSuppressed) {
      return { desiredComboHits: 1, desiredCritChain: 6 };
    }
    if (this.lockedBucket === 'fast_trade' || this.lockedBucket === 'delayed_combo') {
      const botHp = this.bot.health ?? 20;
      if (effectiveTargetHp <= 9.5 && botHp >= 12 && !critSuppressed) {
        return { desiredComboHits: 1, desiredCritChain: 5 };
      }
      return { desiredComboHits: 3, desiredCritChain: critSuppressed ? 1 : 4 };
    }

    let desiredComboHits = 1;
    let desiredCritChain = critSuppressed ? 1 : 4;

    if (this.opponentStyle === 'combo_player' || this.opponentStyle === 'nokb_brawler') {
      desiredComboHits = 2;
      desiredCritChain = critSuppressed ? 1 : 4;
    } else if (this.opponentStyle === 'crit_spammer') {
      desiredComboHits = 1;
      desiredCritChain = critSuppressed ? 1 : 4;
    } else if (this.opponentStyle === 'scritter' || this.opponentStyle === 'baiter' || this.opponentStyle === 'shield_turtle') {
      desiredComboHits = 1;
      desiredCritChain = critSuppressed ? 1 : 4;
    }

    if (fastPerf.total >= 2 && critPerf.total >= 2) {
      if (comboRate > critPerf.rate + 0.14) {
        desiredComboHits = Math.min(3, desiredComboHits + 1);
        desiredCritChain = 2;
      } else if (critPerf.rate > comboRate + 0.10 && !critSuppressed) {
        desiredComboHits = 1;
        desiredCritChain = 5;
      }
    }

    // Clean 3-block combo pocket (2.42-3.04 reach while holding combo): ride 3 crisp 3-block hits for free damage & dura before switching into D-crit chain!
    const reachNow = Number.isFinite(ctx.reachDist) ? ctx.reachDist : (ctx.distance ?? 99);
    if (
      this.combat.consecutiveHitsLanded >= 1 &&
      !ctx.recentlyHit &&
      reachNow >= 2.42 &&
      reachNow <= 3.04 &&
      effectiveTargetHp > 7.5
    ) {
      desiredComboHits = Math.max(desiredComboHits, reachNow >= 2.58 ? 3 : 2);
    }

    // Hurt bot against healthy enemy -> stay disciplined with 2-3 hit spacing combos & fish crits, don't feed pure sprint trades!
    if ((this.bot.health ?? 20) <= 8 && effectiveTargetHp >= 14) {
      desiredComboHits = Math.max(2, desiredComboHits);
      desiredCritChain = 3;
    } else if (effectiveTargetHp <= 10 && (this.bot.health ?? 20) >= 12 && !critSuppressed && (this.combat.consecutiveHitsLanded >= 1 || this.opponentStyle !== 'crit_spammer')) {
      // Pressing a clear HP lead mid-combo -> 1-hit into max-DPS multi-crit finish (neutral stays grounded per QZ rule!)
      desiredComboHits = 1;
      desiredCritChain = 5;
    }

    return { desiredComboHits, desiredCritChain };
  }

  async manageKitAndSurvival(ctx) {
    if (ctx.isBusy) return;

    const kit = this.bot.utils?.getKitProfile?.();
    if (!kit) return;

    const now = ctx.now;
    const healingManaged = Boolean(this.combat?.healing);

    // Offhand Totem/Shield and Band 1-4 Gap/Pot survival are controlled by HealingEngine (HT1 v2).
    if (!healingManaged) {
      const health = this.bot.health ?? 20;
      if (now - this.lastOffhandCheckAt > 180) {
        this.lastOffhandCheckAt = now;
        const offHandName = this.bot.inventory?.slots?.[45]?.name || '';
        const totemThreshold = this.opponentStyle === 'crit_spammer' ? 11.5 : 9.5;
        if (kit.hasTotem && health <= totemThreshold && !offHandName.includes('totem')) {
          this.bot.utils.equipTotem().catch(() => {});
        } else if (kit.hasShield && health > totemThreshold + 2 && offHandName !== 'shield' && !kit.hasTotem) {
          this.bot.utils.equipShield().catch(() => {});
        }
      }
    }

    if (!this.combat.isBreakingShield && !ctx.healMetrics?.blocksCombatAttack && now - this.lastRecoveryCheckAt > 160) {
      this.lastRecoveryCheckAt = now;
      const heldName = this.bot.heldItem?.name || '';
      const wantsSword = kit.hasSword;
      const hasRightWeapon = wantsSword
        ? heldName.includes('sword')
        : (heldName.includes('axe') && !heldName.includes('pickaxe')) || heldName === 'mace';

      if (!hasRightWeapon && (kit.hasSword || kit.hasAxe)) {
        this.bot.utils.equipWeapon(wantsSword).catch(() => {});
      }
    }
  }

  /**
   * Mastery Melee Brain:
   * 1. Deflections (S-Hold Crit Deflect, Deflect Strafe, Reverse Deflect, Backsweep / Falling Sprint) -> Punish!
   * 2. Combo -> Lunge -> D-Crit & Pass-Through D-Crit Backstab Chaining
   * 3. Insane Edge-of-Reach Spacing (2.52 - 2.92) Sprint Combos
   */
  decideTactics(ctx) {
    const kit = this.bot.utils?.getKitProfile?.() || { primaryType: 'sword', hasSword: true, hasAxe: false };
    const now = ctx.now;
    const w = this.weights;
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;

    const targetPing = this.bot.players[this.combat.targetUsername]?.ping || 0;
    const botPing = this.bot.player?.ping || 0;
    const combinedPing = targetPing + botPing;
    const isHighPing = combinedPing >= 110;

    this.observeOpponentPhysics({ ...ctx, isHighPing });

    const enemySwingAge = now - this.lastTargetSwingAt;
    const enemyCooldown = this.opponentEstimatedCooldown || 625;
    const enemyOnCooldown = this.lastTargetSwingAt > 0 && enemySwingAge < enemyCooldown * 0.78;
    const enemyReadyToSwing = this.lastTargetSwingAt === 0 || enemySwingAge >= enemyCooldown * 0.84;
    const opponentWhiffedRecently =
      this.lastTargetSwingAt > 0 &&
      enemySwingAge >= 100 &&
      enemySwingAge <= Math.min(560, enemyCooldown * 0.88) &&
      this.combat.lastHurtAt < this.lastTargetSwingAt - 30;
    let deflectPunishActive = now < this.deflectPunishUntil;

    const shieldDisabled = now < this.targetShieldDisabledUntil;
    const targetRetreating = this.isTargetRetreating(ctx.botPos, ctx.targetEntity, ctx.targetVel);
    const targetApproaching = this.isTargetApproaching(ctx.botPos, ctx.targetEntity, ctx.targetVel);
    const targetFacingAway = this.isTargetFacingAway(ctx.botPos, ctx.targetEntity);
    const botHp = this.bot.health ?? 20;
    const targetEatingOrUsing = Boolean(
      ctx.targetUsingNonShield || this.isTargetUsingNonShieldItem(ctx.targetEntity)
    );
    const { effectiveTargetHp, recentDamageBurst } = this.syncTargetHealthModel(ctx, targetEatingOrUsing);
    const targetHp = effectiveTargetHp;
    const hpLead = botHp - targetHp;
    const targetCornered = this.isTargetNearWall(ctx.botPos, ctx.targetEntity);

    const targetHorizSpeed = typeof ctx.targetHorizSpeed === 'number'
      ? ctx.targetHorizSpeed
      : (ctx.targetEntity?.velocity ? Math.hypot(ctx.targetEntity.velocity.x, ctx.targetEntity.velocity.z) : 0);
    const targetStationary = Boolean(
      ctx.targetEntity &&
      ctx.targetOnGround &&
      targetHorizSpeed < 0.055 &&
      !ctx.targetShielding
    );
    if (targetStationary) {
      this.targetStillTicks += 1;
    } else {
      this.targetStillTicks = 0;
    }
    const targetNotMoving = Boolean(
      targetStationary &&
      (this.targetStillTicks >= 3 || (targetHorizSpeed < 0.025 && reach <= 3.45 && this.targetStillTicks >= 2))
    );
    const critOutTarget = Boolean(targetEatingOrUsing || targetNotMoving || ctx.targetInCobweb);

    // 1. Retreat Crit-Out: distinguish genuine S-holding/turning away from our own mid-air combo KB drift!
    const kbWindowActive = now - this.combat.lastHitLandedOnTarget < 650;
    const targetActivelyRunning =
      targetRetreating &&
      (targetFacingAway || (!kbWindowActive && reach > 3.10));
    const genuineRetreatOutsideCombo =
      targetFacingAway ||
      (ctx.targetOnGround && now - this.combat.lastHitLandedOnTarget > 320) ||
      (this.combat.consecutiveHitsLanded === 0 && !kbWindowActive && reach >= 2.45);
    const targetRetreatingInReach =
      targetRetreating &&
      !ctx.targetShielding &&
      reach <= 3.12 &&
      genuineRetreatOutsideCombo;

    // 2. Hit-Out-of-Range Rebound: knocked >2.90 away -> grounded straight-line entry + S-tap combo until 2 hits land
    const hitOutOfRangeRebound = Boolean(
      ctx.hitOutOfRangeRebound &&
      this.combat.consecutiveHitsLanded < 2 &&
      !targetRetreatingInReach &&
      !critOutTarget
    );

    const targetLowHp = Boolean(
      (this.serverReportsHealth &&
        (targetHp <= 8.5 || (targetHp <= 11 && (targetRetreating || targetEatingOrUsing)))) ||
      (!this.serverReportsHealth && recentDamageBurst >= 17.5)
    );

    const targetVulnerable =
      targetEatingOrUsing ||
      targetNotMoving ||
      ctx.targetInCobweb ||
      targetLowHp;

    const crowd = this.bot.targetSystem?.getCrowdMetrics?.() || {
      attackerCount: 1,
      closeAttackerCount: 1,
      isOutnumbered: false,
      isSurrounded: false,
      escapeVector: null,
      secondaryThreats: [],
    };

    const targetBackingInCombo =
      targetRetreating &&
      !targetFacingAway &&
      this.combat.consecutiveHitsLanded >= 2 &&
      (!kbWindowActive || ctx.targetOnGround) &&
      reach <= 3.02;

    const targetHasMomentum = targetApproaching && targetHorizSpeed >= 0.13;
    // True straight-line momentum ONLY exists when NOT strafing laterally (left/right cut forward speed & break lunges/3-blocks!)
    const hasFullMomentum =
      !ctx.isStrafing &&
      ctx.straightLineMs >= 80 &&
      ctx.sprintRampMs >= 80 &&
      !ctx.recentlyHit &&
      this.combat.isSprinting;
    const lostMomentum =
      ctx.recentlyHit ||
      this.combat.consecutiveHitsTaken >= 1 ||
      (!this.combat.isSprinting && reach <= 2.95 && !ctx.botOnGround);
    const targetMomentumBroken =
      (!targetApproaching && targetHorizSpeed < 0.08) ||
      kbWindowActive ||
      targetFacingAway;

    const enemyCooldownProgress = ctx.enemyCooldownProgress ?? 1.0;
    const tradeCritsLanded = ctx.tradeCritsLanded ?? (this.combat.tradeCritsLanded || 0);
    const opponentJumpingEarly =
      !ctx.targetOnGround &&
      reach >= 2.98 &&
      reach <= 4.10 &&
      this.combat.consecutiveHitsLanded === 0;

    // === 4-STATE HT1 SWORD STATE MACHINE (with Crisp Flyout-Crit & Out-of-Reach Lunge Uppercut Reset) ===
    this.spacingResetUntil = 0;
    const prevSwordState = this.swordState;

    const losingFlyout =
      (this.combat.consecutiveHitsTaken >= 3 && ctx.cooldownProgress < 0.70 && !ctx.inJumpResetArc) ||
      (this.combat.consecutiveHitsTaken >= 2 &&
        !ctx.inJumpResetArc &&
        ctx.cooldownProgress < 0.68 &&
        now - this.combat.lastJumpResetAt < 450) ||
      (this.combat.consecutiveHitsTaken >= 1 &&
        now - this.combat.lastHitLandedOnTarget < 140 &&
        hpLead <= -2 &&
        botHp <= 12 &&
        !enemyOnCooldown &&
        reach <= 2.40);

    // Perfect Flyout Opening: enemy hits us off-cooldown & can't follow up cleanly -> strafe-flyout crit or fly past reach -> lunge uppercut!
    const perfectFlyoutOpening = Boolean(
      !ctx.backWallBlocked &&
      !hitOutOfRangeRebound &&
      !targetEatingOrUsing &&
      !ctx.inJumpResetArc &&
      this.combat.consecutiveHitsLanded === 0 &&
      this.combat.consecutiveHitsTaken >= 1 &&
      now - this.combat.lastHurtAt < 230 &&
      reach >= 1.65 &&
      reach <= 2.88 &&
      ctx.cooldownProgress >= 0.24 &&
      ctx.cooldownProgress <= 0.78 &&
      (enemyOnCooldown || enemyCooldownProgress < 0.78 || !ctx.targetAimingAtMe)
    );

    const critSuppressed = now < this.critSuppressionUntil;

    // Positive Airborne Flyout: only when genuinely ahead/unhurt in the air & ready to land the flyout crit without aborting active combos or D-crits!
    const isPositiveNow = Boolean(
      (this.combat.consecutiveHitsTaken === 0 && !ctx.recentlyHit) &&
      ((this.combat.recentTradeBalance || 0) >= 1 ||
        hpLead >= 2 ||
        this.combat.consecutiveHitsLanded >= 2)
    );
    const confirmedLowHpFinish = Boolean(this.serverReportsHealth && targetHp <= 6.0);
    const positiveAirFlyout = Boolean(
      !ctx.backWallBlocked &&
      !critSuppressed &&
      !hitOutOfRangeRebound &&
      !targetEatingOrUsing &&
      !ctx.targetInCobweb &&
      !ctx.botOnGround &&
      !ctx.inJumpResetArc &&
      (this.combat.dCritChainCount === 0 || this.combat.dCritChainCount >= 2) &&
      this.combat.consecutiveHitsLanded >= 1 &&
      (enemyReadyToSwing && ctx.targetAimingAtMe && reach <= 2.45) &&
      isPositiveNow &&
      reach >= 1.45 &&
      reach <= 2.94 &&
      ctx.cooldownProgress >= 0.52 &&
      ctx.botVelY <= 0.14 &&
      (ctx.targetAimingAtMe || enemyCooldownProgress >= 0.55 || reach <= 2.45)
    );

    // Arm crisp Flyout on losing trades, Perfect Flyout openings, Healing Band disengage windows, OR positive airborne flyouts
    const healingDisengageFlyout = Boolean(ctx.healMetrics?.forceFlyoutDisengage && !ctx.botInCobweb && !ctx.backWallBlocked && reach <= 3.05);
    const flyoutRearmCooldownMs = healingDisengageFlyout ? 650 : (positiveAirFlyout ? 750 : 1150);
    const canArmFlyout =
      now - this.flyoutStartedAt >= flyoutRearmCooldownMs &&
      !targetRetreating &&
      !targetFacingAway &&
      !confirmedLowHpFinish &&
      !ctx.targetInCobweb &&
      (!crowd.isSurrounded || losingFlyout || perfectFlyoutOpening || healingDisengageFlyout) &&
      reach <= 3.05 &&
      (losingFlyout || perfectFlyoutOpening || positiveAirFlyout || healingDisengageFlyout);

    if (canArmFlyout) {
      this.flyoutStartedAt = now;
      this.flyoutUntil = now + (positiveAirFlyout ? 330 : 290);
      this.lastFlyoutHadCrit = false;
    }

    // Don't cut a falling flyout crit 1 tick before Tick 8 lands inside reach!
    if (
      now < this.flyoutUntil &&
      !this.lastFlyoutHadCrit &&
      !ctx.botOnGround &&
      ctx.isFallingForCrit &&
      reach <= 2.98 &&
      ctx.cooldownProgress >= 0.65 &&
      now - this.flyoutStartedAt < 410
    ) {
      this.flyoutUntil = Math.max(this.flyoutUntil, now + 80);
    }

    if (
      now < this.flyoutUntil &&
      (reach >= 3.12 ||
        (targetRetreating && reach >= 2.75) ||
        targetFacingAway ||
        confirmedLowHpFinish ||
        (!this.lastFlyoutHadCrit && ctx.cooldownProgress >= 0.92 && reach > 3.00))
    ) {
      this.flyoutUntil = 0;
    }

    const inFlyout = now < this.flyoutUntil;
    if (prevSwordState === 'FLYOUT_EXIT' && !inFlyout && !targetFacingAway && !confirmedLowHpFinish) {
      this.lastFlyoutEndedAt = now;
    }

    let swordState = 'ENGAGE_NEUTRAL';
    if (inFlyout) {
      swordState = 'FLYOUT_EXIT';
    } else if (
      this.combat.consecutiveHitsTaken === 0 &&
      reach <= 3.65 &&
      (this.combat.consecutiveHitsLanded >= 1 ||
        hitOutOfRangeRebound ||
        (deflectPunishActive && reach <= 3.30))
    ) {
      swordState = 'COMBO_HOLD';
    } else if (
      ctx.inJumpResetArc ||
      ctx.deflectArmed ||
      (now - this.combat.lastHurtAt < 550 && reach <= 3.02 && !hitOutOfRangeRebound) ||
      (reach <= 3.00 &&
        targetApproaching &&
        ctx.targetAimingAtMe &&
        enemyCooldownProgress >= 0.85 &&
        !deflectPunishActive &&
        !targetRetreatingInReach &&
        !targetVulnerable)
    ) {
      swordState = 'TRADE_EXCHANGE';
    } else {
      swordState = 'ENGAGE_NEUTRAL';
    }
    this.swordState = swordState;

    const dCritChainCount = this.combat.dCritChainCount || 0;
    const { desiredComboHits, desiredCritChain } = this.getDynamicCycleTargets(ctx, targetHp);
    const winningTrade =
      this.combat.consecutiveHitsLanded >= 1 ||
      (this.combat.recentTradeBalance || 0) >= 1 ||
      (hpLead >= 2 && this.combat.consecutiveHitsTaken === 0);

    const myCooldownMs = this.combat.getHeldWeaponCooldown?.() || 625;
    const myElapsedMs = this.combat.getElapsedSinceCooldownReset?.(now) ?? (ctx.cooldownProgress * myCooldownMs);
    const myTimeToReady846 = Math.max(0, 546 - myElapsedMs);
    const myTimeToReady100 = Math.max(0, 600 - myElapsedMs);
    const enemyTimeToReady = this.lastTargetSwingAt > 0
      ? Math.max(0, enemyCooldown - Math.max(0, enemySwingAge))
      : 0;
    const swingLeadMs = enemyTimeToReady - myTimeToReady846;

    const canInstantLethalTap = Boolean(
      this.serverReportsHealth &&
      targetHp <= 3.5 &&
      ctx.botOnGround &&
      reach <= 2.95 &&
      !ctx.targetShielding &&
      !critOutTarget &&
      !targetFacingAway &&
      !targetActivelyRunning
    );

    const groundedSuppressed = now < this.groundedSuppressionUntil;
    const mirrorActive = this.mirrorDetected || groundedSuppressed;
    const deflectPerf = this.getBucketPerf('deflect_strafe');
    const fastTradePerf = this.getBucketPerf('fast_trade');
    const delayPerf = this.getBucketPerf('delayed_combo');

    const lockedComboBias = this.lockedBucket === 'fast_trade' || this.lockedBucket === 'delayed_combo';
    const lockedCritBias = this.lockedBucket === 'crit_chain';

    // Are we currently holding a clean 3-block combo (2.42 - 3.02m)? Ride 3-in-3 blocks before cashing out into D-crits!
    const inThreeBlockComboNow = Boolean(
      this.combat.consecutiveHitsLanded >= 1 &&
      this.combat.consecutiveHitsLanded < desiredComboHits &&
      !ctx.recentlyHit &&
      !critOutTarget &&
      !targetFacingAway &&
      !targetCornered &&
      !lockedCritBias &&
      reach >= 2.42 &&
      reach <= 3.04
    );

    // Section 6.4 UP-on-HP Endgame Protocol (QZ Method): when clearly ahead on HP against a grounded, facing, ready opponent,
    // NEVER jump first in Neutral; wait for them to jump first then counter-crit on descent, or win grounded Sprint Hits!
    const upOnHpEndgameHold = Boolean(
      this.serverReportsHealth &&
      hpLead >= 4.0 &&
      botHp >= 12 &&
      targetHp <= 10.5 &&
      !critOutTarget &&
      !targetFacingAway &&
      !targetActivelyRunning &&
      this.combat.consecutiveHitsLanded === 0 &&
      ctx.targetOnGround &&
      ctx.targetAimingAtMe &&
      !enemyOnCooldown
    );
    const qzCounterJumpReady = Boolean(
      this.serverReportsHealth &&
      hpLead >= 4.0 &&
      ctx.targetAirborne &&
      reach <= 3.15 &&
      !critSuppressed
    );

    // Genuine crit openings: eating/not-moving/cobweb/turned, whiffed, deflect-punish, combo hit into crit,
    // or D-crit initiations ONLY when safe per Pythagorean Neutral rule (enemy on cooldown / off-angle / cornered / QZ counter / airborne)!
    const breakStalemateCrit = Boolean(
      !critSuppressed &&
      !lockedComboBias &&
      !inThreeBlockComboNow &&
      !upOnHpEndgameHold &&
      (this.combat.sprintHitsSinceCrit >= 1 || (mirrorActive && this.tempoMixupPhase === 2)) &&
      reach >= 1.75 &&
      reach <= 3.05 &&
      (enemyOnCooldown || enemyCooldownProgress < 0.80 || !ctx.targetAimingAtMe || ctx.targetAirborne)
    );
    // Neutral Crit Opener: obey sword gamesense.txt Section 6.1 (avoid blind jump-crit at <=3.5m when grounded enemy is facing & ready to Sprint-Hit us!)
    const neutralCritSafeAngle = Boolean(
      !ctx.targetAimingAtMe ||
      enemyOnCooldown ||
      enemyCooldownProgress < 0.72 ||
      targetCornered ||
      shieldDisabled ||
      qzCounterJumpReady ||
      (reach >= 3.55 && reach <= 4.65 && hasFullMomentum && this.opponentStyle !== 'baiter')
    );
    const highPingCritInit = Boolean(
      !critSuppressed &&
      (!lockedComboBias || lockedCritBias || targetCornered) &&
      !inThreeBlockComboNow &&
      !upOnHpEndgameHold &&
      this.opponentStyle !== 'baiter' &&
      this.combat.consecutiveHitsLanded === 0 &&
      (this.combat.consecutiveHitsTaken === 0 || lockedCritBias) &&
      !hitOutOfRangeRebound &&
      reach >= 1.65 &&
      reach <= (hasFullMomentum && neutralCritSafeAngle ? 4.25 : 3.65) &&
      neutralCritSafeAngle
    );
    const critChainActive = Boolean(
      !critSuppressed &&
      !inThreeBlockComboNow &&
      (this.combat.doubleCritReady ||
        (this.combat.dCritChainCount >= 1 && now - (this.combat.lastCritAt || 0) < 1200)) &&
      dCritChainCount < desiredCritChain &&
      (enemyOnCooldown || !ctx.targetAimingAtMe || this.combat.consecutiveHitsLanded >= 1 || lockedCritBias || critOutTarget)
    );
    const hitAgeMs = now - this.combat.lastHitLandedOnTarget;
    const simultaneousTradeRisk = this.combat.consecutiveHitsLanded === 1 && hitAgeMs < 155 && enemyCooldownProgress >= 0.84;
    const comboToCritReady = Boolean(
      (!critSuppressed || this.combat.consecutiveHitsLanded >= 2) &&
      !inThreeBlockComboNow &&
      !simultaneousTradeRisk &&
      (kbWindowActive || hitAgeMs < 850) &&
      (this.combat.consecutiveHitsLanded >= (lockedCritBias ? 1 : desiredComboHits) ||
        targetCornered ||
        (reach < 2.25 && enemyOnCooldown && this.combat.consecutiveHitsLanded >= 1)) &&
      (this.combat.consecutiveHitsLanded >= 2 ||
        enemyOnCooldown ||
        !ctx.targetAimingAtMe ||
        targetBackingInCombo ||
        ctx.targetAirborne ||
        ctx.targetRising ||
        targetCornered ||
        lockedCritBias)
    );
    const safeToJumpCrit =
      targetEatingOrUsing ||
      targetNotMoving ||
      ctx.targetInCobweb ||
      targetFacingAway ||
      (opponentWhiffedRecently && enemyOnCooldown) ||
      (deflectPunishActive && enemyOnCooldown) ||
      qzCounterJumpReady ||
      breakStalemateCrit ||
      highPingCritInit ||
      critChainActive ||
      (targetVulnerable && !upOnHpEndgameHold && (enemyOnCooldown || !ctx.targetAimingAtMe)) ||
      comboToCritReady;

    let mode = 'combo';
    let allowHitSelect = false;
    let aggressiveRush = true;
    let useAgroCritSpam = false;
    let useCritChase = false;
    let useCritSpam = false;
    let useSprintCrit = false;
    let useSprintSweep = false;
    let useSidesweep = false;
    let useBacksweep = false;
    let useFollowupSweep = false;
    let useFallingSprintHit = false;
    let useNoKBCrit = false;
    let usePCrit = false;
    let useLungeDCrit = false;
    let useDCritBackStab = false;
    let useUppercut = false;
    let useLunge = false;
    let useDoubleJump = false;
    let useThreeBlocker = false;
    let useHopCrit = false;
    let useStraightLine = true;
    let useCrouchDodge = false;
    let usePickHit = false;
    let useFastSprintInterrupt = false;
    let useSTapDeflect = false;
    let useSHoldDeflect = false;
    let useTurnback = false;
    let useStrafe = false;
    let useInsaneSpacing = true;
    let useMaxComboSpacing = true;
    let delaySprintHit = false;
    let delaySprintMs = 85;
    let usePrussoHitSelect = false;
    let preferSTapReset = reach <= 2.45 && !targetRetreating && !targetFacingAway;
    let useFallingCritEntry = false;
    let allowEarlyEscaperPickHit = false;
    let useWhiffBait = false;
    let useFlyoutCrit = false;
    let useStrafeFlyoutCrit = false;
    let useFlyoutLungeUppercut = false;
    let useStrafeDCrit = false;
    let actionTag = 'combo_sprint';

    const quickComboHits = Math.max(0, this.combat.consecutiveHitsLanded - (this.quickComboStartHits || 0));
    const inQuickCombo = Boolean(
      now < this.quickComboUntil &&
      quickComboHits < 2 &&
      !ctx.recentlyHit &&
      reach <= 3.20 &&
      !targetEatingOrUsing &&
      (!ctx.targetShielding || shieldDisabled)
    );
    if (now < this.quickComboUntil && (quickComboHits >= 2 || ctx.recentlyHit)) {
      this.quickComboUntil = 0;
    }

    const sprintResetStyle =
      ctx.distance <= 2.45 && this.opponentStyle !== 'scritter'
        ? 'wTap'
        : w.comboToCrit >= 0.78
          ? 'wTap'
          : 'pausingWTap';

    if (this.combat.isBreakingShield || (ctx.targetShielding && kit.hasAxe && !shieldDisabled && (this.combat.targetShieldTicks || 0) >= 2)) {
      mode = 'shieldBreak';
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'shield_break';
    } else if (
      ctx.healMetrics?.inGapPunish &&
      reach <= 3.60 &&
      (targetEatingOrUsing || (!ctx.deflectArmed && now - this.combat.lastHurtAt > 350))
    ) {
      // Enemy gapping close -> relentlessly crit them out (never cancel crits while target is still eating!)
      if (ctx.healMetrics.gapPunishNeedsCrits || targetEatingOrUsing) {
        mode = 'doubleCrit';
        useAgroCritSpam = true;
        useCritSpam = true;
        useLungeDCrit = true;
        useFastSprintInterrupt = false;
        useStraightLine = true;
        useStrafe = false;
        actionTag = 'gap_punish_crit';
      } else {
        mode = 'combo';
        useFallingSprintHit = !ctx.botOnGround;
        useFastSprintInterrupt = true;
        useStraightLine = true;
        useStrafe = false;
        actionTag = 'gap_punish_sprint';
      }
    } else if (swordState === 'FLYOUT_EXIT') {
      mode = 'flyout';
      useFlyoutCrit = !this.lastFlyoutHadCrit && !critSuppressed && reach <= 3.00 && !targetEatingOrUsing;
      useStrafeFlyoutCrit = !this.lastFlyoutHadCrit && (useFlyoutCrit || reach <= 3.15);
      useCritSpam = useFlyoutCrit;
      useStraightLine = false;
      useStrafe = true;
      actionTag = useFlyoutCrit ? 'strafe_flyout_crit' : 'flyout_exit';
    } else if (
      // Immediate HT1 Grounded Deflection / S-Tap Deflect / Reverse Deflect when hit while cooldown >= 82%
      ctx.deflectArmed &&
      (ctx.botOnGround || ctx.botVelY > 0.12) &&
      reach <= 3.00 &&
      !ctx.inJumpResetArc
    ) {
      mode = 'deflect';
      useSTapDeflect = this.combat.hasTechnique('sTapDeflect') && (reach <= 1.25 || (reach <= 2.08 && ctx.cooldownProgress < 0.846));
      useStraightLine = !useSTapDeflect;
      useStrafe = false;
      actionTag = this.combat.reverseDeflectWindow ? 'reverse_deflect' : 'deflect_stun';
    } else if (
      // Out-of-Reach Flyout Follow-up -> Sprint-Jump Lunge Uppercut Crit into Quick Combo!
      this.lastFlyoutEndedAt > 0 &&
      now - this.lastFlyoutEndedAt <= 950 &&
      !critSuppressed &&
      !targetLowHp &&
      !critOutTarget &&
      !targetFacingAway &&
      reach >= 2.85 &&
      reach <= 4.30 &&
      ctx.cooldownProgress >= 0.25 &&
      ctx.cooldownProgress <= 0.76
    ) {
      mode = 'crit';
      useUppercut = true;
      useLungeDCrit = true;
      useFlyoutLungeUppercut = true;
      useCritSpam = true;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'flyout_lunge_uppercut';
    } else if (inQuickCombo && !targetFacingAway && !targetActivelyRunning && !critOutTarget) {
      // Quick 1-2 hit 84.6% Sprint/S-Tap Combo immediately after landing Lunge Uppercut Crit -> cycles back to D-Crit spam!
      mode = 'combo';
      useStraightLine = true;
      useStrafe = reach < 1.85 && ctx.cooldownProgress < 0.62;
      useInsaneSpacing = true;
      useMaxComboSpacing = true;
      preferSTapReset = reach <= 2.45 && !targetRetreating && !targetFacingAway;
      usePickHit = reach >= 2.55 && reach <= 3.00;
      actionTag = 'quick_combo';
    } else if (
      targetFacingAway ||
      targetActivelyRunning
    ) {
      // Strict Rule: When opponents actually run away or turn their back, ALWAYS and ONLY crit them out (NO sprint hits!) for MAX DPS & armor durability
      mode = ctx.distance <= 3.50 ? 'doubleCrit' : 'crit';
      useAgroCritSpam = true;
      useCritChase = true;
      useCritSpam = true;
      useLungeDCrit = true;
      useDCritBackStab = targetFacingAway;
      useFallingSprintHit = false;
      useFastSprintInterrupt = false;
      allowEarlyEscaperPickHit = false;
      useStraightLine = true;
      useStrafe = false;
      actionTag = targetFacingAway ? 'dcrit_backstab' : 'crit_runner_chase';
    } else if (
      // Relentless Crit-Out: eating/using, NOT moving, cobwebbed, cornered, low-HP push, or turned away
      (
        critOutTarget ||
        targetFacingAway ||
        (targetCornered && ctx.distance <= 3.20 && reach >= 1.45 && (!ctx.targetAimingAtMe || enemyOnCooldown || winningTrade)) ||
        (targetLowHp &&
          !upOnHpEndgameHold &&
          !canInstantLethalTap &&
          (reach >= 1.55 || !ctx.botOnGround) &&
          ctx.distance <= 4.1 &&
          (this.combat.consecutiveHitsLanded === 0 || reach <= 2.45 || targetRetreating) &&
          (!ctx.targetAimingAtMe || enemyOnCooldown))
      ) &&
      (!ctx.botOnGround ||
        ((reach >= 1.40 || critOutTarget || targetFacingAway) &&
          (ctx.cooldownProgress < 0.88 ||
            critOutTarget ||
            targetFacingAway ||
            (enemyOnCooldown && reach <= 2.45)))) &&
      (!ctx.recentlyHit || targetEatingOrUsing || targetNotMoving)
    ) {
      const chasing = targetActivelyRunning || (targetRetreating && ctx.distance > 2.85);
      mode = ctx.distance <= 3.60 ? 'doubleCrit' : 'crit';
      useAgroCritSpam = true;
      useCritChase = chasing && targetFacingAway;
      useCritSpam = true;
      useLungeDCrit = ctx.distance <= 3.85;
      useDCritBackStab = targetFacingAway || (!chasing && !critOutTarget && ctx.distance >= 1.75 && ctx.distance <= 2.25 && !ctx.targetAimingAtMe);
      // NEVER let sprint hits interrupt critting out eating or stationary targets!
      useFastSprintInterrupt = Boolean(!critOutTarget && this.serverReportsHealth && targetHp <= 3.5);
      useStrafeDCrit = Boolean(!chasing && !useDCritBackStab && !critOutTarget && reach <= 2.65 && ctx.targetAimingAtMe && !ctx.botOnGround);
      useStrafe = useStrafeDCrit;
      useStraightLine = !useStrafe;
      actionTag = targetFacingAway
        ? 'dcrit_backstab'
        : useStrafeDCrit
          ? 'strafe_dcrit'
          : 'agro_crit_spam';
    } else if (canInstantLethalTap) {
      mode = 'combo';
      useFastSprintInterrupt = true;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'combo_sprint';
    } else if (
      // Three-Blocker (3-in-3 block edge spacing):
      // - Neutral: hold 2.95-3.30 reach edge so enemy whiffs outside 3.00!
      // - Mid-combo: surf 2.48-3.06 boundary after KB settles (>=140ms) to farm 3-block combos & dura!
      this.combat.hasTechnique('threeBlocker') &&
      ctx.botOnGround &&
      !ctx.inJumpResetArc &&
      !confirmedLowHpFinish &&
      !critOutTarget &&
      !targetRetreating &&
      !targetActivelyRunning &&
      !targetFacingAway &&
      !deflectPunishActive &&
      !lockedCritBias &&
      ctx.cooldownProgress < 0.70 &&
      ((this.combat.consecutiveHitsLanded === 0 &&
        reach >= 2.95 &&
        reach <= 3.30 &&
        ((opponentJumpingEarly && ctx.cooldownProgress < 0.68) ||
          (ctx.targetApproaching && ctx.targetAimingAtMe && enemyReadyToSwing))) ||
        (this.combat.consecutiveHitsLanded >= 1 &&
          this.combat.consecutiveHitsLanded < desiredComboHits &&
          !ctx.recentlyHit &&
          now - this.combat.lastHitLandedOnTarget >= 140 &&
          reach >= 2.75 &&
          reach <= 3.12 &&
          ctx.cooldownProgress < 0.68)) &&
      (now < this.combat.threeBlockerUntil || now - this.lastThreeBlockerArmAt > 360)
    ) {
      mode = 'deflect';
      if (now >= this.combat.threeBlockerUntil) {
        useThreeBlocker = true;
        this.lastThreeBlockerArmAt = now;
      }
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'three_blocker';
    } else if (
      // Master D-Crit Chaining: D-Crit / Double-Crit / Backstab / Lunge D-Crit (plus Section 6.1 3.55-4.25m Lunge Crit Opener)
      this.combat.hasTechnique('doubleCrit') &&
      (!critSuppressed || comboToCritReady || critChainActive) &&
      (reach >= 1.35 || critChainActive || !ctx.botOnGround) &&
      (reach <= 3.12 ||
        !ctx.botOnGround ||
        (hasFullMomentum &&
          !upOnHpEndgameHold &&
          !inThreeBlockComboNow &&
          this.combat.consecutiveHitsLanded === 0 &&
          !critSuppressed &&
          this.opponentStyle !== 'baiter' &&
          ctx.cooldownProgress >= 0.28 &&
          ctx.cooldownProgress <= 0.60 &&
          reach >= 3.55 &&
          reach <= 4.25)) &&
      dCritChainCount < desiredCritChain &&
      (this.combat.critsSinceSprintHit < desiredCritChain || !ctx.botOnGround || targetFacingAway) &&
      (!ctx.botOnGround ||
        ((ctx.cooldownProgress >= 0.22 ||
          critChainActive ||
          critOutTarget ||
          targetFacingAway ||
          deflectPunishActive) &&
          (ctx.cooldownProgress < ((enemyOnCooldown || !ctx.targetAimingAtMe || critChainActive) ? 0.78 : 0.66) ||
            critOutTarget ||
            targetFacingAway ||
            deflectPunishActive ||
            opponentWhiffedRecently ||
            (enemyOnCooldown && reach <= 2.45 && ctx.cooldownProgress < 0.82)))) &&
      safeToJumpCrit &&
      (!ctx.recentlyHit || enemyOnCooldown || critChainActive)
    ) {
      mode = 'doubleCrit';
      useDCritBackStab = targetFacingAway || (!ctx.targetAimingAtMe && reach >= 1.70 && reach <= 2.25);
      useLungeDCrit = true;
      useSprintCrit = reach >= 2.00;
      useHopCrit = (this.opponentJumpResetDetected || targetRetreating) && reach >= 2.35 && reach <= 2.98;
      useCritSpam = true;
      useStrafeDCrit = Boolean(
        !useDCritBackStab &&
        !targetActivelyRunning &&
        !ctx.inJumpResetArc &&
        !critChainActive &&
        reach <= 2.75 &&
        (ctx.targetAimingAtMe || mirrorActive || isHighPing || this.combat.consecutiveHitsTaken >= 1)
      );
      useStrafe = Boolean(useStrafeDCrit && !ctx.botOnGround);
      useStraightLine = !useStrafe;
      actionTag = useDCritBackStab
        ? 'dcrit_backstab'
        : useStrafeDCrit
          ? 'strafe_dcrit'
          : critChainActive
            ? 'double_crit'
            : 'lunge_dcrit';
    } else if (reach > 3.05) {
      // Pure Straight-Line W + Sprint Approach; Lunge ONLY on long straight chases (> 4.6 blocks)
      mode = 'approach';
      useStraightLine = true;
      useStrafe = false;
      useLunge = hasFullMomentum && targetRetreating && ctx.distance > 4.60 && ctx.distance <= 6.5;
      actionTag = 'combo_sprint';
    } else if (
      // Prusso Hit-Select: air-to-air slam ONLY when near peak/descending with ready cooldown (never jump into chest at 0.3 blocks!)
      !ctx.botOnGround &&
      ctx.targetAirborne &&
      ctx.cooldownProgress >= 0.72 &&
      ctx.botVelY <= 0.12 &&
      ctx.botVelY > -0.22 &&
      !ctx.recentlyHit &&
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      ctx.distance >= 1.45 &&
      ctx.distance <= 3.05 &&
      !crowd.isOutnumbered
    ) {
      mode = 'crit';
      usePrussoHitSelect = true;
      useNoKBCrit = true;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'nokb_crit';
    } else if (
      // Deflect an incoming falling crit when grounded & neutral/losing (NEVER abort an active combo!)
      this.combat.consecutiveHitsLanded === 0 &&
      !ctx.holdingCombo &&
      ctx.botOnGround &&
      !ctx.inJumpResetArc &&
      ctx.targetFalling &&
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      reach <= 3.18 &&
      !deflectPunishActive
    ) {
      if (
        w.sHoldDeflect >= 0.50 &&
        ctx.cooldownProgress < 0.80 &&
        reach >= 1.85 &&
        reach <= 2.85 &&
        now - this.lastSHoldDeflectArmAt > 650
      ) {
        mode = 'deflect';
        useSHoldDeflect = true;
        this.lastSHoldDeflectArmAt = now;
        useStraightLine = true;
        useStrafe = false;
        this.deflectAttempts += 1;
        actionTag = 's_hold_deflect';
      } else if (ctx.cooldownProgress < 0.60) {
        mode = 'deflect';
        useBacksweep = true;
        useSTapDeflect = reach <= 2.05;
        usePickHit = targetHasMomentum && reach <= 2.85;
        useStraightLine = true;
        useStrafe = false;
        actionTag = 'backsweep';
      } else {
        // Cooldown is ready while they're jumping/falling onto us: sprint-hit them out of the air!
        mode = 'combo';
        useStraightLine = true;
        useStrafe = false;
        actionTag = 'combo_sprint';
      }
    } else if (
      ctx.inJumpResetArc &&
      reach <= 3.15
    ) {
      // Reactive Jump Reset Arc: punish crit at Tick 8 whenever enemy is on cooldown & our cooldown will be ready; else aggressive forward air counter-hit!
      if (ctx.cooldownProgress >= 0.42 && (enemyOnCooldown || !ctx.targetAimingAtMe)) {
        mode = 'crit';
        usePCrit = true;
        useNoKBCrit = true;
        useCritSpam = true;
        useStraightLine = true;
        useStrafe = false;
        actionTag = 'p_crit';
      } else {
        mode = 'combo';
        useStraightLine = true;
        useStrafe = false;
        actionTag = 'combo_sprint';
      }
    } else if (
      // Instant P-Crit off recent KB / deflect punish while enemy is on cooldown (don't block with 450ms recentlyHit!)
      this.combat.hasTechnique('pCrit') &&
      (this.combat.pCritAvailable || deflectPunishActive) &&
      reach <= 3.00 &&
      ctx.botOnGround &&
      enemyOnCooldown &&
      this.combat.critsSinceSprintHit < 1 &&
      ((now - this.combat.lastHurtAt >= 160 && now - this.combat.lastHurtAt < 720) || deflectPunishActive)
    ) {
      mode = 'doubleCrit';
      usePCrit = true;
      useCritSpam = true;
      useLungeDCrit = deflectPunishActive || reach >= 2.20;
      useStraightLine = true;
      useStrafe = false;
      actionTag = deflectPunishActive ? 'deflect_punish' : 'p_crit';
    } else if (
      // Uppercut: pop-crit when enemy jumps/rises while on cooldown or mid-combo (not when they're about to swing on us at >78% cd)
      ctx.targetRising &&
      (reach >= 1.75 || !ctx.botOnGround) &&
      reach <= 2.90 &&
      ctx.cooldownProgress >= 0.40 &&
      ctx.cooldownProgress < 0.80 &&
      !critSuppressed &&
      this.combat.hasTechnique('uppercut') &&
      (enemyOnCooldown || !ctx.targetAimingAtMe || (this.combat.consecutiveHitsLanded >= 1 && enemyCooldownProgress < 0.84)) &&
      !ctx.recentlyHit
    ) {
      mode = 'crit';
      useUppercut = true;
      useCritSpam = true;
      useNoKBCrit = true;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'uppercut';
    } else if (
      // Reverse Deflect / Losing Close Nose-to-Nose (< 1.78 reach off cooldown): brief tight sidesweep to break their lock
      (this.combat.reverseDeflectWindow || this.combat.consecutiveHitsTaken >= 2) &&
      !ctx.holdingCombo &&
      reach <= 2.85
    ) {
      if (reach <= 1.78 && ctx.cooldownProgress < 0.64) {
        mode = 'deflect';
        useSidesweep = true;
        useStrafe = false;
        useStraightLine = true;
        actionTag = 'sidesweep';
      } else {
        mode = 'combo';
        usePickHit = targetHasMomentum && enemyReadyToSwing && reach <= 2.85;
        useFollowupSweep = this.combat.hasTechnique('punishSweep') && reach <= 2.35;
        if (this.combat.hasTechnique('turnback') && reach <= 1.95 && ctx.cooldownProgress < 0.65 && now - this.lastTurnbackArmAt > 1100) {
          useTurnback = true;
          this.lastTurnbackArmAt = now;
        }
        useStrafe = false;
        useStraightLine = true;
        actionTag = usePickHit ? 'pick_hit' : 'combo_sprint';
      }
    } else if (
      now < this.combat.hitSelectUntil &&
      now - this.combat.lastHurtAt < 180 &&
      !ctx.targetFalling &&
      this.combat.hasTechnique('hitSelect') &&
      enemyReadyToSwing &&
      !enemyOnCooldown &&
      !isHighPing &&
      !crowd.isOutnumbered &&
      ctx.distance > 2.35
    ) {
      allowHitSelect = true;
      mode = 'hitSelect';
      usePickHit = true;
      useFollowupSweep = this.combat.hasTechnique('punishSweep') && reach <= 2.40;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'pick_hit';
    } else {
      // Primary Straight-Line Trade & 3-Block Combo Engine (W-Tap / S-Tap Spacing + Sprint Sweeps + Delayed Hits)
      mode = 'combo';
      useStraightLine = true;
      useStrafe = false;
      useInsaneSpacing = true;
      useMaxComboSpacing = true;
      preferSTapReset = reach <= 2.45 && !targetRetreating && !targetFacingAway;

      // Delayed Sprint Hit mid-combo (Section 4.4: hits 2-4 vs Jump Resets) or mirror-tempo break near edge
      const mirrorTempoDelay = Boolean(
        mirrorActive &&
        this.tempoMixupPhase === 1 &&
        reach >= 2.38 &&
        reach <= 2.78 &&
        (delayPerf.rate >= fastTradePerf.rate || groundedSuppressed)
      );
      delaySprintHit = Boolean(
        this.combat.hasTechnique('delayedSprintHit') &&
        !targetRetreating &&
        !targetFacingAway &&
        !targetLowHp &&
        !targetEatingOrUsing &&
        !targetNotMoving &&
        ctx.cooldownProgress >= 0.70 &&
        ((this.combat.consecutiveHitsLanded >= 2 &&
          (this.opponentJumpResetDetected || ctx.targetRising || !ctx.targetOnGround) &&
          reach >= 2.15 &&
          reach <= 2.75) ||
          (ctx.holdingCombo &&
            this.combat.consecutiveHitsLanded >= 2 &&
            reach >= 2.35 &&
            reach < 2.68 &&
            !enemyReadyToSwing) ||
          mirrorTempoDelay)
      );
      if (delaySprintHit && (mirrorTempoDelay || (this.combat.consecutiveHitsLanded >= 2 && (this.opponentJumpResetDetected || ctx.targetRising)))) {
        delaySprintMs = mirrorTempoDelay ? 95 : 105;
      }

      // Mirror / Grounded-Stalemate Whiff-Bait: step just past 3.00 as opponent's 84.6% swing fires, then punish their 625ms recovery!
      const canArmWhiffBait = Boolean(
        this.combat.consecutiveHitsLanded === 0 &&
        ctx.botOnGround &&
        !ctx.inJumpResetArc &&
        !targetRetreating &&
        !targetFacingAway &&
        !targetEatingOrUsing &&
        !targetLowHp &&
        reach >= 2.58 &&
        reach <= 3.10 &&
        enemyCooldownProgress >= 0.72 &&
        enemyCooldownProgress <= 0.96 &&
        ctx.cooldownProgress < 0.86 &&
        (mirrorActive || deflectPerf.rate > fastTradePerf.rate + 0.10) &&
        now - this.lastWhiffBaitArmAt > 900
      );
      if (canArmWhiffBait) {
        this.whiffBaitUntil = now + 130;
        this.lastWhiffBaitArmAt = now;
      }
      if (now < this.whiffBaitUntil && (reach >= 3.22 || opponentWhiffedRecently || enemyOnCooldown || ctx.cooldownProgress >= 0.94)) {
        this.whiffBaitUntil = 0;
      }
      useWhiffBait = Boolean(now < this.whiffBaitUntil && ctx.botOnGround && reach < 3.15 && !targetRetreating);

      // Sprint Sweep: intentionally hold W without resetting once when they hold S in combo so they can't fly out
      useSprintSweep = Boolean(
        this.combat.hasTechnique('sprintSweep') &&
        swordState === 'COMBO_HOLD' &&
        (ctx.sprintSweepsInRow || 0) < 1 &&
        targetBackingInCombo &&
        reach >= 2.25 &&
        reach <= 2.95 &&
        !targetLowHp &&
        !ctx.targetInCobweb
      );

      // Active off-cooldown angle strafe when close (<= 2.35), losing, exchanging, or opponent falling (never penalize Neutral >2.35m straight 5.6 m/s sprint!)
      const closeChestClipRisk = Boolean(
        reach < 1.85 &&
        ctx.cooldownProgress < 0.55 &&
        !targetFacingAway &&
        !targetEatingOrUsing
      );
      const wantsAngleCut = Boolean(
        !ctx.inJumpResetArc &&
        ctx.cooldownProgress < 0.60 &&
        reach <= 3.15 &&
        (closeChestClipRisk ||
          reach <= 2.35 ||
          this.combat.consecutiveHitsTaken >= 1 ||
          swordState === 'TRADE_EXCHANGE' ||
          mirrorActive ||
          this.lockedBucket === 'deflect_strafe' ||
          (ctx.targetFalling && ctx.targetAimingAtMe) ||
          combinedPing >= 140)
      );
      if (wantsAngleCut) {
        useStrafe = true;
        useSidesweep = closeChestClipRisk || (this.combat.consecutiveHitsTaken >= 1 && reach < 1.85);
      }

      allowEarlyEscaperPickHit =
        swordState === 'COMBO_HOLD' &&
        targetRetreating &&
        ctx.botOnGround &&
        reach >= 2.35 &&
        reach <= 2.98 &&
        !targetLowHp;
      usePickHit = targetHasMomentum && enemyReadyToSwing && !winningTrade && reach >= 2.35 && reach <= 2.95;
      useFollowupSweep = ctx.targetAirborne && reach >= 2.65 && reach <= 2.92 && winningTrade;
      useFallingSprintHit = !ctx.botOnGround && ctx.targetAirborne && reach <= 2.95 && winningTrade;
      actionTag = hitOutOfRangeRebound
        ? 'rebound_stap_combo'
        : useWhiffBait
          ? 'whiff_bait'
          : useSprintSweep
            ? 'sprint_sweep'
            : delaySprintHit
              ? 'delayed_sprint'
              : usePickHit
                ? 'pick_hit'
                : useSidesweep
                  ? 'sidesweep'
                  : 'combo_sprint';
    }

    // 1vN outnumbered escape strafe if pinched
    if (crowd.isOutnumbered && crowd.isSurrounded && crowd.secondaryThreats.some((t) => t.distance <= 3.5)) {
      useStrafe = true;
    }

    // Protect final sprint ramp: cut strafe once cooldown >= 0.64 (~225ms sprint ramp before 84.6% swing) or outside melee range
    const keepAirCritStrafe = Boolean(
      ((useStrafeDCrit || useStrafeFlyoutCrit) && !ctx.botOnGround) ||
      mode === 'flyout'
    );
    if (
      !crowd.isOutnumbered &&
      useStrafe &&
      !keepAirCritStrafe &&
      (reach > 3.25 || ctx.cooldownProgress >= 0.64 || mode === 'approach' || mode === 'flyout' || ctx.inJumpResetArc)
    ) {
      useStrafe = false;
      useSidesweep = false;
      useStraightLine = mode !== 'flyout';
    }

    if ((useStrafe && !useFlyoutLungeUppercut) || ctx.isStrafing || !hasFullMomentum || mode === 'flyout') {
      useLunge = false;
      useDoubleJump = false;
    }

    if (
      this.combat.hasTechnique('crouchDodge') &&
      ctx.distance <= 2.95 &&
      ctx.targetAimingAtMe &&
      ((botHp <= 8 && ctx.targetFalling) ||
        (botHp <= 5 && enemyCooldownProgress >= 0.78))
    ) {
      useCrouchDodge = true;
    }

    // Golden Rule of Knockback (Section 1.3 & 2.2):
    // Never sprint-hit a falling opponent mid-combo OR on a 3-block first hit (gives Reduced/Falling KB -> opponent hits back!).
    // Wait until their feet touch the ground (or they start rising) for Rising KB!
    const targetHeightAboveBot = ctx.targetPos && ctx.botPos ? ctx.targetPos.y - ctx.botPos.y : 0;
    const goldenRuleHoldSprintHit = Boolean(
      this.combat.hasTechnique('goldenRuleKB') &&
      mode === 'combo' &&
      !hitOutOfRangeRebound &&
      ctx.botOnGround &&
      ctx.targetFalling &&
      ctx.targetVelY < -0.10 &&
      targetHeightAboveBot > 0.04 &&
      targetHeightAboveBot <= 0.85 &&
      (this.combat.consecutiveHitsLanded >= 1
        ? (reach >= 1.65 && reach < 2.72)
        : (reach >= 2.62 && reach <= 3.04 && (!enemyReadyToSwing || reach >= 2.74))) &&
      !targetLowHp &&
      !targetEatingOrUsing &&
      !targetNotMoving &&
      !targetFacingAway &&
      !ctx.targetRetreating
    );

    // Phase 1 (84.6% Advantage Hit, Tick 11 = 546ms) vs Phase 2 (96%+ Delayed Combo / Runner Crit Finish):
    // Restore 10:08PM speed advantage in neutral, trades, and crits; enforce 0.96+ against fleeing runners!
    const holdingCleanCombo = Boolean(
      this.combat.consecutiveHitsLanded >= 1 &&
      !ctx.recentlyHit &&
      swordState === 'COMBO_HOLD'
    );
    const outerEdgeComboSave = Boolean(
      holdingCleanCombo &&
      reach >= 2.68 &&
      reach <= 3.02
    );
    const fast846CritOpening = Boolean(
      (mode === 'crit' || mode === 'doubleCrit' || useFlyoutCrit || useStrafeFlyoutCrit) &&
      (enemyOnCooldown ||
        useFlyoutCrit ||
        useStrafeFlyoutCrit ||
        useFlyoutLungeUppercut ||
        targetLowHp ||
        targetEatingOrUsing ||
        targetNotMoving ||
        ctx.inJumpResetArc ||
        deflectPunishActive ||
        opponentWhiffedRecently ||
        lockedCritBias ||
        critChainActive ||
        enemyTimeToReady < 380)
    );
    const useFastAdvantageHit = Boolean(
      !(targetActivelyRunning || targetFacingAway || useCritChase) &&
      (swordState === 'ENGAGE_NEUTRAL' ||
        swordState === 'TRADE_EXCHANGE' ||
        inQuickCombo ||
        this.combat.consecutiveHitsLanded === 0 ||
        this.combat.consecutiveHitsTaken >= 1 ||
        ctx.deflectArmed ||
        ctx.inJumpResetArc ||
        (!holdingCleanCombo && deflectPunishActive) ||
        fast846CritOpening ||
        hitOutOfRangeRebound ||
        canInstantLethalTap ||
        useFastSprintInterrupt ||
        allowEarlyEscaperPickHit ||
        usePickHit ||
        useFallingSprintHit ||
        targetEatingOrUsing ||
        targetNotMoving ||
        targetLowHp ||
        targetRetreating ||
        outerEdgeComboSave ||
        this.lockedBucket === 'fast_trade')
    );

    const delayComboHit = Boolean(
      holdingCleanCombo &&
      !inQuickCombo &&
      (!useFastAdvantageHit || this.lockedBucket === 'delayed_combo') &&
      mode === 'combo' &&
      reach < 2.68 &&
      (!isHighPing || reach >= 2.35) &&
      !(ctx.targetApproaching && reach < 2.40) &&
      !targetLowHp &&
      !targetEatingOrUsing &&
      !targetNotMoving &&
      !targetRetreating &&
      !targetFacingAway
    );

    const preferFastAttack = Boolean(
      !useAgroCritSpam &&
      ctx.botOnGround &&
      !useFallingSprintHit &&
      mode !== 'crit' &&
      mode !== 'doubleCrit' &&
      useFastAdvantageHit &&
      !delayComboHit
    );

    // Only wait for 95% charge on isolated ambush backstabs — NEVER slow down crit spam / chases / trade punishes!
    const preferFullChargeBurst =
      !useAgroCritSpam &&
      !useCritSpam &&
      !ctx.targetAirborne &&
      useDCritBackStab &&
      enemyOnCooldown &&
      reach <= 2.45;

    let targetChargeRatio = 0.846;
    if (targetActivelyRunning || targetFacingAway || useCritChase) {
      // Strict Rule: fleeing/turned targets -> 0.96+ falling crits for 100% MAX damage & armor durability
      targetChargeRatio = 0.96;
    } else if (delayComboHit || preferFullChargeBurst) {
      targetChargeRatio = 0.96;
    } else if (useFastAdvantageHit) {
      targetChargeRatio = 0.846;
    } else {
      targetChargeRatio = 0.91;
    }

    const useOffBeatCrit = false;
    const offBeatDelayMs = 0;
    const holdForRisingKB = goldenRuleHoldSprintHit;
    const stayGroundedForTrade = mode !== 'crit' && mode !== 'doubleCrit' && !useFlyoutCrit && !useStrafeFlyoutCrit;

    const isGoodCritAgro = Boolean(
      useAgroCritSpam ||
      useCritChase ||
      targetRetreatingInReach ||
      targetVulnerable ||
      targetFacingAway ||
      deflectPunishActive ||
      useLungeDCrit ||
      useDCritBackStab ||
      useFlyoutCrit ||
      useStrafeFlyoutCrit ||
      useFlyoutLungeUppercut ||
      useStrafeDCrit ||
      usePCrit ||
      useUppercut ||
      ctx.isFallingForCrit ||
      mode === 'crit' ||
      mode === 'doubleCrit'
    );
    const waitForGroundedOrRising = goldenRuleHoldSprintHit;

    this.lastActionTag = actionTag;

    const sweetSpotMin = useInsaneSpacing || mode === 'combo'
      ? (combinedPing >= 140 ? 2.66 : 2.62)
      : 2.15;
    const sweetSpotMax = useInsaneSpacing || mode === 'combo' ? 2.96 : 2.82;
    const targetGenuinelyRetreating = Boolean(
      targetRetreating &&
      (targetFacingAway || (ctx.targetOnGround && now - this.combat.lastHitLandedOnTarget > 340))
    );

    return {
      kit,
      swordState,
      adaptationStage: this.adaptationStage,
      adaptedCounter: this.adaptedCounter,
      lockedBucket: this.lockedBucket,
      mirrorDetected: this.mirrorDetected,
      critSuppressed,
      groundedSuppressed,
      actionTag,
      sprintResetStyle,
      weights: { ...w },
      mode,
      allowHitSelect,
      aggressiveRush,
      useAgroCritSpam,
      useCritChase,
      useFallingCritEntry,
      allowEarlyEscaperPickHit,
      isGoodCritAgro,
      waitForGroundedOrRising,
      targetLowHp,
      targetCornered,
      effectiveTargetHp: targetHp,
      recentDamageBurst,
      desiredComboHits,
      desiredCritChain,
      targetEatingOrUsing,
      targetStationary,
      targetNotMoving,
      critOutTarget,
      inThreeBlockComboNow,
      safeToJumpCrit,
      deflectPunishActive,
      winningTrade,
      hasFullMomentum,
      lostMomentum,
      targetHasMomentum,
      targetMomentumBroken,
      targetChargeRatio,
      swingLeadMs,
      preferFastAttack,
      useFastAdvantageHit,
      delayComboHit,
      preferFullChargeBurst,
      useOffBeatCrit,
      offBeatDelayMs,
      holdForRisingKB,
      stayGroundedForTrade,
      useCritSpam,
      useSprintCrit,
      useSprintSweep,
      useSidesweep,
      useBacksweep,
      useFollowupSweep,
      useFallingSprintHit,
      useNoKBCrit,
      usePCrit,
      useLungeDCrit,
      useDCritBackStab,
      useUppercut,
      useLunge,
      useDoubleJump,
      useThreeBlocker,
      useHopCrit,
      useStraightLine,
      useCrouchDodge,
      usePickHit,
      useFastSprintInterrupt,
      useSTapDeflect,
      useSHoldDeflect,
      useTurnback,
      useStrafe,
      useFlyoutCrit,
      useStrafeFlyoutCrit,
      useFlyoutLungeUppercut,
      useStrafeDCrit,
      inQuickCombo,
      useWhiffBait,
      useInsaneSpacing,
      useMaxComboSpacing,
      delaySprintHit,
      delaySprintMs,
      usePrussoHitSelect,
      preferSTapReset,
      goldenRuleHoldSprintHit,
      opponentWhiffedRecently,
      opponentJumpingEarly,
      targetActivelyRunning,
      targetRetreatingInReach,
      hitOutOfRangeRebound,
      targetBackingInCombo,
      targetFacingAway,
      isHighPing,
      combinedPing,
      crowd,
      flankerClose: crowd.secondaryThreats.some((t) => t.distance <= 3.8),
      secondaryThreats: crowd.secondaryThreats,
      enemyOnCooldown,
      enemyReadyToSwing,
      shieldDisabled,
      targetRetreating: targetGenuinelyRetreating,
      targetApproaching,
      targetVulnerable,
      opponentStyle: this.opponentStyle,
      opponentJumpResetDetected: this.opponentJumpResetDetected,
      sweetSpotMin,
      sweetSpotMax,
    };
  }
}

module.exports = CombatAI;

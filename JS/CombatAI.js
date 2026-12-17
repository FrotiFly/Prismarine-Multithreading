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

    // 5-State Competitive Sword State Machine
    this.swordState = 'ENGAGE_NEUTRAL';
    this.flyoutUntil = 0;
    this.flyoutStartedAt = 0;
    this.lastFlyoutEndedAt = 0;
    this.lastFlyoutHadCrit = false;
    this.quickComboUntil = 0;
    this.quickComboStartHits = 0;
    this.quickComboTargetHits = 1;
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
  }

  createInitialWeights(botIndex = 0) {
    const offset = ((Number(botIndex) || 0) % 5 - 2) * 0.04;
    return {
      critAggro: clamp(0.94 + offset, 0.75, 0.99),
      comboToCrit: clamp(0.96 - offset * 0.5, 0.80, 0.99),
      lungeDCrit: clamp(0.93 + offset * 0.5, 0.72, 0.99),
      dCritBackStab: clamp(0.93 - offset * 0.5, 0.72, 0.99),
      deflect: clamp(0.82 + offset, 0.55, 0.98),
      noKBCrit: clamp(0.88 + offset, 0.60, 0.97),
      pCrit: clamp(0.92 - offset, 0.65, 0.98),
      doubleCrit: clamp(0.96 + offset * 0.5, 0.75, 0.99),
      uppercut: clamp(0.86 - offset * 0.5, 0.55, 0.96),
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

  setBotIdentity(botIndex = 0) {
    this.botIndex = Number(botIndex) || 0;
    this.weights = this.createInitialWeights(this.botIndex);
    this.tempoMixupPhase = this.botIndex % 3;
  }

  resetOpponentLog() {
    this.weights = this.createInitialWeights(this.botIndex);
    this.opponentAttackTimestamps = [];
    this.recentOpponentEvents = [];
    this.lastEventAtByType.clear();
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
    this.adaptationStage = 0;
    this.adaptedCounter = 'combo_dcrit_mastery';
    this.lastActionTag = 'combo_sprint';
    this.tradesWon = 0;
    this.tradesLost = 0;
    this.techStats.clear();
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
    this.quickComboTargetHits = 1;
    this.spacingResetUntil = 0;
    this.lastSpacingResetAt = 0;
    this.trackedTargetName = '';
    this.targetEstimatedHp = 20;
    this.targetLastReportedHp = 20;
    this.serverReportsHealth = false;
    this.targetWasUsingNonShield = false;
    this.targetEatingStartedAt = 0;
    this.recentDamageEvents = [];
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
    const tag = actionTag || 'combo_sprint';
    const stat = this.techStats.get(tag) || { wins: 0, losses: 0 };
    const bucket = this.getActionBucket(tag, wasCritHit);
    const botAirborne = Boolean(meta.botWasAirborne);
    const enemyAirborne = Boolean(meta.enemyWasAirborne);

    this.tradeEventsSinceDecay += 1;
    if (this.tradeEventsSinceDecay >= 4) {
      this.tradeEventsSinceDecay = 0;
      for (const s of this.techStats.values()) {
        s.wins *= 0.80;
        s.losses *= 0.80;
      }
      for (const b of Object.values(this.bucketStats)) {
        b.wins *= 0.80;
        b.losses *= 0.80;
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
    this.recentTradeLog = this.recentTradeLog.filter((e) => now - e.at <= 10000).slice(-12);

    // Fast Rolling Counter-Adaptation: only suppress crits if repeated crit attempts actually fail, never lock out combos/D-crits long!
    const recentWindow = this.recentTradeLog.filter((e) => now - e.at <= 4000);
    const airborneLosses = recentWindow.filter((e) => !e.won && e.botAirborne).length;
    const groundedLosses = recentWindow.filter((e) => !e.won && !e.botAirborne).length;
    const critWins = recentWindow.filter((e) => e.won && e.bucket === 'crit_chain').length;

    if (airborneLosses >= 4) {
      this.critSuppressionUntil = Math.max(this.critSuppressionUntil, now + 1100);
      this.nudgeWeight('critAggro', -0.05);
      this.nudgeWeight('doubleCrit', -0.05);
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
      return;
    }

    // Out-traded -> fast counter-weight shift within 1-2 losses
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
    const recentLosingOrEven = this.tradesLost >= 1 && this.tradesWon <= this.tradesLost + 1;
    this.mirrorDetected = Boolean(
      (this.opponentEstimatedCooldown >= 560 &&
        this.opponentEstimatedCooldown <= 680 &&
        (this.recentMutualSyncAt.length >= 2 || (counts.jump_reset >= 1 && (recentLosingOrEven || this.combat.consecutiveHitsTaken >= 1))))
    );
  }

  updateDynamicAdaptation(ctx) {
    const balance = this.combat.recentTradeBalance || 0;
    const hardLosing = this.combat.consecutiveHitsTaken >= 2 || balance <= -2;
    const losing = this.combat.consecutiveHitsTaken >= 1 || balance <= -1 || this.mirrorDetected;
    this.adaptationStage = hardLosing ? 2 : (losing || this.opponentStyle !== 'unknown' ? 1 : 0);

    if (ctx.now - this.lastTempoRotateAt > 1800 && losing) {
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
    return activeItemName !== 'shield';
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

    let desiredComboHits = 1;
    let desiredCritChain = critSuppressed ? 1 : 5;

    if (this.opponentStyle === 'combo_player' || this.opponentStyle === 'nokb_brawler') {
      desiredComboHits = critSuppressed ? 2 : 1;
      desiredCritChain = critSuppressed ? 1 : 4;
    } else if (this.opponentStyle === 'crit_spammer') {
      desiredComboHits = 1;
      desiredCritChain = critSuppressed ? 1 : 5;
    } else if (this.opponentStyle === 'scritter' || this.opponentStyle === 'baiter' || this.opponentStyle === 'shield_turtle') {
      desiredComboHits = 1;
      desiredCritChain = critSuppressed ? 1 : 5;
    }

    if (fastPerf.total >= 3 && critPerf.total >= 3) {
      if (comboRate > critPerf.rate + 0.22) {
        desiredComboHits = Math.min(2, desiredComboHits + 1);
        desiredCritChain = 2;
      } else if (critPerf.rate >= comboRate && !critSuppressed) {
        desiredComboHits = 1;
        desiredCritChain = 6;
      }
    }

    // Only extend grounded 3-block combos if crits are currently suppressed by repeated anti-airs
    const reachNow = Number.isFinite(ctx.reachDist) ? ctx.reachDist : (ctx.distance ?? 99);
    if (
      critSuppressed &&
      this.combat.consecutiveHitsLanded >= 1 &&
      !ctx.recentlyHit &&
      reachNow >= 2.50 &&
      reachNow <= 3.02 &&
      effectiveTargetHp > 8
    ) {
      desiredComboHits = Math.max(desiredComboHits, 2);
    }

    // On high ping, mix 1-hit Sprint->Crit chains with 2-hit outer-edge (2.45-3.05m) rising air stacks
    if (ctx.isHighPing && (effectiveTargetHp > 8 || (ctx.reachDist ?? 99) <= 2.95)) {
      const canExtendStack = Boolean(ctx.targetAirborne && !ctx.targetFalling && reachNow >= 2.45 && this.tempoMixupPhase === 0);
      desiredComboHits = Math.max(desiredComboHits, canExtendStack ? 2 : 1);
    }

    // Hurt bot against healthy enemy -> stay slightly disciplined, otherwise press into multi-crit / stack chains
    if ((this.bot.health ?? 20) <= 8 && effectiveTargetHp >= 14) {
      desiredComboHits = Math.max(1, desiredComboHits);
      desiredCritChain = critSuppressed ? 1 : 2;
    } else if (effectiveTargetHp <= 12 && (this.bot.health ?? 20) >= 11 && !critSuppressed && !ctx.isHighPing) {
      desiredComboHits = 1;
      desiredCritChain = 6;
    }

    return { desiredComboHits, desiredCritChain };
  }

  async manageKitAndSurvival(ctx) {
    if (ctx.isBusy) return;

    const kit = this.bot.utils?.getKitProfile?.();
    if (!kit) return;

    const health = this.bot.health ?? 20;
    const now = ctx.now;

    if (this.combat.healing) {
      const h = this.combat.healing;
      if (
        h.phase === 'IDLE' &&
        h.potPhase === 'IDLE' &&
        !h.pendingCobweb &&
        !this.combat.isBreakingShield &&
        now - this.lastRecoveryCheckAt > 200
      ) {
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
      return;
    }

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

    if (!this.combat.isBreakingShield && now - this.lastRecoveryCheckAt > 200) {
      const heldName = this.bot.heldItem?.name || '';
      const wantsSword = kit.hasSword;
      const hasRightWeapon = wantsSword
        ? heldName.includes('sword')
        : (heldName.includes('axe') && !heldName.includes('pickaxe')) || heldName === 'mace';

      if (!hasRightWeapon && (kit.hasSword || kit.hasAxe)) {
        this.bot.utils.equipWeapon(wantsSword).catch(() => {});
      }
    }

    if (now - this.lastRecoveryCheckAt > 250) {
      this.lastRecoveryCheckAt = now;
      const inCloseCombo = this.combat.consecutiveHitsLanded >= 1 && ctx.distance < 3.1;

      if (kit.hasPots && ((health <= 8.5 && (!inCloseCombo || health <= 6)) || (health <= 12.5 && ctx.distance > 3.2 && this.combat.consecutiveHitsLanded === 0))) {
        this.bot.utils.throwHealingPot({ silent: true }).catch(() => {});
        return;
      }

      const safeToEat = ctx.distance > 3.9 && this.combat.consecutiveHitsTaken === 0 && (ctx.cooldownProgress < 0.7 || ctx.distance > 4.8);
      if (kit.hasGaps && safeToEat && (health <= 8 || (ctx.vitality < 24 && health <= 12))) {
        this.bot.utils.eatGap().catch(() => {});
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
    const hm = this.combat.healing?.metrics || null;

    const targetPing = this.bot.players[this.combat.targetUsername]?.ping || 0;
    const botPing = Math.max(this.bot.player?.ping || 0, this.bot.players?.[this.bot.username]?.ping || 0);
    const combinedPing = targetPing + botPing;
    const isHighPing = combinedPing >= 100 || botPing >= 65;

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
      targetHorizSpeed < 0.035 &&
      !ctx.targetShielding
    );
    if (targetStationary) {
      this.targetStillTicks += 1;
    } else {
      this.targetStillTicks = 0;
    }

    // 1. Retreat Crit-Out: distinguish genuine S-holding/turning away from our own mid-air combo KB drift!
    const kbWindowActive = now - this.combat.lastHitLandedOnTarget < 650;
    const targetActivelyRunning =
      targetRetreating &&
      (targetFacingAway || (!kbWindowActive && reach > 2.98));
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
      !targetRetreatingInReach
    );

    const targetLowHp = Boolean(
      (this.serverReportsHealth &&
        (targetHp <= 8.5 || (targetHp <= 11 && (targetRetreating || targetEatingOrUsing)))) ||
      (!this.serverReportsHealth && recentDamageBurst >= 17.5)
    );

    const targetVulnerable =
      targetEatingOrUsing ||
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
      ctx.straightLineMs >= 110 &&
      ctx.sprintRampMs >= 110 &&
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

    // === 4-STATE KYLAS-STYLE SWORD STATE MACHINE (Grounded Neutral -> Combo/Crit Trade -> Clean Hit-First Flyout -> Fast Re-Agro) ===
    this.spacingResetUntil = 0;
    const prevSwordState = this.swordState;

    // Hit-Before-Flyout rule: if our sword is ready (>=84.6%) in reach, strike first to strip enemy momentum before backing out!
    const readyToHitBeforeFlyout = Boolean(
      reach <= 3.00 &&
      ctx.swordAdvantageReady &&
      ctx.hurtClear
    );

    const losingFlyout =
      !readyToHitBeforeFlyout &&
      ((this.combat.consecutiveHitsTaken >= 2 &&
        !ctx.inJumpResetArc &&
        ctx.cooldownProgress < 0.74 &&
        !ctx.backWallBlocked) ||
        (this.combat.consecutiveHitsTaken >= 1 &&
          (!ctx.inJumpResetArc || ctx.cooldownProgress < 0.56) &&
          ctx.targetAirborne &&
          ctx.targetAimingAtMe &&
          enemyReadyToSwing &&
          ctx.cooldownProgress < 0.68 &&
          !ctx.backWallBlocked) ||
        (this.combat.consecutiveHitsTaken >= 1 &&
          now - this.combat.lastHitLandedOnTarget < 140 &&
          hpLead <= -2 &&
          botHp <= 12 &&
          !enemyOnCooldown &&
          reach <= 2.40));

    // Clean Flyout Opening: took a hit off-cooldown and enemy isn't stunned/exposed -> exit cleanly to ~3.4m, then snap right back in
    const perfectFlyoutOpening = Boolean(
      !readyToHitBeforeFlyout &&
      !ctx.backWallBlocked &&
      !hitOutOfRangeRebound &&
      !targetEatingOrUsing &&
      !ctx.inJumpResetArc &&
      this.combat.consecutiveHitsLanded === 0 &&
      this.combat.consecutiveHitsTaken >= 1 &&
      now - this.combat.lastHurtAt < 340 &&
      reach >= 1.45 &&
      reach <= 2.90 &&
      ctx.cooldownProgress >= 0.18 &&
      ctx.cooldownProgress <= 0.72 &&
      (enemyOnCooldown || enemyCooldownProgress < 0.78 || !ctx.targetAimingAtMe || ctx.targetAirborne)
    );

    const critSuppressed = now < this.critSuppressionUntil;
    const confirmedLowHpFinish = Boolean(this.serverReportsHealth && targetHp <= 6.0);

    // Never force a defensive flyout when winning/unhurt — keep relentless agro!
    const canArmFlyout =
      now - this.flyoutStartedAt >= 1050 &&
      !targetRetreating &&
      !targetFacingAway &&
      !confirmedLowHpFinish &&
      !ctx.targetInCobweb &&
      (!crowd.isSurrounded || losingFlyout || perfectFlyoutOpening) &&
      reach <= 2.90 &&
      (losingFlyout || perfectFlyoutOpening);

    const healForceFlyout = Boolean(
      hm?.forceFlyoutDisengage &&
      !ctx.botInCobweb &&
      reach <= 3.05 &&
      now - this.flyoutStartedAt >= 650
    );

    if (canArmFlyout || healForceFlyout) {
      this.flyoutStartedAt = now;
      this.flyoutUntil = now + (healForceFlyout ? 280 : 250);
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
      now - this.flyoutStartedAt < 380
    ) {
      this.flyoutUntil = Math.max(this.flyoutUntil, now + 75);
    }

    // Snap back into W+Sprint agro as soon as spacing clears (>3.30), grounded weapon is ready in reach, or opponent backs/recovers
    if (
      now < this.flyoutUntil &&
      (reach >= 3.30 ||
        (targetRetreating && reach >= 2.65) ||
        targetFacingAway ||
        confirmedLowHpFinish ||
        (ctx.botOnGround && ctx.cooldownProgress >= 0.84 && ctx.hurtClear && reach <= 2.95 && !ctx.isFallingForCrit) ||
        (enemyOnCooldown && ctx.cooldownProgress >= 0.68 && reach >= 2.85) ||
        (!this.lastFlyoutHadCrit && ctx.cooldownProgress >= 0.90 && reach > 3.00))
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
      this.combat.consecutiveHitsLanded >= 1 ||
      hitOutOfRangeRebound ||
      deflectPunishActive
    ) {
      swordState = 'COMBO_HOLD';
    } else if (
      ctx.inJumpResetArc ||
      ctx.deflectArmed ||
      (now - this.combat.lastHurtAt < 500 && reach <= 3.02 && !hitOutOfRangeRebound) ||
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
    const { desiredComboHits, desiredCritChain } = this.getDynamicCycleTargets(
      { ...ctx, isHighPing, combinedPing },
      targetHp
    );
    const winningTrade =
      this.combat.consecutiveHitsLanded >= 1 ||
      (this.combat.recentTradeBalance || 0) >= 1 ||
      (hpLead >= 2 && this.combat.consecutiveHitsTaken === 0);

    // High-Ping Hit Stacking (§7.1-7.2): keep grounded forward W+Sprint pressure while server KB is delayed
    const useHighPingHitStack = Boolean(
      isHighPing &&
      ctx.botOnGround &&
      !ctx.recentlyHit &&
      !targetEatingOrUsing &&
      !ctx.targetShielding &&
      reach <= 3.30 &&
      (this.combat.consecutiveHitsLanded >= 1 ||
        swordState === 'TRADE_EXCHANGE' ||
        targetHasMomentum ||
        ctx.targetApproaching)
    );
    // Hold grounded stack ONLY for 1 extra outer-edge air-stack hit when enemy is rising/airborne mid-combo at >= 2.45m
    const stackHoldBeforeCrit = Boolean(
      useHighPingHitStack &&
      desiredComboHits >= 2 &&
      this.combat.consecutiveHitsLanded === 1 &&
      ctx.targetAirborne &&
      !ctx.targetFalling &&
      !enemyOnCooldown &&
      !targetRetreating &&
      !targetFacingAway &&
      reach >= 2.45 &&
      reach <= 2.95
    );

    const canInstantLethalTap = Boolean(
      this.serverReportsHealth &&
      targetHp <= 3.5 &&
      ctx.botOnGround &&
      reach <= 2.95 &&
      !ctx.targetShielding
    );

    const groundedSuppressed = now < this.groundedSuppressionUntil;
    const mirrorActive = this.mirrorDetected || groundedSuppressed;
    const deflectPerf = this.getBucketPerf('deflect_strafe');
    const fastTradePerf = this.getBucketPerf('fast_trade');
    const delayPerf = this.getBucketPerf('delayed_combo');

    // Grounded sprinting threat: never blind-jump into a ready, approaching, grounded crosshair (gives them free Rising KB!)
    const groundedEnemyThreat = Boolean(
      ctx.botOnGround &&
      this.combat.consecutiveHitsLanded === 0 &&
      ctx.targetOnGround &&
      targetApproaching &&
      targetHasMomentum &&
      ctx.targetAimingAtMe &&
      enemyCooldownProgress >= 0.72 &&
      reach >= 1.75
    );

    // Genuine Kylaz crit openings: mix Sprint->Crit, QZ counter-crits, and aggressive trade crits without blind jumping at ready defleters!
    const breakStalemateCrit = Boolean(
      !critSuppressed &&
      !groundedEnemyThreat &&
      (this.combat.sprintHitsSinceCrit >= 1 || (mirrorActive && this.tempoMixupPhase === 2) || (this.combat.tradeCritsLanded === 0 && this.tempoMixupPhase !== 1 && hpLead <= 2)) &&
      reach >= 1.50 &&
      reach <= 3.08 &&
      (enemyOnCooldown || enemyCooldownProgress < 0.80 || !ctx.targetAimingAtMe || targetRetreating || (ctx.targetAirborne && (this.combat.consecutiveHitsLanded >= 1 || enemyCooldownProgress < 0.84)))
    );
    const highPingCritInit = Boolean(
      !critSuppressed &&
      !groundedEnemyThreat &&
      this.combat.consecutiveHitsLanded === 0 &&
      this.combat.consecutiveHitsTaken <= 1 &&
      !hitOutOfRangeRebound &&
      ctx.cooldownProgress < 0.68 &&
      reach >= 1.55 &&
      reach <= 3.08 &&
      (!ctx.targetAimingAtMe || enemyOnCooldown || enemyCooldownProgress < 0.80 || targetRetreating)
    );
    const critChainActive = Boolean(
      !critSuppressed &&
      this.combat.doubleCritReady &&
      dCritChainCount < desiredCritChain &&
      (enemyOnCooldown || !ctx.targetAimingAtMe || this.combat.consecutiveHitsLanded >= 1 || ctx.targetAirborne || targetRetreating || (reach <= 2.45 && !groundedEnemyThreat))
    );
    const hitAgeMs = now - this.combat.lastHitLandedOnTarget;
    const comboToCritReady = Boolean(
      (!critSuppressed || this.combat.consecutiveHitsLanded >= 2) &&
      (kbWindowActive || hitAgeMs < 950) &&
      this.combat.consecutiveHitsLanded >= desiredComboHits &&
      (enemyOnCooldown || !ctx.targetAimingAtMe || targetBackingInCombo || targetRetreating || ctx.targetAirborne || winningTrade || hitAgeMs < 380)
    );
    // Anti-P-Crit Pass-Through Opening: opponent jumps in forward at close-mid range while we have sprint speed & off-cd
    const enemyPCritDiving = Boolean(
      !critSuppressed &&
      !ctx.recentlyHit &&
      !ctx.targetRetreating &&
      ctx.targetAirborne &&
      targetApproaching &&
      ctx.targetAimingAtMe &&
      (reach >= 1.10 || !ctx.botOnGround) &&
      reach <= 2.75 &&
      ctx.cooldownProgress < 0.62 &&
      (hasFullMomentum || (ctx.sprintRampMs || 0) >= 65 || !ctx.botOnGround) &&
      (hitAgeMs < 950 || this.combat.consecutiveHitsLanded >= 1 || this.opponentCritAttempts >= 1 || this.combat.consecutiveHitsTaken >= 1)
    );
    const enemyLungingAtMeGrounded = Boolean(
      ctx.botOnGround &&
      ctx.targetAirborne &&
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      !targetRetreating &&
      !enemyPCritDiving &&
      (ctx.cooldownProgress >= 0.68 || (this.combat.consecutiveHitsLanded === 0 && reach <= 3.15))
    );
    const safeToJumpCrit =
      !enemyLungingAtMeGrounded &&
      (targetEatingOrUsing ||
        ctx.targetInCobweb ||
        targetFacingAway ||
        enemyPCritDiving ||
        (opponentWhiffedRecently && enemyCooldownProgress < 0.86) ||
        (deflectPunishActive && enemyCooldownProgress < 0.90) ||
        breakStalemateCrit ||
        highPingCritInit ||
        critChainActive ||
        (targetVulnerable && (enemyOnCooldown || !ctx.targetAimingAtMe || hpLead >= 3)) ||
        comboToCritReady);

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
    const quickComboGoal = Math.max(1, this.quickComboTargetHits || 1);
    const inQuickCombo = Boolean(
      now < this.quickComboUntil &&
      quickComboHits < quickComboGoal &&
      !ctx.recentlyHit &&
      reach <= 3.25 &&
      !targetEatingOrUsing &&
      (!ctx.targetShielding || shieldDisabled)
    );
    if (now < this.quickComboUntil && (quickComboHits >= quickComboGoal || ctx.recentlyHit)) {
      this.quickComboUntil = 0;
    }

    const sprintResetStyle =
      ctx.distance <= 2.45 && this.opponentStyle !== 'scritter'
        ? 'wTap'
        : w.comboToCrit >= 0.78
          ? 'wTap'
          : 'pausingWTap';

    if (this.combat.isBreakingShield || (ctx.targetShielding && kit.hasAxe && !shieldDisabled)) {
      mode = 'shieldBreak';
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'shield_break';
    } else if (hm?.gapPunishNeedsCrits && reach <= 3.6 && !ctx.botInCobweb) {
      mode = 'doubleCrit';
      useAgroCritSpam = true;
      useCritSpam = true;
      useLungeDCrit = reach <= 3.5;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'gap_punish_crits';
    } else if (hm?.gapPunishNeedsSprintHit && reach <= 3.6 && !ctx.botInCobweb) {
      mode = 'combo';
      useFallingSprintHit = true;
      useFastSprintInterrupt = true;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'gap_punish_sprint_hit';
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
      useSTapDeflect = reach <= 2.08 && this.combat.hasTechnique('sTapDeflect');
      useStraightLine = !useSTapDeflect;
      useStrafe = false;
      actionTag = this.combat.reverseDeflectWindow ? 'reverse_deflect' : 'deflect_stun';
    } else if (
      // Out-of-Reach Flyout Follow-up -> Sprint-Jump Lunge Uppercut Crit into Quick Combo!
      this.lastFlyoutEndedAt > 0 &&
      now - this.lastFlyoutEndedAt <= 950 &&
      !critSuppressed &&
      !targetLowHp &&
      !targetEatingOrUsing &&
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
    } else if (inQuickCombo) {
      // Quick 1-2 hit 84.6% Sprint Combo right out of a D-Crit / Backstab -> bounces straight back into D-Crit spam!
      mode = 'combo';
      useStraightLine = true;
      useStrafe = reach < 1.80 && ctx.cooldownProgress < 0.56 && !targetFacingAway;
      useInsaneSpacing = true;
      useMaxComboSpacing = true;
      preferSTapReset = reach <= 2.20 && !targetRetreating && !targetFacingAway;
      usePickHit = reach >= 2.35 && reach <= 3.05;
      actionTag = 'quick_combo';
    } else if (
      // Fast Agro Crit Spam & Punish: eat/pot/bow, cobweb, still, cornered (safe), low-HP push, or turned away
      (
        targetEatingOrUsing ||
        ctx.targetInCobweb ||
        this.targetStillTicks >= 5 ||
        targetFacingAway ||
        (targetCornered && ctx.distance <= 3.30 && reach >= 1.25 && (!ctx.targetAimingAtMe || enemyOnCooldown || winningTrade)) ||
        (targetLowHp &&
          !canInstantLethalTap &&
          (reach >= 1.25 || !ctx.botOnGround) &&
          ctx.distance <= 4.2 &&
          (!ctx.targetAimingAtMe || enemyOnCooldown || hpLead >= 4))
      ) &&
      (!ctx.botOnGround ||
        ((reach >= 1.25 || targetEatingOrUsing || ctx.targetInCobweb || targetFacingAway) &&
          ctx.cooldownProgress < 0.74)) &&
      !ctx.recentlyHit
    ) {
      const chasing = targetActivelyRunning || (targetRetreating && ctx.distance > 2.85);
      mode = ctx.distance <= 3.50 ? 'doubleCrit' : 'approach';
      useAgroCritSpam = true;
      useCritChase = chasing && targetFacingAway;
      useCritSpam = true;
      useLungeDCrit = ctx.distance <= 3.65;
      useDCritBackStab = targetFacingAway || (!chasing && ctx.distance >= 1.75 && ctx.distance <= 2.25 && !ctx.targetAimingAtMe);
      useFastSprintInterrupt = targetEatingOrUsing || (this.serverReportsHealth && targetHp <= 3.5);
      useStrafeDCrit = Boolean(!chasing && !useDCritBackStab && !ctx.targetInCobweb && reach <= 2.65 && ctx.targetAimingAtMe && !ctx.botOnGround);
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
      // Falling-Crit Lunge Entry (sword gamesense.txt §6.1 & §7.2): slightly tighter on high ping so we lunge into delayed-KB trades
      !critSuppressed &&
      !ctx.recentlyHit &&
      !ctx.inJumpResetArc &&
      !crowd.isOutnumbered &&
      !ctx.targetShielding &&
      ((!ctx.botOnGround && this.lastActionTag === 'lunge_crit_entry' && reach <= 5.50) ||
        (reach >= (isHighPing
          ? (ctx.targetAimingAtMe && enemyReadyToSwing ? 3.70 : 3.30)
          : (ctx.targetAimingAtMe && enemyReadyToSwing ? 3.85 : 3.45)) &&
          reach <= 5.40 &&
          (hasFullMomentum || (ctx.sprintRampMs || 0) >= 110) &&
          (!ctx.botOnGround || ctx.cooldownProgress >= 0.30) &&
          (!ctx.botOnGround || ctx.cooldownProgress < (reach >= 3.45 ? 0.88 : 0.74)) &&
          !(ctx.botOnGround && this.combat.consecutiveHitsLanded === 0 && targetApproaching && targetHasMomentum && ctx.targetAimingAtMe && enemyReadyToSwing && reach < 4.40) &&
          (targetApproaching || targetStationary || targetRetreating || enemyOnCooldown || !ctx.targetAimingAtMe)))
    ) {
      mode = 'crit';
      useFallingCritEntry = true;
      useLungeDCrit = true;
      useCritSpam = true;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'lunge_crit_entry';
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
      // Double-Crit / Incoming Falling Crit Reaction (§5.2): deflect with 84.6% Sprint Hit or S-Hold Crit Deflect (NEVER backsweep/weak-hit!)
      !ctx.inJumpResetArc &&
      ctx.botOnGround &&
      ctx.targetAirborne &&
      ctx.targetAimingAtMe &&
      reach <= 3.18 &&
      (ctx.targetFalling || this.opponentConsecutiveCrits >= 1 || this.combat.consecutiveHitsTaken >= 1) &&
      (enemyReadyToSwing || ctx.targetFalling) &&
      !(enemyPCritDiving && ctx.cooldownProgress < 0.54) &&
      !deflectPunishActive &&
      (this.combat.consecutiveHitsLanded === 0 || !winningTrade)
    ) {
      if (ctx.cooldownProgress >= 0.68) {
        // Cooldown ready (or within ~150ms of 84.6%): stay grounded W+Sprint and knock Double-Critter out of air!
        mode = 'combo';
        useFastSprintInterrupt = true;
        useStraightLine = true;
        useStrafe = false;
        actionTag = 'deflect_stun';
      } else if (
        w.sHoldDeflect >= 0.45 &&
        reach >= 1.85 &&
        reach <= 2.90 &&
        now - this.lastSHoldDeflectArmAt > 550
      ) {
        mode = 'deflect';
        useSHoldDeflect = true;
        this.lastSHoldDeflectArmAt = now;
        useStraightLine = true;
        useStrafe = false;
        this.deflectAttempts += 1;
        actionTag = 's_hold_deflect';
      } else {
        mode = 'combo';
        useStraightLine = true;
        useStrafe = false;
        actionTag = 'combo_sprint';
      }
    } else if (
      ctx.inJumpResetArc &&
      reach <= 3.25
    ) {
      // Reactive Jump Reset Arc: lock into 1.5x Punish Crit at Tick 8+ and bounce into Double Crit!
      if (
        ctx.cooldownProgress >= 0.18 &&
        (!targetRetreating || enemyOnCooldown || ctx.isFallingForCrit || ctx.targetAirborne)
      ) {
        mode = 'doubleCrit';
        usePCrit = true;
        useNoKBCrit = true;
        useCritSpam = true;
        useLungeDCrit = reach >= 2.10;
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
      // Instant P-Crit off recent KB / deflect punish while enemy is on cooldown
      this.combat.hasTechnique('pCrit') &&
      (this.combat.pCritAvailable || deflectPunishActive) &&
      reach <= 3.15 &&
      ctx.botOnGround &&
      ctx.cooldownProgress < 0.72 &&
      (enemyOnCooldown || enemyCooldownProgress < 0.84) &&
      this.combat.critsSinceSprintHit < 3 &&
      ((now - this.combat.lastHurtAt >= 120 && now - this.combat.lastHurtAt < 820) || deflectPunishActive)
    ) {
      mode = 'doubleCrit';
      usePCrit = true;
      useCritSpam = true;
      useLungeDCrit = deflectPunishActive || reach >= 2.15;
      useStraightLine = true;
      useStrafe = false;
      actionTag = deflectPunishActive ? 'deflect_punish' : 'p_crit';
    } else if (
      // Uppercut: pop-crit when enemy jumps/rises while off-cooldown or mid-combo (never skip an immediate escaper pick hit at edge!)
      ctx.targetRising &&
      (reach >= 1.35 || !ctx.botOnGround) &&
      reach <= 3.05 &&
      ctx.cooldownProgress >= 0.26 &&
      ctx.cooldownProgress < 0.70 &&
      !(targetRetreating && reach >= 2.55) &&
      !critSuppressed &&
      this.combat.hasTechnique('uppercut') &&
      (enemyOnCooldown || !ctx.targetAimingAtMe || (this.combat.consecutiveHitsLanded >= 1 && enemyCooldownProgress < 0.90)) &&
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
      // D-Crit / Double-Crit / Pass-Through Backstab (incl. Anti-P-Crit) / Strafe D-Crit / Hop-Crit chain engine
      this.combat.hasTechnique('doubleCrit') &&
      (!stackHoldBeforeCrit || dCritChainCount >= 1 || enemyPCritDiving) &&
      (!critSuppressed || comboToCritReady || critChainActive || enemyPCritDiving) &&
      (reach >= 1.15 || !ctx.botOnGround) &&
      reach <= 3.20 &&
      dCritChainCount < desiredCritChain &&
      (this.combat.critsSinceSprintHit < desiredCritChain || !ctx.botOnGround || targetFacingAway) &&
      (!ctx.botOnGround ||
        ((ctx.cooldownProgress >= (critChainActive || comboToCritReady || enemyPCritDiving ? 0.0 : 0.22) ||
          targetEatingOrUsing ||
          ctx.targetInCobweb ||
          targetFacingAway ||
          deflectPunishActive) &&
          ctx.cooldownProgress <
            ((targetEatingOrUsing || ctx.targetInCobweb || targetFacingAway || comboToCritReady)
              ? 0.72
              : (critChainActive && dCritChainCount >= 1)
                ? 0.70
                : 0.68))) &&
      safeToJumpCrit &&
      (!ctx.recentlyHit || enemyOnCooldown || critChainActive || ctx.targetAirborne)
    ) {
      mode = 'doubleCrit';
      useDCritBackStab =
        targetFacingAway ||
        enemyPCritDiving ||
        (!ctx.targetAimingAtMe && (reach >= 1.35 || !ctx.botOnGround) && reach <= 2.30) ||
        (!ctx.targetRetreating && (reach >= 1.15 || !ctx.botOnGround) && reach <= 1.85 && ctx.cooldownProgress < 0.58 && (hasFullMomentum || !ctx.botOnGround));
      useLungeDCrit = true;
      useSprintCrit = reach >= 2.05;
      useHopCrit = !useDCritBackStab && (this.opponentJumpResetDetected || targetRetreating) && reach >= 2.30 && reach <= 3.05;
      useCritSpam = true;
      useStrafeDCrit = Boolean(
        !useDCritBackStab &&
        !targetActivelyRunning &&
        !ctx.inJumpResetArc &&
        reach <= 2.85 &&
        (ctx.targetAimingAtMe || mirrorActive || isHighPing || this.combat.consecutiveHitsTaken >= 1 || dCritChainCount >= 1)
      );
      useStrafe = Boolean((useStrafeDCrit || (useDCritBackStab && ctx.botVelY > 0.05 && reach <= 2.15)) && !ctx.botOnGround);
      useStraightLine = !useStrafe;
      actionTag = useDCritBackStab
        ? 'dcrit_backstab'
        : useStrafeDCrit
          ? 'strafe_dcrit'
          : 'lunge_dcrit';
    } else if (
      // Reverse Deflect / Losing Close Nose-to-Nose (< 1.78 reach off cooldown): tight sidesweep to break their lock (NO turnback baits)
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
        usePickHit = targetHasMomentum && enemyReadyToSwing && reach <= 2.95;
        useFollowupSweep = this.combat.hasTechnique('punishSweep') && reach <= 2.35;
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
      // Primary Straight-Line Trade & Sub-100% Tempo Combo Engine (W-Tap / S-Tap Spacing + Fast Free Hits — NO baits)
      mode = 'combo';
      useStraightLine = true;
      useStrafe = false;
      useInsaneSpacing = true;
      useMaxComboSpacing = true;
      preferSTapReset = reach <= 2.38 && !targetRetreating && !targetFacingAway;

      // Delayed Sprint Hit strictly when mid-combo against predictable jump-resetters (no passive stalling)
      delaySprintHit = Boolean(
        this.combat.hasTechnique('delayedSprintHit') &&
        !targetRetreating &&
        !targetFacingAway &&
        !targetLowHp &&
        !targetEatingOrUsing &&
        this.combat.consecutiveHitsLanded >= 2 &&
        (this.opponentJumpResetDetected || ctx.targetRising) &&
        reach >= 2.00 &&
        reach <= 2.65
      );
      if (delaySprintHit) {
        delaySprintMs = 75;
      }

      // No baits — always continuous agro
      this.whiffBaitUntil = 0;
      useWhiffBait = false;

      // No accidental sweeps: keep clean W+Sprint resets instead of low-KB sprint sweeps
      useSprintSweep = false;

      // Active off-cooldown angle strafe during neutral/losing trades or tight chest range (< 1.85)
      const closeChestClipRisk = Boolean(
        reach < 1.85 &&
        ctx.cooldownProgress < 0.55 &&
        !targetFacingAway &&
        !targetEatingOrUsing
      );
      const wantsAngleCut = Boolean(
        !ctx.inJumpResetArc &&
        !(useHighPingHitStack && this.combat.consecutiveHitsLanded >= 1 && reach >= 2.05) &&
        ctx.cooldownProgress < 0.56 &&
        reach <= 3.20 &&
        (closeChestClipRisk ||
          !ctx.holdingCombo ||
          this.combat.consecutiveHitsTaken >= 1 ||
          swordState === 'TRADE_EXCHANGE' ||
          mirrorActive ||
          combinedPing >= 140)
      );
      if (wantsAngleCut) {
        useStrafe = true;
      }

      allowEarlyEscaperPickHit =
        swordState === 'COMBO_HOLD' &&
        targetRetreating &&
        !targetApproaching &&
        ctx.botOnGround &&
        reach >= 2.65 &&
        reach <= 3.25 &&
        !targetLowHp;
      // Full-KB 84.6% momentum interrupt when enemy has momentum or during high-ping stack exchanges (no <84.6% weak hits!)
      usePickHit = Boolean(
        ctx.botOnGround &&
        !ctx.recentlyHit &&
        reach >= 2.15 &&
        reach <= (isHighPing ? 3.25 : 2.98) &&
        ((targetHasMomentum && enemyReadyToSwing && !winningTrade) ||
          (useHighPingHitStack && this.combat.consecutiveHitsLanded >= 1))
      );
      useFollowupSweep = false;
      const alreadyDroppingForCrit = Boolean(
        !critSuppressed &&
        !this.combat.isSprinting &&
        (ctx.isFallingForCrit || ((ctx.fallingTicks || 0) >= 2 && (ctx.botVelY || 0) <= -0.10))
      );
      useFallingSprintHit =
        !ctx.botOnGround &&
        !alreadyDroppingForCrit &&
        reach <= (isHighPing ? 3.08 : 2.95) &&
        (ctx.targetAirborne || (reach >= 2.65 && targetRetreating) || critSuppressed) &&
        (winningTrade || isHighPing) &&
        (critSuppressed ||
          (isHighPing && (!enemyOnCooldown || ctx.targetAirborne)) ||
          (reach >= 2.75 && targetRetreating) ||
          (!enemyOnCooldown && ctx.targetAimingAtMe && ctx.botVelY > -0.10));
      actionTag = hitOutOfRangeRebound
        ? 'rebound_stap_combo'
        : delaySprintHit
          ? 'delayed_sprint'
          : useHighPingHitStack && this.combat.consecutiveHitsLanded >= 1
            ? 'high_ping_stack'
            : usePickHit
              ? 'pick_hit'
              : 'combo_sprint';
    }

    // 1vN outnumbered escape strafe if pinched
    if (crowd.isOutnumbered && crowd.isSurrounded && crowd.secondaryThreats.some((t) => t.distance <= 3.5)) {
      useStrafe = true;
    }

    // Protect final sprint ramp: cut strafe once cooldown >= 0.64 (~225ms sprint ramp before 84.6% swing) or outside melee range
    // Exception: airborne Strafe D-Crits and Flyout Crits keep sprint OFF, so lateral strafe helps dodge crosshairs!
    const keepAirCritStrafe = Boolean(
      ((useStrafeDCrit || useStrafeFlyoutCrit) && !ctx.botOnGround) ||
      mode === 'flyout'
    );
    if (
      !crowd.isOutnumbered &&
      useStrafe &&
      !keepAirCritStrafe &&
      (reach > 3.25 || ctx.cooldownProgress >= 0.58 || mode === 'approach' || mode === 'flyout' || ctx.inJumpResetArc)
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
      botHp <= 6 &&
      ctx.cooldownProgress < 0.66 &&
      ctx.distance <= 2.65 &&
      ctx.targetFalling &&
      ctx.targetAimingAtMe
    ) {
      useCrouchDodge = true;
    }

    // Golden Rule of Knockback: brief 1-2 tick hold ONLY when target is falling sharply right above ground
    const targetHeightAboveBot = ctx.targetPos && ctx.botPos ? ctx.targetPos.y - ctx.botPos.y : 0;
    const goldenRuleHoldSprintHit = Boolean(
      this.combat.hasTechnique('goldenRuleKB') &&
      mode === 'combo' &&
      !crowd.isOutnumbered &&
      !hitOutOfRangeRebound &&
      this.combat.consecutiveHitsLanded >= 1 &&
      ctx.botOnGround &&
      ctx.targetFalling &&
      ctx.targetVelY < -0.14 &&
      targetHeightAboveBot > 0.14 &&
      targetHeightAboveBot <= 0.80 &&
      reach >= 1.65 &&
      reach < 2.55 &&
      !targetLowHp &&
      !targetEatingOrUsing &&
      !targetFacingAway &&
      !ctx.targetRetreating
    );

    // Kylaz Sub-100% Tempo Engine: fire at 84.6% (Tick 11 = 548ms, >0.90 scale -> full KB & 1.5x Crit!) across
    // neutral, trades, crit chains, air juggles, and combo pressure so we consistently out-pace opponents.
    const holdingCleanCombo = Boolean(
      this.combat.consecutiveHitsLanded >= 1 &&
      !ctx.recentlyHit &&
      swordState === 'COMBO_HOLD'
    );
    const outerEdgeComboSave = Boolean(
      holdingCleanCombo &&
      reach >= 2.65 &&
      reach <= 3.00
    );
    const fast846CritOpening = Boolean(
      mode === 'crit' ||
      mode === 'doubleCrit' ||
      useFlyoutCrit ||
      useStrafeFlyoutCrit ||
      useFallingCritEntry ||
      (!ctx.botOnGround &&
        (ctx.isFallingForCrit || ((ctx.fallingTicks || 0) >= 1 && (ctx.botVelY || 0) <= -0.06)) &&
        !useFallingSprintHit &&
        reach <= 2.95)
    );
    const useFastAdvantageHit = Boolean(
      swordState === 'ENGAGE_NEUTRAL' ||
      swordState === 'TRADE_EXCHANGE' ||
      inQuickCombo ||
      useHighPingHitStack ||
      this.combat.consecutiveHitsLanded <= 1 ||
      this.combat.consecutiveHitsTaken >= 1 ||
      ctx.deflectArmed ||
      ctx.inJumpResetArc ||
      (!holdingCleanCombo && deflectPunishActive) ||
      fast846CritOpening ||
      hitOutOfRangeRebound ||
      useFastSprintInterrupt ||
      allowEarlyEscaperPickHit ||
      usePickHit ||
      useFallingSprintHit ||
      ctx.targetAirborne ||
      ctx.targetApproaching ||
      targetEatingOrUsing ||
      targetLowHp ||
      targetRetreating ||
      targetFacingAway ||
      targetActivelyRunning ||
      outerEdgeComboSave
    );
    const delayComboHit = Boolean(
      holdingCleanCombo &&
      !crowd.isOutnumbered &&
      !inQuickCombo &&
      !useFastAdvantageHit &&
      mode === 'combo' &&
      reach < 2.55 &&
      enemyOnCooldown &&
      !ctx.targetAirborne &&
      !ctx.targetApproaching &&
      !targetLowHp &&
      !targetEatingOrUsing &&
      !targetRetreating &&
      !targetFacingAway
    );

    const preferFastAttack = Boolean(
      !useAgroCritSpam &&
      !delayComboHit &&
      ctx.botOnGround &&
      !useFallingSprintHit &&
      mode !== 'crit' &&
      mode !== 'doubleCrit' &&
      useFastAdvantageHit
    );

    // Only wait for 95% charge on isolated ambush backstabs — NEVER slow down crit spam / chases / trade punishes!
    const preferFullChargeBurst =
      !useAgroCritSpam &&
      !useCritSpam &&
      !ctx.targetAirborne &&
      (targetEatingOrUsing || useDCritBackStab) &&
      enemyOnCooldown &&
      reach <= 2.45;

    const useOffBeatCrit = false;
    const offBeatDelayMs = 0;
    const holdForRisingKB = goldenRuleHoldSprintHit;
    const stayGroundedForTrade = mode !== 'crit' && mode !== 'doubleCrit' && !useFlyoutCrit && !useStrafeFlyoutCrit;

    const isGoodCritAgro = Boolean(
      useAgroCritSpam ||
      useCritChase ||
      useFallingCritEntry ||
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
      safeToJumpCrit,
      comboToCritReady,
      deflectPunishActive,
      winningTrade,
      hasFullMomentum,
      lostMomentum,
      targetHasMomentum,
      targetMomentumBroken,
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
      botPing,
      combinedPing,
      useHighPingHitStack,
      useEarly3Block: isHighPing,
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

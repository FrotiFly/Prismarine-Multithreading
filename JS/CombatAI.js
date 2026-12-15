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

    // Opponent pattern & style logging
    this.opponentAttackTimestamps = [];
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

    // Live reinforcement & deflection punish state
    this.adaptationStage = 0;
    this.adaptedCounter = 'combo_dcrit_mastery';
    this.lastActionTag = 'combo_sprint';
    this.tradesWon = 0;
    this.tradesLost = 0;
    this.techStats = new Map();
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
    this.spacingResetUntil = 0;
    this.lastSpacingResetAt = 0;

    // Effective target HP & recent pressure estimator (works even on servers hiding raw entity.health!)
    this.trackedTargetName = '';
    this.targetEstimatedHp = 20;
    this.targetLastReportedHp = 20;
    this.targetWasUsingNonShield = false;
    this.targetEatingStartedAt = 0;
    this.recentDamageEvents = [];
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

  setBotIdentity(botIndex = 0) {
    this.botIndex = Number(botIndex) || 0;
    this.weights = this.createInitialWeights(this.botIndex);
  }

  resetOpponentLog() {
    this.weights = this.createInitialWeights(this.botIndex);
    this.opponentAttackTimestamps = [];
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
    this.deflectAttempts = 0;
    this.deflectSuccesses = 0;
    this.deflectPunishUntil = 0;
    this.consecutiveFastCrits = 0;
    this.targetStillTicks = 0;
    this.pendingDeflectCheckAt = 0;
    this.swordState = 'ENGAGE_NEUTRAL';
    this.flyoutUntil = 0;
    this.flyoutStartedAt = 0;
    this.spacingResetUntil = 0;
    this.lastSpacingResetAt = 0;
    this.trackedTargetName = '';
    this.targetEstimatedHp = 20;
    this.targetLastReportedHp = 20;
    this.targetWasUsingNonShield = false;
    this.targetEatingStartedAt = 0;
    this.recentDamageEvents = [];
  }

  nudgeWeight(key, delta, min = 0.20, max = 0.99) {
    if (typeof this.weights[key] !== 'number') return;
    this.weights[key] = clamp(this.weights[key] + delta, min, max);
  }

  recordTradeOutcome(won, actionTag = this.lastActionTag, wasCritHit = false) {
    const tag = actionTag || 'combo_sprint';
    const stat = this.techStats.get(tag) || { wins: 0, losses: 0 };
    if (won) {
      this.tradesWon += 1;
      stat.wins += 1;
      this.consecutiveFastCrits = wasCritHit ? this.consecutiveFastCrits + 1 : 0;
      const now = Date.now();
      const estDmg = wasCritHit ? 4.4 : 2.8;
      this.targetEstimatedHp = clamp(this.targetEstimatedHp - estDmg, 0.5, 20);
      this.recentDamageEvents.push({ at: now, dmg: estDmg });
      if (this.recentDamageEvents.length > 16) this.recentDamageEvents.shift();
    } else {
      this.tradesLost += 1;
      stat.losses += 1;
      this.consecutiveFastCrits = 0;
    }
    this.techStats.set(tag, stat);

    if (won) {
      if (tag === 'lunge_dcrit' || tag === 'double_crit') {
        this.nudgeWeight('lungeDCrit', 0.06);
        this.nudgeWeight('doubleCrit', 0.06);
        this.nudgeWeight('comboToCrit', 0.04);
        this.nudgeWeight('straightLine', 0.05);
      } else if (tag === 'dcrit_backstab') {
        this.nudgeWeight('dCritBackStab', 0.07);
        this.nudgeWeight('doubleCrit', 0.05);
      } else if (tag === 's_hold_deflect' || tag === 'deflect_punish') {
        this.nudgeWeight('deflect', 0.06);
        this.nudgeWeight('sHoldDeflect', 0.06);
        this.nudgeWeight('strafe', 0.05);
      } else if (tag === 'three_blocker') {
        this.nudgeWeight('straightLine', 0.06);
        this.nudgeWeight('comboToCrit', 0.04);
      } else if (tag === 'crit') {
        this.nudgeWeight('critAggro', 0.05);
        this.nudgeWeight('comboToCrit', 0.04);
      } else if (tag === 'nokb_crit') {
        this.nudgeWeight('noKBCrit', 0.07);
        this.nudgeWeight('straightLine', 0.04);
      } else if (tag === 'p_crit') {
        this.nudgeWeight('pCrit', 0.08);
      } else if (tag === 'uppercut') {
        this.nudgeWeight('uppercut', 0.07);
      } else if (tag === 'sidesweep') {
        this.nudgeWeight('sidesweep', 0.08);
        this.nudgeWeight('strafe', 0.06);
      } else if (tag === 'backsweep') {
        this.nudgeWeight('backsweep', 0.08);
        this.nudgeWeight('strafe', 0.05);
      } else if (tag === 'falling_sprint') {
        this.nudgeWeight('fallingSprintHit', 0.08);
      } else if (tag === 'pick_hit') {
        this.nudgeWeight('pickHit', 0.07);
      } else {
        this.nudgeWeight('comboToCrit', 0.04);
        this.nudgeWeight('lungeDCrit', 0.03);
        this.nudgeWeight('straightLine', 0.04);
      }
      return;
    }

    // Out-traded -> adapt weights toward deflections & angle-breaking D-Crits without breaking straight-line speed!
    if (tag === 'lunge_dcrit' || tag === 'double_crit' || tag === 'crit') {
      this.nudgeWeight('deflect', 0.06);
      this.nudgeWeight('sHoldDeflect', 0.05);
      this.nudgeWeight('dCritBackStab', 0.05);
      this.nudgeWeight('sidesweep', 0.04);
      this.nudgeWeight('strafe', 0.02, 0.20, 0.62);
    } else if (tag === 'nokb_crit') {
      this.nudgeWeight('noKBCrit', -0.06);
      this.nudgeWeight('sidesweep', 0.05);
      this.nudgeWeight('sHoldDeflect', 0.05);
      this.nudgeWeight('deflect', 0.06);
      this.nudgeWeight('strafe', 0.02, 0.20, 0.62);
    } else if (tag === 'combo_sprint' || tag === 'three_blocker') {
      this.nudgeWeight('deflect', 0.06);
      this.nudgeWeight('sidesweep', 0.04);
      this.nudgeWeight('pickHit', 0.08);
      this.nudgeWeight('lungeDCrit', 0.05);
      this.nudgeWeight('strafe', 0.02, 0.20, 0.62);
    } else {
      this.nudgeWeight('deflect', 0.06);
      this.nudgeWeight('pickHit', 0.07);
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
        this.opponentEstimatedCooldown = Math.round(this.opponentEstimatedCooldown * 0.6 + delta * 0.4);
      }
    }

    if (targetEntity) {
      const vy = targetEntity.velocity?.y ?? 0;
      const horiz = Math.hypot(targetEntity.velocity?.x ?? 0, targetEntity.velocity?.z ?? 0);
      if (!targetEntity.onGround && vy < -0.07) {
        this.opponentCritAttempts += 1;
        this.opponentConsecutiveCrits += 1;
        if (horiz >= 0.13) {
          this.opponentNoKBCrits += 1;
        }
      } else {
        this.opponentConsecutiveCrits = 0;
        this.opponentSprintHits += 1;
      }
    }

    // If we were actively deflecting when they swung, check in 150ms if we dodged it cleanly!
    if (
      this.combat.mode === 'deflect' ||
      now < this.combat.sHoldDeflectUntil ||
      this.combat.reverseDeflectWindow
    ) {
      this.lastDeflectSwingSeenAt = now;
      this.pendingDeflectCheckAt = now + 140;
    }

    this.classifyOpponentStyle();
  }

  observeOpponentPhysics(ctx) {
    const te = ctx.targetEntity;
    if (!te) return;

    // Confirm successful deflection if opponent swung during our deflect and missed us!
    if (this.pendingDeflectCheckAt > 0 && ctx.now >= this.pendingDeflectCheckAt) {
      this.pendingDeflectCheckAt = 0;
      if (this.combat.lastHurtAt < this.lastDeflectSwingSeenAt - 20) {
        this.deflectSuccesses += 1;
        this.deflectPunishUntil = ctx.now + 750; // Immediate punish window: Lunge into D-Crit / Backstab!
        this.nudgeWeight('deflect', 0.05);
      }
    }

    if (
      this.opponentLastOnGround &&
      !te.onGround &&
      (te.velocity?.y ?? 0) > 0.3 &&
      ctx.now - this.combat.lastTargetHurtAt < 250
    ) {
      this.opponentJumpResetDetected = true;
      this.opponentJumpResetAt = ctx.now;
    } else if (ctx.now - this.opponentJumpResetAt > 2500) {
      this.opponentJumpResetDetected = false;
    }
    this.opponentLastOnGround = Boolean(te.onGround);

    if (ctx.targetShielding) this.opponentShieldUseCount += 1;
    if (ctx.targetRetreating && ctx.distance > 2.65 && ctx.distance < 4.5) {
      this.opponentBackoutCount += 1;
    }
    if (!te.onGround && (te.velocity?.y ?? 0) < -0.07 && ctx.targetRetreating) {
      this.opponentSCritCount += 1;
    }

    if (ctx.now - this.lastCounterCheckAt > 650) {
      this.lastCounterCheckAt = ctx.now;
      this.classifyOpponentStyle();
      this.updateDynamicAdaptation(ctx);
    }
  }

  classifyOpponentStyle() {
    if (this.opponentShieldUseCount >= 4) {
      this.opponentStyle = 'shield_turtle';
    } else if (this.opponentSCritCount >= 3) {
      this.opponentStyle = 'scritter';
    } else if (this.opponentNoKBCrits >= 3) {
      this.opponentStyle = 'nokb_brawler';
    } else if (this.opponentCritAttempts >= 3 && this.opponentConsecutiveCrits >= 2) {
      this.opponentStyle = 'crit_spammer';
    } else if (this.opponentBackoutCount >= 5) {
      this.opponentStyle = 'baiter';
    } else if (this.opponentSprintHits >= 4 && this.combat.consecutiveHitsTaken >= 2) {
      this.opponentStyle = 'combo_player';
    } else if (this.opponentAttackTimestamps.length >= 2) {
      this.opponentStyle = 'aggressive';
    } else {
      this.opponentStyle = 'unknown';
    }
  }

  updateDynamicAdaptation(ctx) {
    const balance = this.combat.recentTradeBalance || 0;
    const hardLosing = this.combat.consecutiveHitsTaken >= 3 || balance <= -3;
    const losing = this.combat.consecutiveHitsTaken >= 2 || balance <= -1;
    this.adaptationStage = hardLosing ? 2 : (losing || this.opponentStyle !== 'unknown' ? 1 : 0);

    switch (this.opponentStyle) {
      case 'crit_spammer':
        this.nudgeWeight('deflect', 0.08);
        this.nudgeWeight('sHoldDeflect', 0.08);
        this.nudgeWeight('pCrit', 0.06);
        this.nudgeWeight('dCritBackStab', 0.06);
        if (ctx.isHighPing) this.nudgeWeight('fallingSprintHit', 0.08);
        else this.nudgeWeight('backsweep', 0.08);
        this.adaptedCounter = 'deflect_into_dcrit';
        break;
      case 'scritter':
        this.nudgeWeight('lungeDCrit', 0.08);
        this.nudgeWeight('pCrit', 0.09);
        this.nudgeWeight('noKBCrit', 0.07);
        this.nudgeWeight('uppercut', 0.07);
        this.adaptedCounter = 'lunge_dcrit_crush';
        break;
      case 'nokb_brawler':
        this.nudgeWeight('sidesweep', 0.09);
        this.nudgeWeight('dCritBackStab', 0.08);
        this.nudgeWeight('sHoldDeflect', 0.07);
        this.nudgeWeight('deflect', 0.07);
        this.adaptedCounter = 'sidesweep_dcrit_backstab';
        break;
      case 'combo_player':
        this.nudgeWeight('deflect', 0.08);
        this.nudgeWeight('pickHit', 0.08);
        this.nudgeWeight('sidesweep', 0.07);
        this.nudgeWeight('lungeDCrit', 0.06);
        this.adaptedCounter = 'deflect_steal_combo';
        break;
      case 'baiter':
        this.nudgeWeight('fallingSprintHit', 0.09);
        this.nudgeWeight('followupSweep', 0.08);
        this.nudgeWeight('lungeDCrit', 0.07);
        this.adaptedCounter = 'lunge_falling_sprint_dcrit';
        break;
      case 'shield_turtle':
        this.nudgeWeight('dCritBackStab', 0.09);
        this.nudgeWeight('doubleCrit', 0.08);
        this.adaptedCounter = 'axe_flank_backstab';
        break;
      default:
        this.nudgeWeight('comboToCrit', 0.03);
        this.nudgeWeight('lungeDCrit', 0.03);
        this.adaptedCounter = 'combo_dcrit_mastery';
        break;
    }
  }

  markTargetShieldDisabled(durationMs = 5000) {
    this.targetShieldDisabledUntil = Date.now() + durationMs;
  }

  isTargetRetreating(botPos, targetEntity) {
    const vel = targetEntity?.velocity;
    const tPos = targetEntity?.position;
    if (!botPos || !tPos || !vel) return false;

    const toTargetX = tPos.x - botPos.x;
    const toTargetZ = tPos.z - botPos.z;
    const len = Math.hypot(toTargetX, toTargetZ);
    if (len < 0.01 || Math.hypot(vel.x, vel.z) < 0.05) return false;

    return (vel.x * toTargetX + vel.z * toTargetZ) / len > 0.08;
  }

  isTargetApproaching(botPos, targetEntity) {
    const vel = targetEntity?.velocity;
    const tPos = targetEntity?.position;
    if (!botPos || !tPos || !vel) return false;

    const toBotX = botPos.x - tPos.x;
    const toBotZ = botPos.z - tPos.z;
    const len = Math.hypot(toBotX, toBotZ);
    if (len < 0.01) return false;

    return (vel.x * toBotX + vel.z * toBotZ) / len > 0.08;
  }

  isTargetFacingAway(botPos, targetEntity) {
    if (!botPos || !targetEntity?.position || typeof targetEntity.yaw !== 'number') return false;
    const dx = botPos.x - targetEntity.position.x;
    const dz = botPos.z - targetEntity.position.z;
    const angleToBot = Math.atan2(-dx, -dz);
    return Math.abs(normalizeAngle(targetEntity.yaw - angleToBot)) > 1.35;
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
        this.targetWasUsingNonShield = false;
        this.targetEatingStartedAt = 0;
        this.recentDamageEvents = [];
      }
    }

    const now = ctx.now;
    const rawHp = ctx.targetEntity?.health;
    if (typeof rawHp === 'number') {
      if (rawHp < 20) {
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
    const sumTags = (tags) => {
      let wins = 0;
      let losses = 0;
      for (const tag of tags) {
        const s = this.techStats.get(tag);
        if (s) {
          wins += s.wins;
          losses += s.losses;
        }
      }
      const total = wins + losses;
      return { total, rate: total >= 2 ? wins / total : 0.5 };
    };

    const comboPerf = sumTags(['combo_sprint', 'sidesweep', 'pick_hit']);
    const critPerf = sumTags(['lunge_dcrit', 'dcrit_backstab', 'p_crit', 'nokb_crit', 'agro_crit_spam', 'uppercut']);

    let desiredComboHits = 3;
    let desiredCritChain = 1;

    if (this.opponentStyle === 'combo_player' || this.opponentStyle === 'nokb_brawler') {
      desiredComboHits = 3;
      desiredCritChain = 1;
    } else if (this.opponentStyle === 'scritter' || this.opponentStyle === 'baiter' || this.opponentStyle === 'shield_turtle') {
      desiredComboHits = 1;
      desiredCritChain = 2;
    }

    if (comboPerf.total >= 3 && critPerf.total >= 3) {
      if (comboPerf.rate > critPerf.rate + 0.14) {
        desiredComboHits = Math.min(4, desiredComboHits + 1);
      } else if (critPerf.rate > comboPerf.rate + 0.14) {
        desiredComboHits = 2;
        desiredCritChain = 2;
      }
    }

    // Hurt bot against healthy enemy -> stay disciplined with spacing combos before jumping!
    if ((this.bot.health ?? 20) <= 8 && effectiveTargetHp >= 14) {
      desiredComboHits = Math.max(3, desiredComboHits);
      desiredCritChain = 1;
    } else if (effectiveTargetHp <= 10 && (this.bot.health ?? 20) >= 13) {
      // Pressing a clear HP lead -> 2-hit combo into double crit finish!
      desiredComboHits = Math.min(desiredComboHits, 2);
      desiredCritChain = 2;
    }

    return { desiredComboHits, desiredCritChain };
  }

  async manageKitAndSurvival(ctx) {
    if (ctx.isBusy) return;

    const kit = this.bot.utils?.getKitProfile?.();
    if (!kit) return;

    const health = this.bot.health ?? 20;
    const now = ctx.now;

    if (now - this.lastOffhandCheckAt > 180) {
      this.lastOffhandCheckAt = now;
      const offHandName = this.bot.inventory?.slots?.[45]?.name || '';

      if (kit.hasTotem && health <= 10 && !offHandName.includes('totem')) {
        this.bot.utils.equipTotem().catch(() => {});
      } else if (kit.hasShield && health > 11 && offHandName !== 'shield' && !kit.hasTotem) {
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

      if (kit.hasPots && (health <= 10 || (health <= 13 && ctx.distance > 3.1))) {
        this.bot.utils.throwHealingPot({ silent: true }).catch(() => {});
        return;
      }

      const safeToEat = ctx.distance > 3.6 && this.combat.consecutiveHitsTaken === 0;
      if (kit.hasGaps && (health <= 8 || (ctx.vitality < 24 && safeToEat))) {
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
    const targetRetreating = this.isTargetRetreating(ctx.botPos, ctx.targetEntity);
    const targetApproaching = this.isTargetApproaching(ctx.botPos, ctx.targetEntity);
    const targetFacingAway = this.isTargetFacingAway(ctx.botPos, ctx.targetEntity);
    const botHp = this.bot.health ?? 20;
    const targetEatingOrUsing = Boolean(
      ctx.targetUsingNonShield || this.isTargetUsingNonShieldItem(ctx.targetEntity)
    );
    const { effectiveTargetHp, recentDamageBurst } = this.syncTargetHealthModel(ctx, targetEatingOrUsing);
    const targetHp = effectiveTargetHp;
    const hpLead = botHp - targetHp;
    const targetCornered = this.isTargetNearWall(ctx.botPos, ctx.targetEntity);

    const targetHorizSpeed = ctx.targetEntity?.velocity
      ? Math.hypot(ctx.targetEntity.velocity.x, ctx.targetEntity.velocity.z)
      : 0;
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

    const targetLowHp =
      targetHp <= 8.5 ||
      recentDamageBurst >= 13.5 ||
      (targetHp <= 11 && (targetRetreating || targetEatingOrUsing));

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

    // === 5-STATE SWORD STATE MACHINE + FLYOUT FREE-CRIT / 3-BLOCK TRANSITIONS ===
    const canInstantLethalTap =
      targetHp <= 3.5 &&
      ctx.botOnGround &&
      reach <= 2.95 &&
      !ctx.targetShielding;

    // 1. Check active FLYOUT_EXIT -> Free Crit Punish (if enemy whiffed/overextended) OR Space -> 3-Block / Engage
    if (this.flyoutUntil > now) {
      const enemyOverextendedOnFlyout =
        (opponentWhiffedRecently || enemyOnCooldown) &&
        reach <= 3.30 &&
        !ctx.recentlyHit;
      if (enemyOverextendedOnFlyout) {
        // FLYOUT FREE CRIT! Enemy whiffed chasing our flyout -> snap forward into D-Crit / P-Crit + 3-block combo!
        this.flyoutUntil = 0;
        this.deflectPunishUntil = Math.max(this.deflectPunishUntil, now + 700);
        deflectPunishActive = true;
        this.combat.pCritAvailable = true;
        this.combat.tradeCritsLanded = 0;
        this.combat.debugLog?.('EVENT', `FLYOUT FREE CRIT armed | enemyCd=${Math.round(enemyCooldownProgress * 100)}% dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)})`);
      } else if (
        ctx.distance >= 3.85 ||
        targetRetreating ||
        targetVulnerable ||
        canInstantLethalTap ||
        (now - this.flyoutStartedAt >= 260 && reach <= 3.12 && enemyOnCooldown)
      ) {
        this.flyoutUntil = 0;
        this.combat.tradeCritsLanded = 0;
      }
    } else if (
      this.swordState === 'FLYOUT_EXIT' &&
      ctx.distance < 3.85 &&
      ctx.distance > 3.1 &&
      ctx.cooldownProgress < 0.72 &&
      !targetRetreating &&
      !targetVulnerable &&
      !deflectPunishActive
    ) {
      // Brief cooldown/sprint sync (<=320ms) after FLYOUT_EXIT before snapping forward into 3-block
      this.spacingResetUntil = Math.max(this.spacingResetUntil, now + 320);
    }

    // 2. Exit SPACING_RESET immediately once spaced, cooldown is near ready, or opening appears
    if (this.spacingResetUntil > now) {
      if (
        ctx.distance >= 3.85 ||
        ctx.cooldownProgress >= 0.72 ||
        targetRetreating ||
        targetVulnerable ||
        opponentWhiffedRecently ||
        enemyOnCooldown ||
        opponentJumpingEarly
      ) {
        this.spacingResetUntil = 0;
        this.combat.tradeCritsLanded = 0;
      }
    }

    // 3. Arm compact FLYOUT_EXIT (<=480ms) ONLY after >=2 trade crits OR heavy combo pressure (>=3 hits taken)
    if (
      this.flyoutUntil <= now &&
      !targetRetreating &&
      !targetRetreatingInReach &&
      !targetVulnerable &&
      !canInstantLethalTap &&
      !crowd.isSurrounded &&
      ctx.distance < 3.85 &&
      now - this.flyoutStartedAt > 1800 &&
      (tradeCritsLanded >= 2 || (this.combat.consecutiveHitsTaken >= 3 && reach <= 3.15))
    ) {
      this.flyoutStartedAt = now;
      this.flyoutUntil = now + 480;
      this.combat.tradeCritsLanded = 0;
    }

    let swordState = 'ENGAGE_NEUTRAL';
    if (this.flyoutUntil > now && !targetRetreating && !targetVulnerable) {
      swordState = 'FLYOUT_EXIT';
    } else if (this.spacingResetUntil > now && ctx.distance < 3.85 && !targetRetreating && !targetVulnerable) {
      swordState = 'SPACING_RESET';
    } else if (
      this.combat.consecutiveHitsLanded >= 1 ||
      hitOutOfRangeRebound ||
      deflectPunishActive
    ) {
      swordState = 'COMBO_HOLD';
    } else if (
      ctx.inJumpResetArc ||
      (now - this.combat.lastHurtAt < 550 && reach <= 3.02 && !hitOutOfRangeRebound) ||
      (reach <= 3.00 &&
        targetApproaching &&
        ctx.targetAimingAtMe &&
        enemyCooldownProgress >= 0.85 &&
        !opponentJumpingEarly &&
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

    // Genuine crit openings only (never jump-crit blindly right after taking a hit when Jump Reset / Sprint Counter is better)
    const safeToJumpCrit =
      (enemyOnCooldown && now - this.combat.lastHurtAt > 500) ||
      opponentWhiffedRecently ||
      deflectPunishActive ||
      (kbWindowActive && this.combat.consecutiveHitsLanded >= desiredComboHits) ||
      targetVulnerable ||
      targetFacingAway;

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
    let useWeakHit = false;
    let useSTapDeflect = false;
    let useSHoldDeflect = false;
    let useTurnback = false;
    let useStrafe = false;
    let useInsaneSpacing = false;
    let useMaxComboSpacing = false;
    let delaySprintHit = false;
    let usePrussoHitSelect = false;
    let preferSTapReset = false;
    let useFallingCritEntry = false;
    let allowEarlyEscaperPickHit = false;
    let actionTag = 'combo_sprint';

    const sprintResetStyle =
      ctx.distance <= 2.45 && this.opponentStyle !== 'scritter'
        ? 'wTap'
        : w.comboToCrit >= 0.78
          ? 'wTap'
          : 'pausingWTap';

    if (this.combat.isBreakingShield || (ctx.targetShielding && kit.hasAxe && !shieldDisabled)) {
      mode = 'shieldBreak';
      useStrafe = ctx.distance <= 2.65;
      actionTag = 'shield_break';
    } else if (swordState === 'FLYOUT_EXIT' || swordState === 'SPACING_RESET') {
      mode = 'deflect';
      useStraightLine = false;
      useStrafe = false;
      actionTag = swordState === 'FLYOUT_EXIT' ? 'flyout_exit' : 'spacing_reset';
    } else if (
      // FULL AGRO CRIT SPAM + RETREAT CRIT-OUT:
      // Eating/Pot/Bow, Cobweb, Still, Wall-Pinned, Low-HP Push, Running Target, OR Retreating Target in Crit Reach!
      (
        targetEatingOrUsing ||
        ctx.targetInCobweb ||
        this.targetStillTicks >= 8 ||
        (targetCornered && ctx.distance <= 3.05) ||
        (targetLowHp && !canInstantLethalTap && ctx.distance <= 4.6) ||
        (targetActivelyRunning && ctx.distance <= 4.5 && !canInstantLethalTap) ||
        (targetRetreatingInReach && !canInstantLethalTap)
      ) &&
      !crowd.isSurrounded &&
      !(targetApproaching && hasFullMomentum && !targetLowHp && !targetEatingOrUsing && !targetCornered && this.combat.consecutiveHitsLanded === 0)
    ) {
      const chasing = targetActivelyRunning || (targetRetreating && ctx.distance > 2.85);
      mode = ctx.distance <= 3.55 || chasing ? 'doubleCrit' : 'approach';
      useAgroCritSpam = true;
      useCritChase = chasing;
      useCritSpam = true;
      useLungeDCrit = ctx.distance <= 3.85 && !ctx.isStrafing;
      useNoKBCrit = targetCornered || (!chasing && !targetRetreatingInReach && ctx.targetAimingAtMe && enemyReadyToSwing);
      useDCritBackStab = targetFacingAway || (!chasing && ctx.distance <= 2.25);
      useStraightLine = true;
      useStrafe = targetEatingOrUsing && !chasing && !targetRetreatingInReach && !useLungeDCrit && ctx.distance <= 2.35;
      useLunge = chasing && hasFullMomentum && ctx.distance > 4.25 && ctx.distance <= 6.2;
      allowEarlyEscaperPickHit =
        swordState === 'COMBO_HOLD' &&
        targetRetreating &&
        ctx.botOnGround &&
        reach >= 2.35 &&
        reach <= 2.98 &&
        !targetLowHp;
      actionTag =
        targetRetreatingInReach && !targetActivelyRunning && !targetLowHp && !targetEatingOrUsing && !targetCornered
          ? 'retreat_crit_out'
          : chasing
            ? 'crit_chase'
            : 'agro_crit_spam';
    } else if (canInstantLethalTap) {
      // Instant 1-tap grounded finish with zero jump delay when target is <= 3.5 HP in reach
      mode = 'combo';
      useStraightLine = true;
      actionTag = 'combo_sprint';
    } else if (
      // PILLAR 2A: D-CRIT BACKSTAB — opponent genuinely turned, deflected, or mid-chain whiff punish!
      this.combat.hasTechnique('doubleCrit') &&
      reach <= 3.15 &&
      dCritChainCount < desiredCritChain &&
      (
        targetFacingAway ||
        deflectPunishActive ||
        (!hitOutOfRangeRebound &&
          this.combat.doubleCritReady &&
          now - this.combat.lastHurtAt > 500 &&
          ctx.groundedTicks >= 3 &&
          (opponentWhiffedRecently || !ctx.targetAimingAtMe))
      )
    ) {
      mode = 'doubleCrit';
      useDCritBackStab = true;
      useLungeDCrit = reach > 1.75;
      useSprintCrit = reach >= 2.05;
      useCritSpam = true;
      useStraightLine = true;
      // Occasional tight shoulder-clip strafe ONLY when already close (<= 2.00) and off swing cooldown
      useStrafe = !targetFacingAway && reach <= 2.00 && ctx.cooldownProgress < 0.78;
      actionTag = 'dcrit_backstab';
    } else if (targetVulnerable || shieldDisabled) {
      mode = reach <= 3.15 ? 'doubleCrit' : 'approach';
      useAgroCritSpam = targetLowHp || targetEatingOrUsing || ctx.targetInCobweb;
      useCritChase = targetRetreating && reach > 2.65;
      useLungeDCrit = reach <= 3.25;
      useCritSpam = reach <= 3.15;
      useNoKBCrit = !safeToJumpCrit && reach <= 2.45;
      useSprintCrit = reach >= 2.05 && reach <= 3.05;
      useStraightLine = true;
      actionTag = useAgroCritSpam ? 'agro_crit_spam' : 'lunge_dcrit';
    } else if (this.opponentStyle === 'scritter' && ctx.distance <= 4.3) {
      // Crush scritters: lunge into them, P-Crit / D-Crit Backstab when they turn/S-crit!
      mode = reach <= 2.98 ? 'doubleCrit' : 'approach';
      usePCrit = this.combat.pCritAvailable && reach <= 2.85;
      useLungeDCrit = !usePCrit && reach <= 3.10;
      useNoKBCrit = !usePCrit && reach <= 2.65;
      useUppercut = ctx.targetRising && reach <= 2.95;
      useFallingSprintHit = !ctx.botOnGround && ctx.targetAirborne && w.fallingSprintHit >= 0.65;
      useStraightLine = true;
      useStrafe = reach <= 1.85 && ctx.cooldownProgress < 0.75 && ctx.targetAimingAtMe;
      actionTag = usePCrit ? 'p_crit' : 'lunge_dcrit';
    } else if (
      // ENGAGE_NEUTRAL Condition A (Opponent jumps early at ~2.98-4.10 AABB reach):
      // Stay grounded on 3-block / Crit Deflection until they enter 2.98 AABB reach -> transition into COMBO_HOLD!
      opponentJumpingEarly &&
      !hitOutOfRangeRebound &&
      !targetLowHp &&
      !targetActivelyRunning &&
      !deflectPunishActive
    ) {
      mode = 'combo';
      useStraightLine = true;
      useStrafe = false;
      if (reach >= 2.96 && reach <= 3.38 && now >= this.combat.threeBlockerUntil && now - this.lastThreeBlockerArmAt > 1200) {
        useThreeBlocker = true;
        this.lastThreeBlockerArmAt = now;
      }
      actionTag = 'crit_deflection';
    } else if (
      // HT2 THREE-BLOCKER: Pure straight-line spacing at 2.96-3.38 AABB reach perimeter -> instant swing as soon as <=2.98!
      this.combat.hasTechnique('threeBlocker') &&
      !ctx.inJumpResetArc &&
      swordState !== 'TRADE_EXCHANGE' &&
      !hitOutOfRangeRebound &&
      !targetLowHp &&
      !targetActivelyRunning &&
      !deflectPunishActive &&
      !enemyOnCooldown &&
      !opponentWhiffedRecently &&
      this.combat.consecutiveHitsLanded === 0 &&
      reach >= 2.96 &&
      reach <= 3.38 &&
      (now < this.combat.threeBlockerUntil ||
        ((targetApproaching || ctx.targetAirborne) && now - this.lastThreeBlockerArmAt > 1200))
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
      // SWORD GAMESENSE — HIT-OUT-OF-RANGE REBOUND: knocked >2.90 away -> straight-line grounded entry into S-tap/W-tap combo!
      hitOutOfRangeRebound &&
      !ctx.inJumpResetArc &&
      !deflectPunishActive &&
      !targetEatingOrUsing &&
      !targetLowHp &&
      !targetFacingAway &&
      !shieldDisabled &&
      !crowd.isSurrounded &&
      ctx.distance <= 4.6
    ) {
      mode = reach > 3.05 ? 'approach' : 'combo';
      useInsaneSpacing = true;
      useMaxComboSpacing = true;
      preferSTapReset = reach <= 2.70;
      usePickHit =
        this.combat.consecutiveHitsLanded === 0 &&
        targetHasMomentum &&
        reach >= 2.40 &&
        reach <= 2.98;
      allowEarlyEscaperPickHit =
        this.combat.consecutiveHitsLanded >= 1 &&
        targetRetreating &&
        reach >= 2.35 &&
        reach <= 2.98;
      useStrafe =
        this.combat.consecutiveHitsLanded >= 1 &&
        reach <= 1.85 &&
        ctx.cooldownProgress < 0.72 &&
        ctx.targetAimingAtMe &&
        enemyReadyToSwing;
      useStraightLine = !useStrafe;
      useSidesweep = useStrafe && w.sidesweep >= 0.65 && reach <= 1.85;
      useFollowupSweep = false;
      delaySprintHit = false;
      actionTag = 'rebound_stap_combo';
    } else if (reach > 3.05) {
      // STATE 2 (ENGAGE_NEUTRAL): Pure straight-line W+Sprint approach for full 3-block & lunge momentum!
      mode = 'approach';
      useStraightLine = true;
      useStrafe = false;
      useFallingCritEntry =
        swordState === 'ENGAGE_NEUTRAL' &&
        hasFullMomentum &&
        !targetApproaching &&
        !opponentJumpingEarly &&
        ctx.distance >= 4.35 &&
        ctx.distance <= 5.6 &&
        ctx.cooldownProgress >= 0.35 &&
        w.critAggro >= 0.72;
      useLunge = !useFallingCritEntry && hasFullMomentum && ctx.distance > 4.4 && ctx.distance <= 6.4;

      if (
        this.combat.hasTechnique('doubleJump') &&
        hasFullMomentum &&
        this.opponentStyle === 'baiter' &&
        ctx.distance >= 4.4 &&
        ctx.distance <= 5.8 &&
        now - this.lastDoubleJumpArmAt > 3500
      ) {
        useDoubleJump = true;
        this.lastDoubleJumpArmAt = now;
      }
      actionTag = useFallingCritEntry ? 'falling_crit_entry' : 'combo_sprint';
    } else if (
      // Prusso Hit-Select (air-to-air: let them hit first, slam falling 1.5x crit!)
      !ctx.botOnGround &&
      ctx.targetAirborne &&
      ctx.botVelY > -0.22 &&
      !ctx.recentlyHit &&
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      ctx.distance <= 3.1 &&
      !crowd.isOutnumbered
    ) {
      mode = 'crit';
      usePrussoHitSelect = true;
      useNoKBCrit = true;
      useStraightLine = true;
      actionTag = 'nokb_crit';
    } else if (
      now < this.combat.hitSelectUntil &&
      now - this.combat.lastHurtAt < 220 &&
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
      usePickHit = ctx.now - this.combat.lastHurtAt < 450 || targetHasMomentum;
      useFollowupSweep = this.combat.hasTechnique('punishSweep') && reach <= 2.35;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'pick_hit';
    } else if (
      // PILLAR 1: DEFLECTIONS — stay straight-line above 2.05 reach; only occasional close-range deflect strafe when cooldown < 0.78!
      this.combat.consecutiveHitsLanded === 0 &&
      !ctx.inJumpResetArc &&
      (ctx.targetFalling ||
        (this.combat.consecutiveHitsTaken >= 1 && targetHasMomentum && w.deflect >= 0.72)) &&
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      reach <= 2.98 &&
      !deflectPunishActive
    ) {
      if (
        w.sHoldDeflect >= 0.52 &&
        ctx.botOnGround &&
        reach >= 1.95 &&
        reach <= 2.75 &&
        now - this.lastSHoldDeflectArmAt > 850
      ) {
        mode = 'deflect';
        useSHoldDeflect = true;
        this.lastSHoldDeflectArmAt = now;
        useStrafe = reach <= 2.00 && ctx.cooldownProgress < 0.78;
        useStraightLine = !useStrafe;
        this.deflectAttempts += 1;
        actionTag = 's_hold_deflect';
      } else if (ctx.targetAirborne && (isHighPing || w.fallingSprintHit >= w.backsweep)) {
        mode = 'deflect';
        useFallingSprintHit = true;
        usePickHit = targetHasMomentum;
        useStrafe = reach <= 2.00 && ctx.cooldownProgress < 0.78;
        useStraightLine = !useStrafe;
        actionTag = 'falling_sprint';
      } else {
        mode = 'deflect';
        useBacksweep = true;
        useSTapDeflect = reach <= 2.00;
        useStrafe = reach <= 1.95 && ctx.cooldownProgress < 0.78;
        useStraightLine = !useStrafe;
        actionTag = 'backsweep';
      }
    } else if (
      ctx.inJumpResetArc &&
      reach <= 3.02
    ) {
      // Active Jump Reset Arc: if cooldown will peak in fall (>= 0.70), ride directly into Falling P-Crit;
      // otherwise drive full straight-line sprint through KB cancel to land an immediate Sprint Counter-Hit!
      if (ctx.cooldownProgress >= 0.70) {
        mode = 'crit';
        usePCrit = true;
        useNoKBCrit = true;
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
      // Instant P-Crit Punish off deflecting or fresh KB lift!
      this.combat.hasTechnique('pCrit') &&
      (this.combat.pCritAvailable || deflectPunishActive) &&
      w.pCrit >= 0.45 &&
      reach <= 2.95 &&
      ctx.botOnGround &&
      (now - this.combat.lastHurtAt < 650 || deflectPunishActive)
    ) {
      mode = 'doubleCrit';
      usePCrit = true;
      useLungeDCrit = deflectPunishActive && !ctx.isStrafing;
      useDCritBackStab = deflectPunishActive && reach <= 2.05;
      useNoKBCrit = ctx.targetAimingAtMe && !deflectPunishActive;
      useStraightLine = !useDCritBackStab || reach > 1.95;
      useStrafe = (useDCritBackStab && reach <= 1.95 && ctx.cooldownProgress < 0.78);
      actionTag = deflectPunishActive ? 'deflect_punish' : 'p_crit';
    } else if (this.combat.reverseDeflectWindow && this.combat.hasTechnique('reverseDeflect')) {
      // Reverse Deflection: occasional tight close-range snap-strafe off swing cooldown -> steals next hit into straight-line combo!
      mode = 'deflect';
      useSTapDeflect = reach <= 1.95;
      useSidesweep = w.sidesweep >= 0.55 && reach <= 1.95;
      useStrafe = reach <= 2.00 && ctx.cooldownProgress < 0.78;
      useStraightLine = !useStrafe;
      actionTag = useSidesweep ? 'sidesweep' : 'deflect_punish';
    } else if (
      ctx.targetRising &&
      reach <= 2.98 &&
      (this.combat.consecutiveHitsLanded === 0 || this.combat.consecutiveHitsLanded >= desiredComboHits)
    ) {
      // Opponent popped up cleanly outside mid-combo (or ready for combo-finisher Uppercut / Lunge D-Crit)!
      if (
        this.combat.hasTechnique('uppercut') &&
        w.uppercut >= 0.50 &&
        ctx.botOnGround &&
        dCritChainCount < desiredCritChain &&
        (hasFullMomentum || this.combat.consecutiveHitsLanded >= desiredComboHits || safeToJumpCrit)
      ) {
        mode = 'crit';
        useUppercut = true;
        useNoKBCrit = true;
        useLungeDCrit = hasFullMomentum && !ctx.isStrafing;
        useStraightLine = true;
        useStrafe = false;
        actionTag = 'uppercut';
      } else {
        mode = 'combo';
        useStraightLine = true;
        useStrafe = false;
        useInsaneSpacing = true;
        useMaxComboSpacing = true;
        actionTag = 'combo_sprint';
      }
    } else if (this.combat.consecutiveHitsTaken >= 2 && !ctx.holdingCombo && reach <= 2.85) {
      // Getting comboed: drive straight-line Pick-Hit / Turnback at 2.00-2.85; ONLY micro-strafe if stuck inside <= 1.95!
      mode = 'deflect';
      if (this.combat.hasTechnique('turnback') && reach <= 2.10 && now - this.lastTurnbackArmAt > 800) {
        useTurnback = true;
        this.lastTurnbackArmAt = now;
      }
      useSidesweep = reach <= 1.95 && ctx.cooldownProgress < 0.78;
      useSTapDeflect = !useTurnback && reach <= 2.00;
      usePickHit = targetApproaching && reach <= 2.85;
      useCrouchDodge = this.opponentStyle === 'crit_spammer' && botHp <= 10;
      useStrafe = useSidesweep;
      useStraightLine = !useStrafe;
      actionTag = useSidesweep ? 'sidesweep' : 'pick_hit';
    } else if (this.combat.consecutiveHitsLanded >= 1 && !ctx.recentlyHit) {
      // PILLAR 2B & PILLAR 3: KYLAZ 3-BLOCK COMBO HOLD -> LUNGE D-CRIT / BACKSTAB AFTER DESIRED COMBO HITS!
      const readyToLungeDCrit =
        !lostMomentum &&
        !ctx.isStrafing &&
        dCritChainCount < desiredCritChain &&
        reach <= 3.12 &&
        !ctx.targetRising &&
        (
          this.combat.consecutiveHitsLanded >= desiredComboHits ||
          deflectPunishActive ||
          targetVulnerable ||
          targetFacingAway ||
          targetBackingInCombo
        );

      if (readyToLungeDCrit) {
        // Lunge straight-line into them during our combo to chain a D-Crit (only strafe-clip on close Backstab!)
        mode = 'doubleCrit';
        useLungeDCrit = true;
        useDCritBackStab = w.dCritBackStab >= 0.70 && (this.combat.doubleCritReady || reach <= 2.15);
        useNoKBCrit = ctx.targetAimingAtMe && enemyReadyToSwing && w.noKBCrit >= 0.55 && !useDCritBackStab;
        useCritSpam = true;
        useSprintCrit = !useNoKBCrit && reach >= 2.05;
        useHopCrit = (this.opponentJumpResetDetected || targetRetreating) && reach >= 2.30 && reach <= 2.98;
        useStraightLine = !useDCritBackStab || reach > 2.15;
        useStrafe = useDCritBackStab && reach <= 2.00;
        actionTag = useDCritBackStab ? 'dcrit_backstab' : 'lunge_dcrit';
      } else {
        // Relentless Straight-Line 3-Block Edge Juggling (no premature strafing or targetFalling freeze!)
        mode = 'combo';
        useInsaneSpacing = true;
        useMaxComboSpacing = true;
        preferSTapReset = this.combat.consecutiveHitsLanded >= 1 && reach <= 2.35 && !ctx.targetRetreating;
        allowEarlyEscaperPickHit =
          this.combat.consecutiveHitsLanded >= 1 &&
          targetRetreating &&
          reach >= 2.35 &&
          reach <= 2.98 &&
          !targetLowHp;
        useFollowupSweep = false;
        useSidesweep =
          w.sidesweep >= 0.74 &&
          reach <= 1.95 &&
          ctx.targetAimingAtMe &&
          enemyReadyToSwing;
        usePickHit = targetHasMomentum && !winningTrade && reach >= 2.25 && w.pickHit >= 0.58;
        useStrafe = useSidesweep;
        useStraightLine = !useStrafe;
        // Only hold delayed hit right above floor if enemy attempted a Jump Reset inside close range
        delaySprintHit =
          this.combat.hasTechnique('delayedSprintHit') &&
          this.opponentJumpResetDetected &&
          ctx.cooldownProgress >= 0.85 &&
          !ctx.targetOnGround &&
          reach <= 2.45 &&
          (ctx.targetPos && ctx.botPos ? ctx.targetPos.y - ctx.botPos.y : 0) <= 0.45;
        actionTag = useSidesweep ? 'sidesweep' : 'combo_sprint';
      }
    } else if (
      // Neutral / Opening Crit or Lunge D-Crit ONLY on genuine openings or after landing sprint combo hits
      this.combat.hasTechnique('wReleaseCrit') &&
      !hitOutOfRangeRebound &&
      reach <= 2.98 &&
      !ctx.targetRising &&
      dCritChainCount < desiredCritChain &&
      (
        safeToJumpCrit ||
        deflectPunishActive ||
        this.combat.sprintHitsSinceCrit >= desiredComboHits ||
        kit.primaryType === 'axe'
      )
    ) {
      mode = 'doubleCrit';
      useLungeDCrit = !ctx.isStrafing && (safeToJumpCrit || deflectPunishActive || this.combat.sprintHitsSinceCrit >= desiredComboHits || w.lungeDCrit >= 0.75);
      useNoKBCrit = !safeToJumpCrit && ctx.targetAimingAtMe && enemyReadyToSwing;
      useCritSpam = true;
      useSprintCrit = !useNoKBCrit && ctx.distance >= 2.25;
      useStraightLine = true;
      useStrafe = false;
      actionTag = useLungeDCrit ? 'lunge_dcrit' : 'nokb_crit';
    } else if (
      // Contested close range: stay 100% straight-line at 1.95-2.98 for Pick-Hit / counter; only occasional close-range sidesweep!
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      reach <= 2.85 &&
      (this.combat.consecutiveHitsTaken >= 1 ||
        ((this.opponentStyle === 'crit_spammer' || this.opponentStyle === 'combo_player') && targetHasMomentum))
    ) {
      if (reach <= 1.90 && ctx.cooldownProgress < 0.75 && w.sidesweep >= w.pickHit) {
        mode = 'combo';
        useSidesweep = true;
        useStrafe = true;
        useStraightLine = false;
        actionTag = 'sidesweep';
      } else {
        mode = reach <= 2.00 && !targetHasMomentum ? 'deflect' : 'combo';
        usePickHit = targetHasMomentum && reach <= 2.85;
        useSTapDeflect = !usePickHit && reach <= 2.00;
        useCrouchDodge = ctx.targetFalling && botHp <= 9;
        useStrafe = false;
        useStraightLine = true;
        actionTag = usePickHit ? 'pick_hit' : 'combo_sprint';
      }
    } else {
      // Edge-Spacing Sprint Opener: pure straight-line W+Sprint for full closing & KB momentum;
      // occasional micro-strafe ONLY when already inside close range (<= 1.85) off swing cooldown!
      mode = 'combo';
      useInsaneSpacing = true;
      usePickHit = targetHasMomentum && (this.combat.recentTradeBalance || 0) <= 0 && reach <= 2.80 && w.pickHit >= 0.60;
      useSidesweep =
        reach <= 1.80 &&
        ctx.cooldownProgress < 0.72 &&
        ctx.targetAimingAtMe &&
        w.sidesweep >= 0.72;
      useStrafe = useSidesweep;
      useStraightLine = !useStrafe;
      actionTag = useSidesweep ? 'sidesweep' : 'combo_sprint';
    }

    if (crowd.secondaryThreats.some((t) => t.distance <= 3.8)) {
      useStrafe = true;
      useStraightLine = false;
      useSidesweep = reach <= 2.35;
    }

    // Strict Straight-Line Priority & Momentum Protection:
    // Never allow strafing when > 2.05 reach, when swing is nearly ready (>= 0.80), in 3-blockers, or in active combo juggles!
    const singleTargetOnly = !crowd.isOutnumbered && !crowd.secondaryThreats.some((t) => t.distance <= 3.8);
    if (
      singleTargetOnly &&
      useStrafe &&
      (reach > 2.05 ||
        ctx.cooldownProgress >= 0.80 ||
        mode === 'approach' ||
        actionTag === 'three_blocker' ||
        actionTag === 'crit_deflection' ||
        ctx.inJumpResetArc ||
        (swordState === 'COMBO_HOLD' && !useDCritBackStab && reach > 1.85))
    ) {
      useStrafe = false;
      useSidesweep = false;
      useStraightLine = true;
    }

    // Strict Momentum Guard: strafing breaks forward momentum, so NEVER trigger Lunges or Double-Jumps while strafing!
    if (useStrafe || ctx.isStrafing || !hasFullMomentum) {
      useLunge = false;
      useDoubleJump = false;
    }

    if (
      this.combat.hasTechnique('crouchDodge') &&
      botHp <= 8 &&
      ctx.distance <= 2.65 &&
      ctx.targetFalling &&
      ctx.targetAimingAtMe
    ) {
      useCrouchDodge = true;
    }

    const heightDiff = ctx.targetPos && ctx.botPos ? ctx.targetPos.y - ctx.botPos.y : 0;
    const goldenRuleHoldSprintHit =
      ctx.targetFalling &&
      heightDiff > 0.15 &&
      heightDiff <= 0.45 &&
      reach < 2.15 &&
      mode !== 'crit' &&
      mode !== 'doubleCrit' &&
      !usePickHit &&
      !useWeakHit &&
      !useFallingSprintHit &&
      this.combat.consecutiveHitsLanded === 0;

    // Agro Lunge ONLY on large retreating chase gaps (> 4.35 blocks) — never bunny-hop at 3.1-4.3 blocks!
    if (
      !useLunge &&
      !useStrafe &&
      ctx.botOnGround &&
      hasFullMomentum &&
      ctx.distance > 4.35 &&
      ctx.distance <= 6.4 &&
      (targetRetreating || ctx.distance > 4.8) &&
      ctx.cooldownProgress < 0.85 &&
      !ctx.targetFalling
    ) {
      useLunge = true;
      useStraightLine = true;
    }

    // Pro Balanced Hit Timing Layer:
    // 1. Fast Sword Hitting (>=98% charge, zero weak hits) on active combos, juggles, lethal finishes & chases!
    const preferFastAttack =
      !useAgroCritSpam &&
      ctx.botOnGround &&
      !useFallingSprintHit &&
      mode !== 'crit' &&
      mode !== 'doubleCrit' &&
      (targetHp <= 5 ||
        (targetActivelyRunning && reach >= 2.50 && reach <= 2.98) ||
        (this.combat.consecutiveHitsLanded >= 1 && reach >= 2.30));

    // 2. Wait Cooldown Out (99% = 100% quadratic charge 0.2 + 0.8 * c^2) for maximum burst damage on crits & punishes
    const preferFullChargeBurst =
      useAgroCritSpam ||
      deflectPunishActive ||
      targetVulnerable ||
      targetFacingAway ||
      useDCritBackStab ||
      usePCrit ||
      useUppercut ||
      (ctx.isFallingForCrit && ctx.fallDistanceEst >= 1.55);

    // 3. Tight Off-Beat Crit Mixup (65-105ms) ONLY after >=3 consecutive crits so aggression stays high
    const useOffBeatCrit =
      !useAgroCritSpam &&
      (mode === 'crit' || mode === 'doubleCrit') &&
      ctx.botOnGround &&
      !deflectPunishActive &&
      !targetVulnerable &&
      !targetActivelyRunning &&
      reach <= 2.85 &&
      (this.consecutiveFastCrits >= 3 ||
        ((this.opponentStyle === 'crit_spammer' || this.opponentStyle === 'combo_player') &&
          !winningTrade &&
          ctx.targetAimingAtMe &&
          enemyReadyToSwing));
    const offBeatDelayMs = 65 + ((this.botIndex * 17 + Math.floor(Math.random() * 35)) % 45);
    if (useOffBeatCrit && (!useLungeDCrit || useDCritBackStab) && reach <= 1.95 && ctx.cooldownProgress < 0.78) {
      useStrafe = true;
    }

    // 4. Knockback Control: ultra-brief (<55ms) floor sync ONLY when falling opponent is right above floor (<=0.35 blocks)
    const holdForRisingKB =
      !useAgroCritSpam &&
      mode === 'combo' &&
      ctx.botOnGround &&
      !ctx.targetOnGround &&
      ctx.targetFalling &&
      ctx.targetVelY < -0.22 &&
      heightDiff <= 0.35 &&
      !targetActivelyRunning &&
      !useFallingSprintHit &&
      targetHp > 5 &&
      reach <= 2.65;

    // 5. Preserve Momentum: only delay jumping into a crit if opponent is right on top & about to hit us mid-rise
    const stayGroundedForTrade =
      !useAgroCritSpam &&
      (mode === 'crit' || mode === 'doubleCrit') &&
      ctx.botOnGround &&
      !winningTrade &&
      !safeToJumpCrit &&
      !deflectPunishActive &&
      !useNoKBCrit &&
      !usePCrit &&
      !useDCritBackStab &&
      !targetVulnerable &&
      enemyReadyToSwing &&
      ctx.targetAimingAtMe &&
      reach <= 2.25;
    if (stayGroundedForTrade && reach <= 1.90 && ctx.cooldownProgress < 0.75) {
      useStrafe = true;
    }

    const isGoodCritAgro = Boolean(
      useAgroCritSpam ||
      useCritChase ||
      targetRetreatingInReach ||
      targetVulnerable ||
      targetFacingAway ||
      deflectPunishActive ||
      useLungeDCrit ||
      useDCritBackStab ||
      usePCrit ||
      useUppercut ||
      ctx.isFallingForCrit ||
      mode === 'crit' ||
      mode === 'doubleCrit'
    );
    // Keep airborne combo juggling continuous without targetFalling freeze (floor sync handles landing edge cleanly!)
    const waitForGroundedOrRising = false;

    this.lastActionTag = actionTag;

    const sweetSpotMin = useInsaneSpacing || mode === 'combo' ? 2.62 : 2.15;
    const sweetSpotMax = useInsaneSpacing || mode === 'combo' ? 2.96 : 2.82;

    return {
      kit,
      swordState,
      adaptationStage: this.adaptationStage,
      adaptedCounter: this.adaptedCounter,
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
      deflectPunishActive,
      winningTrade,
      hasFullMomentum,
      lostMomentum,
      targetHasMomentum,
      targetMomentumBroken,
      preferFastAttack,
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
      useWeakHit,
      useSTapDeflect,
      useSHoldDeflect,
      useTurnback,
      useStrafe,
      useInsaneSpacing,
      useMaxComboSpacing,
      delaySprintHit,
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
      targetRetreating,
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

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
    const dist = botPos.distanceTo(targetEntity.position);
    if (dist < 1.35) return false;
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
    if (typeof rawHp === 'number' && rawHp < 20) {
      this.targetEstimatedHp = rawHp;
    } else if (this.targetEstimatedHp <= 3.0 && recentDamageBurst >= 24) {
      // Opponent survived >24 est dmg without dropping below 20 reported HP (absorption/pots/server hides HP)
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

    let desiredComboHits = 2;
    let desiredCritChain = 1;

    if (this.opponentStyle === 'combo_player' || this.opponentStyle === 'nokb_brawler') {
      desiredComboHits = 2;
      desiredCritChain = 1;
    } else if (this.opponentStyle === 'crit_spammer') {
      desiredComboHits = 2;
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

    // === 4-STATE HT1 SWORD STATE MACHINE (with Crisp Anti-Stall Flyout Trade Reset) ===
    this.spacingResetUntil = 0;

    // Arm crisp Flyout ONLY when trapped in a losing combo or right after a counter-hit with broken momentum & low HP
    const canArmFlyout =
      now - this.flyoutStartedAt >= 1350 &&
      !targetRetreating &&
      !targetFacingAway &&
      !targetLowHp &&
      !ctx.targetInCobweb &&
      !crowd.isOutnumbered &&
      reach <= 2.75 &&
      (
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
          reach <= 2.40)
      );

    if (canArmFlyout) {
      this.flyoutStartedAt = now;
      this.flyoutUntil = now + 240;
    }

    if (
      now < this.flyoutUntil &&
      (reach >= 3.28 || targetRetreating || targetFacingAway || targetLowHp || ctx.cooldownProgress >= 0.88)
    ) {
      this.flyoutUntil = 0;
    }

    const inFlyout = now < this.flyoutUntil;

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

    const canInstantLethalTap =
      targetHp <= 3.5 &&
      ctx.botOnGround &&
      reach <= 2.95 &&
      !ctx.targetShielding;

    // Genuine crit openings: opponent eating/potting, cobwebbed, turned, whiffed, on cooldown,
    // deflect-punishing, or knocked out of combo while off-cooldown / backing!
    const safeToJumpCrit =
      targetEatingOrUsing ||
      ctx.targetInCobweb ||
      targetFacingAway ||
      (opponentWhiffedRecently && enemyOnCooldown) ||
      (deflectPunishActive && enemyOnCooldown) ||
      (targetVulnerable && (enemyOnCooldown || !ctx.targetAimingAtMe)) ||
      (kbWindowActive &&
        this.combat.consecutiveHitsLanded >= desiredComboHits &&
        (enemyOnCooldown || !ctx.targetAimingAtMe || targetBackingInCombo || (ctx.targetRising && enemyCooldownProgress < 0.86)));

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
    let usePrussoHitSelect = false;
    let preferSTapReset = reach <= 2.45 && !targetRetreating && !targetFacingAway;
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
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'shield_break';
    } else if (swordState === 'FLYOUT_EXIT') {
      mode = 'flyout';
      useStraightLine = false;
      useStrafe = false;
      actionTag = 'flyout_exit';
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
      // Fast Agro Crit Spam & Punish: eat/pot/bow, cobweb, still, cornered (safe), low-HP push, or turned away
      (
        targetEatingOrUsing ||
        ctx.targetInCobweb ||
        this.targetStillTicks >= 8 ||
        targetFacingAway ||
        (targetCornered && ctx.distance <= 3.15 && (!ctx.targetAimingAtMe || enemyOnCooldown || winningTrade)) ||
        (targetLowHp &&
          !canInstantLethalTap &&
          (ctx.distance >= 1.85 || !ctx.botOnGround) &&
          ctx.distance <= 4.1 &&
          (this.combat.consecutiveHitsLanded === 0 || reach <= 2.35 || targetRetreating) &&
          (!ctx.targetAimingAtMe || enemyOnCooldown))
      ) &&
      !ctx.recentlyHit
    ) {
      const chasing = targetActivelyRunning || (targetRetreating && ctx.distance > 2.85);
      mode = ctx.distance <= 3.50 ? 'doubleCrit' : 'approach';
      useAgroCritSpam = true;
      useCritChase = chasing && targetFacingAway;
      useCritSpam = true;
      useLungeDCrit = ctx.distance <= 3.65;
      useDCritBackStab = targetFacingAway || (!chasing && ctx.distance >= 1.45 && ctx.distance <= 2.15 && !ctx.targetAimingAtMe);
      useFastSprintInterrupt = targetEatingOrUsing || targetHp <= 3.5;
      useStraightLine = true;
      useStrafe = false;
      actionTag = targetFacingAway ? 'dcrit_backstab' : 'agro_crit_spam';
    } else if (canInstantLethalTap) {
      mode = 'combo';
      useFastSprintInterrupt = true;
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'combo_sprint';
    } else if (
      // D-Crit / Double-Crit / Backstab / Hop-Crit when we have a genuine opening (never cancel mid-air if enemy steps inside 1.65!)
      this.combat.hasTechnique('doubleCrit') &&
      (reach >= 1.65 || !ctx.botOnGround) &&
      reach <= 3.10 &&
      dCritChainCount < desiredCritChain &&
      (this.combat.critsSinceSprintHit < 2 || !ctx.botOnGround || targetFacingAway) &&
      safeToJumpCrit &&
      !ctx.recentlyHit
    ) {
      mode = 'doubleCrit';
      useDCritBackStab = targetFacingAway || (!ctx.targetAimingAtMe && reach <= 2.25);
      useLungeDCrit = true;
      useSprintCrit = reach >= 2.05;
      useHopCrit = (this.opponentJumpResetDetected || targetRetreating) && reach >= 2.35 && reach <= 2.98;
      useCritSpam = true;
      useStraightLine = true;
      useStrafe = false;
      actionTag = useDCritBackStab ? 'dcrit_backstab' : 'lunge_dcrit';
    } else if (
      // Three-Blocker ONLY right at the 3.00-3.28 edge when opponent jumped early so we catch their landing
      this.combat.hasTechnique('threeBlocker') &&
      opponentJumpingEarly &&
      !hitOutOfRangeRebound &&
      !targetLowHp &&
      !targetActivelyRunning &&
      !deflectPunishActive &&
      reach >= 2.99 &&
      reach <= 3.28 &&
      (now < this.combat.threeBlockerUntil || now - this.lastThreeBlockerArmAt > 1400)
    ) {
      mode = 'deflect';
      if (now >= this.combat.threeBlockerUntil) {
        useThreeBlocker = true;
        this.lastThreeBlockerArmAt = now;
      }
      useStraightLine = true;
      useStrafe = false;
      actionTag = 'three_blocker';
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
      // Deflect an incoming falling crit when grounded & enemy diving onto us ready to swing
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
        ctx.cooldownProgress < 0.85 &&
        reach >= 1.85 &&
        reach <= 3.18 &&
        now - this.lastSHoldDeflectArmAt > 650
      ) {
        mode = 'deflect';
        useSHoldDeflect = true;
        this.lastSHoldDeflectArmAt = now;
        useStraightLine = true;
        useStrafe = false;
        this.deflectAttempts += 1;
        actionTag = 's_hold_deflect';
      } else if (ctx.cooldownProgress < 0.78) {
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
      reach <= 3.02 &&
      !ctx.recentlyHit
    ) {
      // Reactive Jump Reset Arc: punish crit at >= 91% ONLY when enemy is on cooldown, else sprint-KB through landing
      if (ctx.cooldownProgress >= 0.68 && enemyOnCooldown) {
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
      // Instant P-Crit off recent KB / deflect punish when enemy is on cooldown (cap consecutive crits vs crit_spammer so we re-stun with Sprint Hits!)
      this.combat.hasTechnique('pCrit') &&
      (this.combat.pCritAvailable || deflectPunishActive) &&
      reach <= 2.95 &&
      ctx.botOnGround &&
      enemyOnCooldown &&
      !ctx.recentlyHit &&
      this.combat.critsSinceSprintHit < 1 &&
      (now - this.combat.lastHurtAt < 650 || deflectPunishActive)
    ) {
      mode = 'doubleCrit';
      usePCrit = true;
      useCritSpam = true;
      useLungeDCrit = deflectPunishActive;
      useStraightLine = true;
      useStrafe = false;
      actionTag = deflectPunishActive ? 'deflect_punish' : 'p_crit';
    } else if (
      // Uppercut: pop-crit ONLY when enemy is rising while on cooldown/off-angle — if they jump with ready cooldown, stay grounded & sprint-hit them away!
      ctx.targetRising &&
      (reach >= 1.75 || !ctx.botOnGround) &&
      reach <= 2.95 &&
      ctx.cooldownProgress >= 0.65 &&
      this.combat.hasTechnique('uppercut') &&
      (enemyOnCooldown || !ctx.targetAimingAtMe || (this.combat.consecutiveHitsLanded >= 2 && enemyCooldownProgress < 0.84)) &&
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

      // Delayed Sprint Hit mid-combo against opponents who jump-reset to bait early jump & launch them!
      delaySprintHit = Boolean(
        this.combat.hasTechnique('delayedSprintHit') &&
        this.combat.consecutiveHitsLanded >= 2 &&
        this.opponentJumpResetDetected &&
        reach >= 1.95 &&
        reach <= 2.65 &&
        !targetRetreating &&
        !targetLowHp
      );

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

      allowEarlyEscaperPickHit =
        swordState === 'COMBO_HOLD' &&
        targetRetreating &&
        ctx.botOnGround &&
        reach >= 2.35 &&
        reach <= 2.98 &&
        !targetLowHp;
      usePickHit = targetHasMomentum && enemyReadyToSwing && !winningTrade && reach >= 2.35 && reach <= 2.95;
      useFollowupSweep = ctx.targetAirborne && reach <= 2.85 && winningTrade;
      useFallingSprintHit = !ctx.botOnGround && ctx.targetAirborne && reach <= 2.95 && winningTrade;
      actionTag = hitOutOfRangeRebound
        ? 'rebound_stap_combo'
        : useSprintSweep
          ? 'sprint_sweep'
          : delaySprintHit
            ? 'delayed_sprint'
            : usePickHit
              ? 'pick_hit'
              : 'combo_sprint';
    }

    // 1vN outnumbered escape strafe if pinched
    if (crowd.isOutnumbered && crowd.isSurrounded && crowd.secondaryThreats.some((t) => t.distance <= 3.5)) {
      useStrafe = true;
    }

    // Protect straight-line momentum: only allow micro-strafe when nose-to-nose (<= 1.78) off cooldown or outnumbered
    if (
      !crowd.isOutnumbered &&
      useStrafe &&
      (reach > 1.78 || ctx.cooldownProgress >= 0.70 || mode === 'approach' || mode === 'flyout' || ctx.inJumpResetArc)
    ) {
      useStrafe = false;
      useSidesweep = false;
      useStraightLine = mode !== 'flyout';
    }

    if (useStrafe || ctx.isStrafing || !hasFullMomentum || mode === 'flyout') {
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

    // Golden Rule of Knockback: mid-combo, don't grounded sprint-hit a falling target right above ground
    // (hitting them mid-fall gives falling KB & breaks our combo; wait 1-2 ticks for rising/ground KB!)
    const targetHeightAboveBot = ctx.targetPos && ctx.botPos ? ctx.targetPos.y - ctx.botPos.y : 0;
    const goldenRuleHoldSprintHit = Boolean(
      this.combat.hasTechnique('goldenRuleKB') &&
      mode === 'combo' &&
      this.combat.consecutiveHitsLanded >= 1 &&
      ctx.botOnGround &&
      ctx.targetFalling &&
      ctx.targetVelY < -0.14 &&
      targetHeightAboveBot > 0.08 &&
      targetHeightAboveBot <= 0.72 &&
      reach < 2.68 &&
      !targetLowHp &&
      !targetEatingOrUsing &&
      !targetFacingAway &&
      !ctx.targetRetreating &&
      ctx.cooldownProgress < 0.99
    );

    // Fast Sword & Sweep Hitting (>=88% charge) on active combos, lethal finishes & chases
    const preferFastAttack =
      !useAgroCritSpam &&
      ctx.botOnGround &&
      !useFallingSprintHit &&
      mode !== 'crit' &&
      mode !== 'doubleCrit' &&
      (targetHp <= 5 ||
        (targetActivelyRunning && reach >= 2.45 && reach <= 2.98) ||
        (this.combat.consecutiveHitsLanded >= 1 && reach >= 2.25));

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
    const stayGroundedForTrade = mode !== 'crit' && mode !== 'doubleCrit';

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
    const waitForGroundedOrRising = goldenRuleHoldSprintHit;

    this.lastActionTag = actionTag;

    const sweetSpotMin = useInsaneSpacing || mode === 'combo' ? 2.62 : 2.15;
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
      useFastSprintInterrupt,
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

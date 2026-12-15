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
      sHoldDeflect: clamp(0.68 + offset, 0.30, 0.96),
      pickHit: clamp(0.66 - offset, 0.30, 0.95),
      strafe: clamp(0.58 + offset, 0.25, 0.94),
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
      } else if (tag === 'dcrit_backstab') {
        this.nudgeWeight('dCritBackStab', 0.07);
        this.nudgeWeight('doubleCrit', 0.05);
      } else if (tag === 's_hold_deflect' || tag === 'deflect_punish') {
        this.nudgeWeight('deflect', 0.06);
        this.nudgeWeight('sHoldDeflect', 0.06);
      } else if (tag === 'crit') {
        this.nudgeWeight('critAggro', 0.05);
        this.nudgeWeight('comboToCrit', 0.04);
      } else if (tag === 'nokb_crit') {
        this.nudgeWeight('noKBCrit', 0.07);
      } else if (tag === 'p_crit') {
        this.nudgeWeight('pCrit', 0.08);
      } else if (tag === 'uppercut') {
        this.nudgeWeight('uppercut', 0.07);
      } else if (tag === 'sidesweep') {
        this.nudgeWeight('sidesweep', 0.08);
        this.nudgeWeight('strafe', 0.05);
      } else if (tag === 'backsweep') {
        this.nudgeWeight('backsweep', 0.08);
      } else if (tag === 'falling_sprint') {
        this.nudgeWeight('fallingSprintHit', 0.08);
      } else if (tag === 'pick_hit') {
        this.nudgeWeight('pickHit', 0.07);
      } else {
        this.nudgeWeight('comboToCrit', 0.04);
        this.nudgeWeight('lungeDCrit', 0.03);
      }
      return;
    }

    // Out-traded -> adapt weights toward deflections & angle-breaking D-Crits!
    if (tag === 'lunge_dcrit' || tag === 'double_crit' || tag === 'crit') {
      this.nudgeWeight('deflect', 0.08);
      this.nudgeWeight('sHoldDeflect', 0.08);
      this.nudgeWeight('dCritBackStab', 0.06);
      this.nudgeWeight('sidesweep', 0.07);
    } else if (tag === 'nokb_crit') {
      this.nudgeWeight('noKBCrit', -0.06);
      this.nudgeWeight('sidesweep', 0.09);
      this.nudgeWeight('sHoldDeflect', 0.09);
      this.nudgeWeight('deflect', 0.08);
    } else if (tag === 'combo_sprint') {
      this.nudgeWeight('deflect', 0.08);
      this.nudgeWeight('sidesweep', 0.09);
      this.nudgeWeight('pickHit', 0.08);
      this.nudgeWeight('lungeDCrit', 0.05);
    } else {
      this.nudgeWeight('deflect', 0.06);
      this.nudgeWeight('pickHit', 0.07);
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

    let desiredComboHits = 2;
    let desiredCritChain = 2;

    if (this.opponentStyle === 'combo_player' || this.opponentStyle === 'nokb_brawler') {
      desiredComboHits = 3;
      desiredCritChain = 1;
    } else if (this.opponentStyle === 'scritter' || this.opponentStyle === 'baiter' || this.opponentStyle === 'shield_turtle') {
      desiredComboHits = 1;
      desiredCritChain = 3;
    }

    if (comboPerf.total >= 3 && critPerf.total >= 3) {
      if (comboPerf.rate > critPerf.rate + 0.14) {
        desiredComboHits = Math.min(3, desiredComboHits + 1);
      } else if (critPerf.rate > comboPerf.rate + 0.14) {
        desiredComboHits = 1;
        desiredCritChain = 3;
      }
    }

    // Hurt bot against healthy enemy -> stay disciplined with spacing combos before jumping!
    if ((this.bot.health ?? 20) <= 8 && effectiveTargetHp >= 14) {
      desiredComboHits = Math.max(2, desiredComboHits);
      desiredCritChain = 1;
    } else if (effectiveTargetHp <= 11 && (this.bot.health ?? 20) >= 13) {
      // Pressing a clear HP lead -> switch faster into crit chains!
      desiredComboHits = 1;
      desiredCritChain = 3;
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
    const deflectPunishActive = now < this.deflectPunishUntil;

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

    const kbWindowActive = now - this.combat.lastHitLandedOnTarget < 460;
    const targetActivelyRunning =
      targetRetreating &&
      (targetFacingAway || (!kbWindowActive && (ctx.targetOnGround || ctx.distance > 3.15)));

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
      ctx.distance <= 3.15;

    const targetHasMomentum = targetApproaching && targetHorizSpeed >= 0.13;
    const hasFullMomentum =
      ctx.sprintRampMs >= 115 &&
      !ctx.recentlyHit &&
      this.combat.isSprinting;
    const lostMomentum =
      ctx.recentlyHit ||
      this.combat.consecutiveHitsTaken >= 1 ||
      (!this.combat.isSprinting && ctx.distance <= 3.1 && !ctx.botOnGround);
    const targetMomentumBroken =
      (!targetApproaching && targetHorizSpeed < 0.08) ||
      kbWindowActive ||
      targetFacingAway;

    const dCritChainCount = this.combat.dCritChainCount || 0;
    const { desiredComboHits, desiredCritChain } = this.getDynamicCycleTargets(ctx, targetHp);
    const winningTrade =
      this.combat.consecutiveHitsLanded >= 1 ||
      (this.combat.recentTradeBalance || 0) >= 1 ||
      (hpLead >= 2 && this.combat.consecutiveHitsTaken === 0);

    // Genuine crit openings only (do NOT bypass neutral combos/3-blocks at >3.1 blocks or minor strafe angles)
    const safeToJumpCrit =
      enemyOnCooldown ||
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
    let actionTag = 'combo_sprint';

    const sprintResetStyle =
      ctx.distance <= 2.45 && this.opponentStyle !== 'scritter'
        ? 'wTap'
        : w.comboToCrit >= 0.78
          ? 'wTap'
          : 'pausingWTap';

    const canInstantLethalTap =
      targetHp <= 3.5 &&
      ctx.botOnGround &&
      ctx.distance <= 3.05 &&
      !ctx.targetShielding;

    if (this.combat.isBreakingShield || (ctx.targetShielding && kit.hasAxe && !shieldDisabled)) {
      mode = 'shieldBreak';
      useStrafe = ctx.distance <= 2.65;
      actionTag = 'shield_break';
    } else if (
      // FULL AGRO CRIT SPAM: Eating/Pot/Bow, Cobweb, Genuinely Still (>=8 ticks), Wall-Pinned, Low-HP Kill Push, or Running Target!
      (
        targetEatingOrUsing ||
        ctx.targetInCobweb ||
        this.targetStillTicks >= 8 ||
        (targetCornered && ctx.distance <= 3.05) ||
        (targetLowHp && !canInstantLethalTap && ctx.distance <= 4.6) ||
        (targetActivelyRunning && ctx.distance <= 4.5 && !canInstantLethalTap)
      ) &&
      !crowd.isSurrounded &&
      !(targetApproaching && hasFullMomentum && !targetLowHp && !targetEatingOrUsing && !targetCornered && this.combat.consecutiveHitsLanded === 0)
    ) {
      const chasing = targetActivelyRunning || (targetRetreating && ctx.distance > 2.85);
      mode = ctx.distance <= 3.55 || chasing ? 'doubleCrit' : 'approach';
      useAgroCritSpam = true;
      useCritChase = chasing;
      useCritSpam = true;
      useLungeDCrit = ctx.distance <= 3.85;
      useNoKBCrit = targetCornered || (!chasing && ctx.targetAimingAtMe && enemyReadyToSwing);
      useDCritBackStab = targetFacingAway || (!chasing && ctx.distance <= 2.25);
      useStraightLine = true;
      useStrafe = targetEatingOrUsing && !chasing && ctx.distance <= 2.35;
      useLunge = chasing && hasFullMomentum && ctx.distance > 4.25 && ctx.distance <= 6.2;
      actionTag = chasing ? 'crit_chase' : 'agro_crit_spam';
    } else if (canInstantLethalTap) {
      // Instant 1-tap grounded finish with zero jump delay when target is <= 3.5 HP in reach
      mode = 'combo';
      useStraightLine = true;
      actionTag = 'combo_sprint';
    } else if (
      // PILLAR 2A: D-CRIT BACKSTAB — opponent turned, whiffed, deflected, or we're mid-D-Crit chain!
      this.combat.hasTechnique('doubleCrit') &&
      ctx.distance <= 3.35 &&
      dCritChainCount < desiredCritChain &&
      (
        targetFacingAway ||
        deflectPunishActive ||
        (this.combat.doubleCritReady && (opponentWhiffedRecently || enemyOnCooldown || !ctx.targetAimingAtMe || w.dCritBackStab >= 0.72))
      )
    ) {
      mode = 'doubleCrit';
      useDCritBackStab = true;
      useLungeDCrit = ctx.distance > 1.85;
      useSprintCrit = ctx.distance >= 2.25;
      useCritSpam = true;
      useStraightLine = true;
      // Sharp flank strafe to clip behind their shoulder for a clean backstab!
      useStrafe = !targetFacingAway && ctx.distance <= 2.75;
      actionTag = 'dcrit_backstab';
    } else if (targetVulnerable || shieldDisabled) {
      mode = ctx.distance <= 3.35 ? 'doubleCrit' : 'approach';
      useAgroCritSpam = targetLowHp || targetEatingOrUsing || ctx.targetInCobweb;
      useCritChase = targetRetreating && ctx.distance > 2.85;
      useLungeDCrit = ctx.distance <= 3.45;
      useCritSpam = ctx.distance <= 3.35;
      useNoKBCrit = !safeToJumpCrit && ctx.distance <= 2.65;
      useSprintCrit = ctx.distance >= 2.25 && ctx.distance <= 3.25;
      useStraightLine = true;
      actionTag = useAgroCritSpam ? 'agro_crit_spam' : 'lunge_dcrit';
    } else if (this.opponentStyle === 'scritter' && ctx.distance <= 4.3) {
      // Crush scritters: lunge into them, P-Crit / D-Crit Backstab when they turn/S-crit!
      mode = ctx.distance <= 3.1 ? 'doubleCrit' : 'approach';
      usePCrit = this.combat.pCritAvailable && ctx.distance <= 2.95;
      useLungeDCrit = !usePCrit && ctx.distance <= 3.25;
      useNoKBCrit = !usePCrit && ctx.distance <= 2.80;
      useUppercut = ctx.targetRising && ctx.distance <= 3.0;
      useFallingSprintHit = !ctx.botOnGround && ctx.targetAirborne && w.fallingSprintHit >= 0.65;
      useStraightLine = true;
      useStrafe = ctx.distance <= 2.35 && ctx.targetAimingAtMe;
      actionTag = usePCrit ? 'p_crit' : 'lunge_dcrit';
    } else if (
      // HT2 THREE-BLOCKER: Hold 2.95-3.55 reach perimeter on neutral engagements to bait enemy swing/jump, then snap Sprint Hit!
      this.combat.hasTechnique('threeBlocker') &&
      !targetLowHp &&
      !targetActivelyRunning &&
      !deflectPunishActive &&
      !enemyOnCooldown &&
      !opponentWhiffedRecently &&
      this.combat.consecutiveHitsLanded === 0 &&
      ctx.distance >= 2.85 &&
      ctx.distance <= 3.58 &&
      (now < this.combat.threeBlockerUntil ||
        ((targetApproaching || ctx.targetAirborne) && now - this.lastThreeBlockerArmAt > 1200))
    ) {
      mode = 'deflect';
      if (now >= this.combat.threeBlockerUntil) {
        useThreeBlocker = true;
        this.lastThreeBlockerArmAt = now;
      }
      useStrafe = true;
      actionTag = 'three_blocker';
    } else if (ctx.distance > 3.25) {
      // Gap close with Double Jump / Lunge
      mode = 'approach';
      useLunge = hasFullMomentum && ctx.distance > 4.1 && ctx.distance <= 6.2;
      useStraightLine = true;

      if (
        this.combat.hasTechnique('doubleJump') &&
        (this.opponentStyle === 'baiter' || this.adaptationStage >= 1) &&
        ctx.distance >= 3.6 &&
        ctx.distance <= 5.2 &&
        now - this.lastDoubleJumpArmAt > 1650
      ) {
        useDoubleJump = true;
        this.lastDoubleJumpArmAt = now;
      }
      actionTag = 'combo_sprint';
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
      useFollowupSweep = this.combat.hasTechnique('punishSweep') && ctx.distance <= 2.75;
      useStraightLine = true;
      useStrafe = ctx.targetAimingAtMe && ctx.distance <= 2.85;
      actionTag = 'pick_hit';
    } else if (
      // PILLAR 1: DEFLECTIONS — counter enemy jumping/falling crits or heavy pressure (never hijack clean neutral combos!)
      (ctx.targetFalling ||
        (this.combat.consecutiveHitsTaken >= 1 && targetHasMomentum && w.deflect >= 0.72)) &&
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      ctx.distance <= 3.05 &&
      !deflectPunishActive
    ) {
      if (
        w.sHoldDeflect >= 0.52 &&
        ctx.botOnGround &&
        ctx.distance >= 2.15 &&
        ctx.distance <= 2.95 &&
        now - this.lastSHoldDeflectArmAt > 850
      ) {
        mode = 'deflect';
        useSHoldDeflect = true;
        this.lastSHoldDeflectArmAt = now;
        useStrafe = true;
        this.deflectAttempts += 1;
        actionTag = 's_hold_deflect';
      } else if (ctx.targetAirborne && (isHighPing || w.fallingSprintHit >= w.backsweep)) {
        mode = 'deflect';
        useFallingSprintHit = true;
        usePickHit = targetHasMomentum;
        useStrafe = true;
        actionTag = 'falling_sprint';
      } else {
        mode = 'deflect';
        useBacksweep = true;
        useSTapDeflect = ctx.distance <= 2.25;
        useStrafe = true;
        actionTag = 'backsweep';
      }
    } else if (
      // Instant P-Crit Punish off taking a hit or deflecting!
      this.combat.hasTechnique('pCrit') &&
      (this.combat.pCritAvailable || deflectPunishActive) &&
      w.pCrit >= 0.50 &&
      ctx.distance <= 3.05 &&
      ctx.botOnGround &&
      (now - this.combat.lastHurtAt < 480 || deflectPunishActive)
    ) {
      mode = 'doubleCrit';
      usePCrit = true;
      useLungeDCrit = deflectPunishActive;
      useDCritBackStab = deflectPunishActive;
      useNoKBCrit = ctx.targetAimingAtMe && !deflectPunishActive;
      useStraightLine = true;
      useStrafe = deflectPunishActive || (w.sidesweep >= 0.58 && ctx.distance <= 2.50);
      actionTag = deflectPunishActive ? 'deflect_punish' : 'p_crit';
    } else if (this.combat.reverseDeflectWindow && this.combat.hasTechnique('reverseDeflect')) {
      // Reverse Deflection: snap-strafe opposite way on trade exchange -> steals next hit into combo/D-crit!
      mode = 'deflect';
      useSTapDeflect = ctx.distance <= 2.15;
      useSidesweep = w.sidesweep >= 0.50 && ctx.distance <= 2.60;
      useStrafe = true;
      actionTag = useSidesweep ? 'sidesweep' : 'deflect_punish';
    } else if (ctx.targetRising && ctx.distance <= 3.05) {
      // Opponent popped up by our combo!
      // Either Uppercut jump-crit OR Edge-Spacing Lift -> Lunge D-Crit on apex!
      if (
        this.combat.hasTechnique('uppercut') &&
        w.uppercut >= 0.58 &&
        ctx.botOnGround &&
        (this.combat.consecutiveHitsLanded >= 1 || safeToJumpCrit)
      ) {
        mode = 'crit';
        useUppercut = true;
        useNoKBCrit = true;
        useStraightLine = true;
        actionTag = 'uppercut';
      } else {
        mode = 'combo';
        useStraightLine = true;
        useInsaneSpacing = true;
        useMaxComboSpacing = true;
        actionTag = 'combo_sprint';
      }
    } else if (this.combat.consecutiveHitsTaken >= 2 && !ctx.holdingCombo && ctx.distance <= 2.95) {
      // Getting comboed: Deflect Strafe + Turnback + Sidesweep + Pick-Hit to break lock immediately!
      mode = 'deflect';
      if (this.combat.hasTechnique('turnback') && now - this.lastTurnbackArmAt > 800) {
        useTurnback = true;
        this.lastTurnbackArmAt = now;
      }
      useSidesweep = w.sidesweep >= 0.42 || ctx.distance <= 2.50;
      useSTapDeflect = !useTurnback && ctx.distance <= 2.30;
      usePickHit = targetApproaching && ctx.distance <= 2.95;
      useCrouchDodge = this.opponentStyle === 'crit_spammer' && botHp <= 10;
      useStrafe = true;
      actionTag = useSidesweep ? 'sidesweep' : 'pick_hit';
    } else if (this.combat.consecutiveHitsLanded >= 1 && !ctx.recentlyHit) {
      // PILLAR 2B & PILLAR 3: ADAPTIVE GOT COMBO -> LUNGE INTO D-CRIT & BACKSTAB!
      const readyToLungeDCrit =
        !lostMomentum &&
        dCritChainCount < desiredCritChain &&
        ctx.distance <= 3.25 &&
        !ctx.targetRising &&
        (
          this.combat.consecutiveHitsLanded >= desiredComboHits ||
          deflectPunishActive ||
          targetVulnerable ||
          targetFacingAway ||
          targetBackingInCombo
        );

      if (readyToLungeDCrit) {
        // Lunge straight into them during our combo to chain a D-Crit & step into Backstab!
        mode = 'doubleCrit';
        useLungeDCrit = true;
        useDCritBackStab = w.dCritBackStab >= 0.70 && (this.combat.doubleCritReady || ctx.distance <= 2.65);
        useNoKBCrit = ctx.targetAimingAtMe && enemyReadyToSwing && w.noKBCrit >= 0.55 && !useDCritBackStab;
        useCritSpam = true;
        useSprintCrit = !useNoKBCrit && ctx.distance >= 2.25;
        useHopCrit = this.opponentJumpResetDetected && ctx.distance > 2.40;
        useStraightLine = true;
        useStrafe = useDCritBackStab && ctx.distance <= 2.35;
        actionTag = useDCritBackStab ? 'dcrit_backstab' : 'lunge_dcrit';
      } else {
        // Insane Edge-of-Reach Spacing Combo (2.54 - 2.92): lock them airborne so we can lunge D-Crit next!
        mode = 'combo';
        useInsaneSpacing = true;
        useMaxComboSpacing = true;
        useFollowupSweep =
          this.combat.hasTechnique('followupSweep') &&
          (this.opponentJumpResetDetected || (w.followupSweep >= 0.65 && ctx.distance <= 2.75));
        useSidesweep =
          w.sidesweep >= 0.68 &&
          ctx.distance <= 2.42 &&
          ctx.targetAimingAtMe;
        useStraightLine = !useSidesweep;
        usePickHit = targetHasMomentum && !winningTrade && w.pickHit >= 0.65;
        useStrafe =
          useSidesweep ||
          useFollowupSweep ||
          (ctx.targetOnGround &&
            targetHasMomentum &&
            ctx.targetAimingAtMe &&
            ctx.distance <= 2.55 &&
            w.strafe >= 0.58);
        delaySprintHit =
          this.combat.hasTechnique('delayedSprintHit') &&
          this.opponentJumpResetDetected &&
          this.combat.consecutiveHitsLanded >= 2;
        actionTag = useSidesweep ? 'sidesweep' : 'combo_sprint';
      }
    } else if (
      // Neutral / Opening Crit or Lunge D-Crit ONLY on genuine openings or after landing short sprint combo hits
      this.combat.hasTechnique('wReleaseCrit') &&
      ctx.distance <= 3.05 &&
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
      useLungeDCrit = safeToJumpCrit || deflectPunishActive || this.combat.sprintHitsSinceCrit >= desiredComboHits || w.lungeDCrit >= 0.75;
      useNoKBCrit = !safeToJumpCrit && ctx.targetAimingAtMe && enemyReadyToSwing;
      useCritSpam = true;
      useSprintCrit = !useNoKBCrit && ctx.distance >= 2.25;
      useStraightLine = true;
      actionTag = useLungeDCrit ? 'lunge_dcrit' : 'nokb_crit';
    } else if (
      // Contested close range when already pressured/countering: Deflect Strafe / Sidesweep / Pick-Hit into combo!
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      ctx.distance <= 2.95 &&
      (this.combat.consecutiveHitsTaken >= 1 ||
        ((this.opponentStyle === 'crit_spammer' || this.opponentStyle === 'combo_player') && targetHasMomentum))
    ) {
      if (w.sidesweep >= w.pickHit && ctx.distance <= 2.65) {
        mode = 'combo';
        useSidesweep = true;
        useStrafe = true;
        actionTag = 'sidesweep';
      } else {
        mode = 'deflect';
        usePickHit = targetHasMomentum && ctx.distance <= 2.95;
        useSTapDeflect = !usePickHit && ctx.distance <= 2.20;
        useCrouchDodge = ctx.targetFalling && botHp <= 9;
        useStrafe = true;
        actionTag = usePickHit ? 'pick_hit' : 'deflect_punish';
      }
    } else {
      // Insane Edge-Spacing Sprint Opener (2.52 - 2.92) to pop target into combo -> Lunge D-Crit!
      mode = 'combo';
      useInsaneSpacing = true;
      useStraightLine = true;
      usePickHit = targetHasMomentum && (this.combat.recentTradeBalance || 0) <= 0 && ctx.distance <= 2.85 && w.pickHit >= 0.60;
      useSidesweep = w.sidesweep >= 0.68 && ctx.distance <= 2.40;
      useStrafe =
        useSidesweep ||
        (hasFullMomentum &&
          ctx.distance >= 2.0 &&
          ctx.distance <= 2.85 &&
          ctx.targetAimingAtMe &&
          enemyReadyToSwing &&
          w.strafe >= 0.55);
      actionTag = useSidesweep ? 'sidesweep' : 'combo_sprint';
    }

    if (crowd.secondaryThreats.some((t) => t.distance <= 3.8)) {
      useStrafe = true;
      useSidesweep = ctx.distance <= 2.65;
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
      heightDiff > 0.35 &&
      mode !== 'crit' &&
      mode !== 'doubleCrit' &&
      !usePickHit &&
      !useWeakHit &&
      !useFallingSprintHit &&
      this.combat.consecutiveHitsLanded >= 1;

    // Agro Lunge while recharging when enemy backs past reach so zero downtime occurs between hits
    if (
      !useLunge &&
      ctx.botOnGround &&
      hasFullMomentum &&
      ctx.distance > 3.1 &&
      ctx.distance <= 5.4 &&
      ctx.cooldownProgress < 0.88 &&
      !ctx.targetFalling
    ) {
      useLunge = true;
    }

    // Pro Balanced Hit Timing Layer:
    // 1. Fast Sword Hitting (>=94% charge, zero weak hits) ONLY during active grounded Sword combos / lethal finishes / chases
    const preferFastAttack =
      !useAgroCritSpam &&
      ctx.botOnGround &&
      !useFallingSprintHit &&
      mode !== 'crit' &&
      mode !== 'doubleCrit' &&
      !ctx.targetFalling &&
      (targetHp <= 5 ||
        (targetActivelyRunning && ctx.distance >= 2.75 && ctx.distance <= 3.0) ||
        (this.combat.consecutiveHitsLanded >= 1 && ctx.distance >= 2.45));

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
      ctx.distance <= 2.95 &&
      (this.consecutiveFastCrits >= 3 ||
        ((this.opponentStyle === 'crit_spammer' || this.opponentStyle === 'combo_player') &&
          !winningTrade &&
          ctx.targetAimingAtMe &&
          enemyReadyToSwing));
    const offBeatDelayMs = 65 + ((this.botIndex * 17 + Math.floor(Math.random() * 35)) % 45);
    if (useOffBeatCrit) {
      useStrafe = true;
    }

    // 4. Knockback Control: brief (<85ms) hold only when falling opponent is right above floor for rising KB
    const holdForRisingKB =
      !useAgroCritSpam &&
      mode === 'combo' &&
      ctx.botOnGround &&
      !ctx.targetOnGround &&
      ctx.targetFalling &&
      ctx.targetVelY < -0.18 &&
      heightDiff <= 0.85 &&
      !targetActivelyRunning &&
      !useFallingSprintHit &&
      targetHp > 5 &&
      ctx.distance <= 2.80;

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
      ctx.distance <= 2.65;
    if (stayGroundedForTrade) {
      useStrafe = true;
    }

    this.lastActionTag = actionTag;

    const sweetSpotMin = useInsaneSpacing || mode === 'combo' ? 2.54 : 2.15;
    const sweetSpotMax = useInsaneSpacing || mode === 'combo' ? 2.92 : 2.82;

    return {
      kit,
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
      goldenRuleHoldSprintHit,
      opponentWhiffedRecently,
      targetActivelyRunning,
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

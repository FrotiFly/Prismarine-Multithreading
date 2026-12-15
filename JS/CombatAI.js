function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

class CombatAI {
  /**
   * Tier-1 Humanoid Aggro-Demon PvP Brain (Kylaz + Vexayy + Cookieig 17-Note Sword Tech, 1v1 & 1vN).
   *
   * Integrates all 17 Sword PvP fundamentals into one cohesive, relentless aggro system:
   *  1. Jump-Reset while Hit-Selecting
   *  2. Baiting opponent swings to force whiffs & punish
   *  3. Combo-Lock Break (S-tap / turn-out reset when locked >= 2 hits)
   *  4. W-Tap release spacing (don't walk into enemy range)
   *  5. Max-reach Combo & Uppercut spacing (2.50 - 2.90)
   *  6. Too-close S-Tap spacing recovery
   *  7. Sprint-Reset discipline (zero accidental sweep hits)
   *  8. Enemy Crit Punish (briefly hold for falling crit, then Jump-Reset + Hit-Select)
   *  9. Timed Jumps (never jump early into a loaded swing)
   * 10. No-KB Crit (jump-crit while holding W into enemy hit)
   * 11. Mid-Trade Hit-Select to steal combo priority
   * 12. Punish S-Backing opponents with hyper-aggro chase
   * 13. Prusso Hit-Select (air-to-air: let them hit first, then mid-air falling crit)
   * 14. Pick Hits (70% uncharged stun hits after crit trades / vs momentum / low HP)
   * 15. Hopping (build momentum mid-combo & chase runners)
   * 16. Hop-Chained Lunges (carry hop momentum into long-reach lunges)
   * 17. D-Crit Back Stab (crit -> punish whiff/pass-through into their back)
   *
   * @param {import('mineflayer').Bot} bot
   * @param {import('./Combat').Combat} combat
   */
  constructor(bot, combat) {
    this.bot = bot;
    this.combat = combat;
    this.playstyle = 'aggro';
    this.swordStyle = 'kylaz_vexayy';

    this.lastTargetSwingAt = 0;
    this.targetShieldDisabledUntil = 0;
    this.lastRecoveryCheckAt = 0;
    this.lastOffhandCheckAt = 0;
    this.lastBaitAt = 0;

    // Opponent pattern & style logging
    this.opponentAttackTimestamps = [];
    this.opponentEstimatedCooldown = 625;
    this.opponentStyle = 'unknown';
    this.opponentCritAttempts = 0;
    this.opponentConsecutiveCrits = 0;
    this.opponentSprintHits = 0;
    this.opponentShieldUseCount = 0;
    this.opponentSCritCount = 0;
    this.opponentBackoutCount = 0;
    this.opponentJumpResetDetected = false;
    this.opponentLastOnGround = true;
    this.opponentJumpResetAt = 0;

    // Counter gameplan escalation: deflect -> double_crit -> aggressive
    this.counterGameplanPhase = 'deflect';
    this.deflectAttempts = 0;
    this.deflectSuccesses = 0;
    this.lastCounterCheckAt = 0;

    // Kylaz/Vexayy dynamic rhythm mixup
    this.lastMixupFlipAt = 0;
    this.critMixupActive = false;
  }

  resetOpponentLog() {
    this.opponentAttackTimestamps = [];
    this.opponentStyle = 'unknown';
    this.opponentCritAttempts = 0;
    this.opponentConsecutiveCrits = 0;
    this.opponentSprintHits = 0;
    this.opponentShieldUseCount = 0;
    this.opponentSCritCount = 0;
    this.opponentBackoutCount = 0;
    this.opponentJumpResetDetected = false;
    this.counterGameplanPhase = 'deflect';
    this.deflectAttempts = 0;
    this.deflectSuccesses = 0;
    this.critMixupActive = false;
    this.lastBaitAt = 0;
  }

  onTargetSwing(targetEntity) {
    const now = Date.now();
    this.lastTargetSwingAt = now;
    this.opponentAttackTimestamps.push(now);
    if (this.opponentAttackTimestamps.length > 20) {
      this.opponentAttackTimestamps.shift();
    }

    if (this.opponentAttackTimestamps.length >= 2) {
      const len = this.opponentAttackTimestamps.length;
      const delta = this.opponentAttackTimestamps[len - 1] - this.opponentAttackTimestamps[len - 2];
      if (delta >= 250 && delta <= 1500) {
        this.opponentEstimatedCooldown = Math.round(this.opponentEstimatedCooldown * 0.6 + delta * 0.4);
      }
    }

    if (targetEntity) {
      const vy = targetEntity.velocity?.y ?? 0;
      if (!targetEntity.onGround && vy < -0.07) {
        this.opponentCritAttempts += 1;
        this.opponentConsecutiveCrits += 1;
      } else {
        this.opponentConsecutiveCrits = 0;
        this.opponentSprintHits += 1;
      }
    }

    this.classifyOpponentStyle();
  }

  observeOpponentPhysics(ctx) {
    const te = ctx.targetEntity;
    if (!te) return;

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
    if (ctx.targetRetreating && ctx.distance > 2.6 && ctx.distance < 4.5) {
      this.opponentBackoutCount += 1;
    }
    if (!te.onGround && (te.velocity?.y ?? 0) < -0.07 && ctx.targetRetreating) {
      this.opponentSCritCount += 1;
    }

    if (ctx.now - this.lastCounterCheckAt > 1100) {
      this.lastCounterCheckAt = ctx.now;
      this.classifyOpponentStyle();
      this.updateCounterGameplan();
    }

    if (ctx.now - this.lastMixupFlipAt > 1800) {
      this.lastMixupFlipAt = ctx.now;
      this.critMixupActive = this.combat.consecutiveHitsLanded >= 2 && Math.random() < 0.38;
    }
  }

  classifyOpponentStyle() {
    if (this.opponentShieldUseCount >= 5) {
      this.opponentStyle = 'shield_turtle';
    } else if (this.opponentCritAttempts >= 3 && this.opponentConsecutiveCrits >= 2) {
      this.opponentStyle = 'crit_spammer';
    } else if (this.opponentSCritCount >= 4) {
      this.opponentStyle = 'scritter';
    } else if (this.opponentBackoutCount >= 6) {
      this.opponentStyle = 'baiter';
    } else if (this.opponentSprintHits >= 4 && this.combat.consecutiveHitsTaken >= 2) {
      this.opponentStyle = 'combo_player';
    } else if (this.opponentAttackTimestamps.length >= 3) {
      this.opponentStyle = 'aggressive';
    } else {
      this.opponentStyle = 'passive';
    }
  }

  updateCounterGameplan() {
    if (this.counterGameplanPhase === 'deflect') {
      if ((this.deflectAttempts >= 3 && this.deflectSuccesses === 0) || this.combat.consecutiveHitsTaken >= 3) {
        this.counterGameplanPhase = 'double_crit';
      }
    } else if (this.counterGameplanPhase === 'double_crit') {
      if (this.combat.consecutiveHitsTaken >= 4) {
        this.counterGameplanPhase = 'aggressive';
      }
    } else if (this.combat.consecutiveHitsLanded >= 3) {
      this.counterGameplanPhase = 'deflect';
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
    return Math.abs(normalizeAngle(targetEntity.yaw - angleToBot)) > 1.65;
  }

  isTargetUsingNonShieldItem(targetEntity) {
    if (!targetEntity) return false;
    const usingItem = targetEntity.metadata?.[8] === 3;
    const offHandName = targetEntity.equipment?.[1]?.name || '';
    return usingItem && offHandName !== 'shield';
  }

  /**
   * Kit-adaptive recovery: ultra-fast totem/pot/weapon swaps without losing aggro tempo.
   */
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
   * Kylaz + Vexayy + Cookieig 17-Note Tactical Brain.
   */
  decideTactics(ctx) {
    const kit = this.bot.utils?.getKitProfile?.() || { primaryType: 'sword', hasSword: true, hasAxe: false };
    const now = ctx.now;

    this.observeOpponentPhysics(ctx);

    const enemySwingAge = now - this.lastTargetSwingAt;
    const enemyCooldown = this.opponentEstimatedCooldown || 625;
    const enemyOnCooldown = this.lastTargetSwingAt > 0 && enemySwingAge < enemyCooldown * 0.78;
    const enemyReadyToSwing = this.lastTargetSwingAt === 0 || enemySwingAge >= enemyCooldown * 0.84;
    const opponentWhiffedRecently =
      this.lastTargetSwingAt > 0 &&
      enemySwingAge >= 120 &&
      enemySwingAge <= Math.min(550, enemyCooldown * 0.85) &&
      this.combat.lastHurtAt < this.lastTargetSwingAt - 30;

    const shieldDisabled = now < this.targetShieldDisabledUntil;
    const targetRetreating = this.isTargetRetreating(ctx.botPos, ctx.targetEntity);
    const targetApproaching = this.isTargetApproaching(ctx.botPos, ctx.targetEntity);
    const targetFacingAway = this.isTargetFacingAway(ctx.botPos, ctx.targetEntity);
    const targetHp = ctx.targetEntity?.health ?? 20;
    const botHp = this.bot.health ?? 20;
    const targetVulnerable =
      this.isTargetUsingNonShieldItem(ctx.targetEntity) ||
      ctx.targetInCobweb ||
      targetHp <= 6;

    const targetPing = this.bot.players[this.combat.targetUsername]?.ping || 0;
    const botPing = this.bot.player?.ping || 0;
    const combinedPing = targetPing + botPing;
    const isHighPing = combinedPing >= 130;

    const crowd = this.bot.targetSystem?.getCrowdMetrics?.() || {
      attackerCount: 1,
      closeAttackerCount: 1,
      isOutnumbered: false,
      isSurrounded: false,
      escapeVector: null,
      secondaryThreats: [],
    };

    // Separate real running/S-backing from knockback velocity caused by our own hit (< 460ms)
    const kbWindowActive = now - this.combat.lastHitLandedOnTarget < 460;
    const targetActivelyRunning =
      targetRetreating &&
      (targetFacingAway || (!kbWindowActive && (ctx.targetOnGround || ctx.distance > 3.25)));

    // Note 12: Opponent pressing S on ground while stuck in our combo -> hyper-aggro punish!
    const targetBackingInCombo =
      targetRetreating &&
      !targetFacingAway &&
      this.combat.consecutiveHitsLanded >= 1 &&
      (!kbWindowActive || ctx.targetOnGround) &&
      ctx.distance <= 3.15;

    // Momentum Engine (critical in 1.9+/1.21+ Sword PvP):
    // Sprint ramp + forward speed govern KB dealt; never crit without momentum, and break/punish enemy momentum!
    const targetHorizSpeed = ctx.targetEntity?.velocity
      ? Math.hypot(ctx.targetEntity.velocity.x, ctx.targetEntity.velocity.z)
      : 0;
    const targetHasMomentum = targetApproaching && targetHorizSpeed >= 0.13;
    const hasFullMomentum =
      ctx.sprintRampMs >= 140 &&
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

    // Trade advantage & combo-vs-crit rhythm tracking
    const sprintHitsSinceCrit = this.combat.sprintHitsSinceCrit || 0;
    const critsSinceSprintHit = this.combat.critsSinceSprintHit || 0;
    const critOnBriefCooldown = now - (this.combat.lastCritAt || 0) < 950;
    const winningTrade =
      this.combat.consecutiveHitsLanded >= 2 ||
      (this.combat.recentTradeBalance || 0) >= 2 ||
      (this.combat.consecutiveHitsLanded >= 1 && botHp - targetHp >= 2 && this.combat.consecutiveHitsTaken === 0);

    // Note 9: Don't jump blindly into a loaded swing aimed right at us in melee range
    const safeToJumpCrit =
      enemyOnCooldown ||
      opponentWhiffedRecently ||
      targetVulnerable ||
      targetActivelyRunning ||
      targetFacingAway ||
      !ctx.targetAimingAtMe ||
      ctx.distance > 3.1;

    let mode = 'combo';
    let allowHitSelect = false;
    let aggressiveRush = true;
    let useCritSpam = false;
    let useSprintCrit = false;
    let useSprintSweep = false;
    let useNoKBCrit = false;
    let useDCritBackStab = false;
    let useLunge = false;
    let useHop = false;
    let useHopCrit = false;
    let useStraightLine = false;
    let useCrouchDodge = false;
    let usePickHit = false;
    let useWeakHit = false;
    let useSTapDeflect = false;
    let useStrafe = false; // Activates ONLY when a technique or trade-winning angle needs it (never random diagonal!)
    let useMaxComboSpacing = false;
    let useComboBreakReset = false;
    let triggerBait = false;
    let triggerFlyout = false;
    let delaySprintHit = false;
    let waitForEnemyCrit = false;
    let usePrussoHitSelect = false;

    if (this.combat.isBreakingShield || (ctx.targetShielding && kit.hasAxe && !shieldDisabled)) {
      mode = 'shieldBreak';
      useStrafe = ctx.distance <= 2.65; // Flank step around shield guard
    } else if (now < this.combat.flyoutUntil) {
      mode = 'flyout';
      aggressiveRush = false;
      useStrafe = crowd.isOutnumbered;
    } else if (crowd.isOutnumbered && crowd.isSurrounded && crowd.closeAttackerCount >= 2) {
      if (this.combat.consecutiveHitsTaken >= 3 && now - this.combat.lastFlyoutAt > 2000) {
        triggerFlyout = true;
        mode = 'flyout';
        aggressiveRush = false;
        useStrafe = true;
      } else {
        mode = 'deflect';
        useStrafe = true;
      }
    } else if (
      // Note 17: D-Crit Back Stab — enemy turned away, or missed their counter after we crit!
      this.combat.hasTechnique('doubleCrit') &&
      ctx.distance <= 3.15 &&
      critsSinceSprintHit < 2 &&
      (targetFacingAway || (this.combat.doubleCritReady && opponentWhiffedRecently))
    ) {
      mode = 'doubleCrit';
      useDCritBackStab = true;
      useSprintCrit = ctx.distance >= 2.2;
      useCritSpam = true;
      useStraightLine = true;
      useStrafe = !targetFacingAway && ctx.distance <= 2.55; // Step behind their facing angle for back-crit
    } else if (targetVulnerable || shieldDisabled) {
      // Punish vulnerable / healing / shield-stunned targets with aggro crits
      mode = ctx.distance <= 3.0 ? 'crit' : 'approach';
      useCritSpam = safeToJumpCrit && ctx.distance <= 3.0;
      useSprintCrit = ctx.distance >= 2.25 && ctx.distance <= 3.0;
      usePickHit = targetHp <= 5;
      useWeakHit = targetHp <= 3 && ctx.distance >= 2.55;
      useStraightLine = true;
    } else if (targetActivelyRunning) {
      // Opponent actually running away: preserve full straight-line sprint momentum, lunge only when far (> 3.9)
      const shouldCritRunner =
        hasFullMomentum &&
        ctx.distance <= 2.95 &&
        critsSinceSprintHit === 0 &&
        !critOnBriefCooldown &&
        (winningTrade || safeToJumpCrit);
      mode = ctx.distance <= 3.0 ? (shouldCritRunner ? 'crit' : 'combo') : 'approach';
      useLunge = hasFullMomentum && ctx.distance > 3.9 && ctx.distance <= 6.0;
      useSprintCrit = shouldCritRunner && ctx.distance >= 2.25;
      useSprintSweep =
        this.combat.hasTechnique('sprintSweep') &&
        this.combat.consecutiveHitsLanded >= 1 &&
        ctx.distance >= 2.1 &&
        ctx.distance <= 2.95 &&
        this.opponentStyle === 'baiter';
      useCritSpam = shouldCritRunner && !useSprintSweep;
      useWeakHit = ctx.distance >= 2.75 && ctx.distance <= 3.0 && !ctx.cooldownReady;
      useStraightLine = true;
    } else if (ctx.distance > 3.15) {
      // Straight-line sprint approach to build momentum fast before entering melee range
      mode = 'approach';
      useLunge = hasFullMomentum && ctx.distance > 4.6 && ctx.distance <= 6.2;
      useStraightLine = true;
    } else if (
      // Note 13: Prusso Hit-Select (air-to-air: let them hit us first, then mid-air falling crit!)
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
    } else if (
      // Note 8: Wait briefly when opponent falls for a crit, then Jump-Reset + Hit-Select counter!
      ctx.targetFalling &&
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      ctx.distance <= 3.05 &&
      !ctx.holdingCombo &&
      !crowd.isOutnumbered &&
      ctx.now - this.combat.lastHurtAt > 650
    ) {
      mode = 'hitSelect';
      waitForEnemyCrit = true;
      allowHitSelect = true;
      useStraightLine = true;
      useStrafe = ctx.distance <= 2.65; // Micro-step off falling crit centerline
    } else if (
      hasFullMomentum &&
      this.combat.doubleCritReady &&
      this.combat.hasTechnique('doubleCrit') &&
      critsSinceSprintHit < 2 &&
      (opponentWhiffedRecently || targetFacingAway || (winningTrade && safeToJumpCrit && !ctx.targetRising && ctx.distance <= 2.75))
    ) {
      mode = 'doubleCrit';
      useNoKBCrit = ctx.targetAimingAtMe && enemyReadyToSwing;
      useStraightLine = true;
    } else if (this.combat.reverseDeflectWindow && this.combat.hasTechnique('reverseDeflect')) {
      mode = 'deflect';
      useSTapDeflect = ctx.distance <= 2.15;
      useStrafe = true; // Reverse deflect requires lateral step
    } else if (ctx.targetRising && ctx.distance <= 3.0) {
      // Note 5 + Uppercut / 3-Blocker: pure straight-line momentum combo (zero strafe to keep max reach!)
      mode = 'combo';
      useStraightLine = true;
      useMaxComboSpacing = true;
    } else if (this.combat.consecutiveHitsTaken >= 2 && !ctx.holdingCombo && ctx.distance <= 2.85) {
      // Note 3 & 14: Broken momentum -> S-tap / angle step + Pick-Hit to kill enemy momentum and rebuild ours
      mode = 'deflect';
      useComboBreakReset = true;
      useSTapDeflect = ctx.distance <= 2.55;
      usePickHit = targetApproaching && ctx.distance <= 2.95;
      useStrafe = true;
    } else if (this.opponentStyle === 'crit_spammer' && ctx.targetFalling && ctx.distance <= 3.0) {
      mode = 'deflect';
      useCrouchDodge = botHp <= 10 || ctx.targetAimingAtMe;
      useSTapDeflect = ctx.distance <= 2.15;
      useStrafe = true; // Dodge crit-spammer vertical line
    } else if (this.combat.consecutiveHitsLanded >= 1 && !ctx.recentlyHit) {
      // Tier-1 Combo <-> Aggro Crit Balance (Momentum-Aware):
      // Protect straight-line momentum during airborne combos; only aggro crit once we have momentum & trade lead!
      const aggroCritOpening =
        hasFullMomentum &&
        !lostMomentum &&
        critsSinceSprintHit === 0 &&
        !critOnBriefCooldown &&
        !ctx.targetRising &&
        ctx.distance <= 2.85 &&
        (
          (winningTrade && sprintHitsSinceCrit >= 2 && (targetMomentumBroken || ctx.targetOnGround)) ||
          (targetBackingInCombo && winningTrade && sprintHitsSinceCrit >= 1) ||
          (safeToJumpCrit && this.critMixupActive && sprintHitsSinceCrit >= 1) ||
          (safeToJumpCrit && this.opponentJumpResetDetected && sprintHitsSinceCrit >= 1)
        );

      mode = aggroCritOpening ? 'crit' : 'combo';
      useMaxComboSpacing = mode === 'combo';
      useNoKBCrit = mode === 'crit' && ctx.targetAimingAtMe && enemyReadyToSwing;
      useSprintCrit = mode === 'crit' && !useNoKBCrit && ctx.distance >= 2.25;
      useHopCrit = mode === 'crit' && this.opponentJumpResetDetected && ctx.distance > 2.45;
      useStraightLine = true;
      usePickHit = ctx.now - this.combat.lastHurtAt < 500 || (targetHasMomentum && !winningTrade);

      // Strafe ONLY if opponent is grounded and pressing straight into our combo on an even trade (steals angle without breaking air combo!)
      useStrafe =
        mode === 'combo' &&
        ctx.targetOnGround &&
        targetHasMomentum &&
        ctx.targetAimingAtMe &&
        ctx.distance <= 2.55 &&
        !winningTrade;

      delaySprintHit =
        mode === 'combo' &&
        this.combat.hasTechnique('delayedSprintHit') &&
        this.opponentJumpResetDetected &&
        this.combat.consecutiveHitsLanded >= 2;
    } else if (
      now < this.combat.hitSelectUntil &&
      !ctx.recentlyHit &&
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
      useStraightLine = true;
      useStrafe = ctx.targetAimingAtMe && ctx.distance <= 2.85; // Step off centerline while hit-selecting
    } else if (
      !crowd.isOutnumbered &&
      !ctx.holdingCombo &&
      ctx.distance >= 2.85 &&
      ctx.distance <= 3.22 &&
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      now - this.lastBaitAt > 2200
    ) {
      mode = 'deflect';
      triggerBait = true;
      this.lastBaitAt = now;
      aggressiveRush = false;
      useStrafe = targetHasMomentum; // Sidestep high-momentum rush while baiting whiff
    } else if (
      hasFullMomentum &&
      !lostMomentum &&
      this.combat.hasTechnique('wReleaseCrit') &&
      ctx.distance <= 2.80 &&
      !ctx.targetRising &&
      critsSinceSprintHit === 0 &&
      !critOnBriefCooldown &&
      (
        opponentWhiffedRecently ||
        (winningTrade && safeToJumpCrit) ||
        (safeToJumpCrit && enemyOnCooldown && (this.combat.recentTradeBalance || 0) >= 1) ||
        this.counterGameplanPhase === 'double_crit' ||
        kit.primaryType === 'axe'
      )
    ) {
      mode = 'crit';
      useNoKBCrit = ctx.targetAimingAtMe && enemyReadyToSwing;
      useStraightLine = true;
    } else if (
      ctx.targetAimingAtMe &&
      enemyReadyToSwing &&
      ctx.distance <= 3.05 &&
      (this.combat.consecutiveHitsTaken >= 1 || ctx.targetFalling || targetHasMomentum)
    ) {
      // Trade-winning deflect strafe: break enemy sprint rush or falling crit centerline!
      mode = 'deflect';
      useSTapDeflect = ctx.distance <= 2.15;
      useCrouchDodge = ctx.targetFalling && botHp <= 8;
      usePickHit = targetHasMomentum && ctx.distance <= 2.95; // Stun high-momentum rushers!
      useStrafe = true;
    } else {
      // Neutral sword opener: sprint straight to build momentum; angle-steal strafe ONLY in contested close range when enemy aims dead-center at us!
      mode = 'combo';
      useStraightLine = true;
      usePickHit = targetHasMomentum && (this.combat.recentTradeBalance || 0) <= 0 && ctx.distance <= 2.85;
      useStrafe =
        hasFullMomentum &&
        ctx.distance >= 2.0 &&
        ctx.distance <= 2.90 &&
        ctx.targetAimingAtMe &&
        enemyReadyToSwing &&
        (this.combat.recentTradeBalance || 0) <= 0;
    }

    if (crowd.secondaryThreats.some((t) => t.distance <= 3.8)) {
      useStrafe = true;
    }

    const heightDiff = ctx.targetPos && ctx.botPos ? ctx.targetPos.y - ctx.botPos.y : 0;
    const goldenRuleHoldSprintHit =
      ctx.targetFalling &&
      heightDiff > 0.35 &&
      mode !== 'crit' &&
      mode !== 'doubleCrit' &&
      !usePickHit &&
      !useWeakHit &&
      this.combat.consecutiveHitsLanded >= 1;

    return {
      kit,
      mode,
      allowHitSelect,
      aggressiveRush,
      safeToJumpCrit,
      winningTrade,
      hasFullMomentum,
      lostMomentum,
      targetHasMomentum,
      targetMomentumBroken,
      useCritSpam,
      useSprintCrit,
      useSprintSweep,
      useNoKBCrit,
      useDCritBackStab,
      useLunge,
      useHop,
      useHopCrit,
      useStraightLine,
      useCrouchDodge,
      usePickHit,
      useWeakHit,
      useSTapDeflect,
      useStrafe,
      useMaxComboSpacing,
      useComboBreakReset,
      triggerBait,
      triggerFlyout,
      delaySprintHit,
      waitForEnemyCrit,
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
      counterGameplanPhase: this.counterGameplanPhase,
      sweetSpotMin: useMaxComboSpacing ? 2.50 : 2.25,
      sweetSpotMax: useMaxComboSpacing ? 2.90 : 2.85,
    };
  }
}

module.exports = CombatAI;

const CombatAI = require('./CombatAI.js');

const WEAPON_COOLDOWNS = {
  wooden_sword: 625, stone_sword: 625, iron_sword: 625,
  golden_sword: 625, diamond_sword: 625, netherite_sword: 625,
  wooden_axe: 1000, stone_axe: 1000, iron_axe: 1111,
  golden_axe: 1000, diamond_axe: 1000, netherite_axe: 1000,
  trident: 909,
  wooden_pickaxe: 833, stone_pickaxe: 833, iron_pickaxe: 833,
  golden_pickaxe: 833, diamond_pickaxe: 833, netherite_pickaxe: 833,
  wooden_shovel: 1000, stone_shovel: 1000, iron_shovel: 1000,
  golden_shovel: 1000, diamond_shovel: 1000, netherite_shovel: 1000,
  wooden_hoe: 1000, stone_hoe: 500, iron_hoe: 333,
  golden_hoe: 1000, diamond_hoe: 250, netherite_hoe: 250,
  mace: 625,
};

const DEFAULT_COOLDOWN_MS = 625;
const HURT_TIMER_MS = 500;
const HURT_TIMER_BUFFER_MS = 20;
const MAX_ATTACK_REACH = 3.0;
const COOLDOWN_THRESHOLD = 0.80; // ~80% minimum for full sprint-KB or crit
const PICK_HIT_THRESHOLD = 0.70;
const WEAK_HIT_THRESHOLD = 0.45;
const STAP_MAX_DISTANCE = 2.99;
const STAP_TOO_FAR_DISTANCE = 4.5;

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

class Combat {
  /**
   * Unified 1.9+ / 1.21+ Melee Combat Controller featuring:
   * - Tier-1 Humanoid Spring-Damped Smooth Aim (with rare situational whiffs)
   * - Kylaz + Vexayy + Cookieig 17-Note Aggro Sword Mechanics
   * - 1vN Outnumbered TargetSystem Integration
   *
   * @param {import('mineflayer').Bot} bot
   */
  constructor(bot) {
    this.bot = bot;
    this.ai = new CombatAI(bot, this);

    this.inCombat = false;
    this.following = false;
    this.targetUsername = '';
    this.target = null;
    this.mode = 'idle';

    // Hit & combo tracking
    this.lastAttackAt = 0;
    this.lastHurtAt = 0;
    this.lastTargetHurtAt = 0;
    this.lastHitLandedOnTarget = 0;
    this.consecutiveHitsLanded = 0;
    this.consecutiveHitsTaken = 0;
    this.comboStreak = 0;
    this.landedSwings = 0;
    this.missedSwings = 0;
    this.hitsTakenCount = 0;
    this.sprintHitsSinceCrit = 0;
    this.critsSinceSprintHit = 0;
    this.lastCritAt = 0;
    this.recentTradeBalance = 0;
    this.isAttacking = false;
    this.isBreakingShield = false;

    // Sprint & hop momentum tracking
    this.isSprinting = false;
    this.sprintStartedAt = 0;
    this.hopMomentumUntil = 0;

    // Technique timers & flags
    this.wTapUntil = 0;
    this.sTapUntil = 0;
    this.hitSelectUntil = 0;
    this.delayedSprintHitUntil = 0;
    this.jumpResetTicks = 0;
    this.doubleCritReady = false;
    this.doubleCritUntil = 0;
    this.reverseDeflectWindow = false;
    this.reverseDeflectUntil = 0;
    this.pCritAvailable = false;
    this.crouchDodgeUntil = 0;
    this.hopPhaseUntil = 0;
    this.hopWaitingJump = false;
    this.flyoutUntil = 0;
    this.lastFlyoutAt = 0;

    // Cookieig 17-Note micro-timers & cooldown guards
    this.baitUntil = 0;
    this.waitForEnemyCritUntil = 0;
    this.lastWaitForCritArmAt = 0;
    this.prussoHitSelectUntil = 0;
    this.lastPrussoArmAt = 0;
    this.comboBreakUntil = 0;
    this.lastComboBreakAt = 0;

    // Movement / strafe state
    this.strafeDirection = null;
    this.strafeUntil = 0;
    this.zigzagStep = 0;
    this.lastDeflectAt = 0;

    // Tier-1 Humanoid Aim State
    this.humanAim = {
      enabled: true,
      missMultiplier: 1.0,
    };
    this.aimInitialized = false;
    this.aimYaw = 0;
    this.aimPitch = 0;
    this.aimVelYaw = 0;
    this.aimVelPitch = 0;
    this.aimErrorYaw = 0;
    this.aimErrorPitch = 0;
    this.aimNoisePhase = Math.random() * Math.PI * 2;
    this.aimSlipUntil = 0;
    this.aimSlipYaw = 0;
    this.aimSlipPitch = 0;
    this.lastAimSlipAt = 0;
    this.prevTargetVel = null;
    this.prevTargetId = null;

    this.enabledTechniques = new Set([
      'wTap',
      'pausingWTap',
      'sTap',
      'shiftTap',
      'hitSelect',
      'prussoHitSelect',
      'jumpReset',
      'wReleaseCrit',
      'noKBCrit',
      'sprintCrit',
      'sprintSweep',
      'delayedSprintHit',
      'doubleCrit',
      'dCritBackStab',
      'standingCrit',
      'pCrit',
      'uppercut',
      'deflectStrafe',
      'sTapDeflect',
      'reverseDeflect',
      'flyout',
      'comboBreak',
      'baitWhiff',
      'circleStrafe',
      'zigzagStrafe',
      'crouchDodge',
      'lunge',
      'hop',
      'hopCrit',
      'threeBlocker',
      'pickHit',
      'weakHit',
      'goldenRuleKB',
      'noSweepHits',
      'offhandShield',
    ]);
    this.techniques = new Map();
  }

  registerTechnique(name, handler, enabled = true) {
    this.techniques.set(name, handler);
    if (enabled) this.enabledTechniques.add(name);
  }

  hasTechnique(name) {
    return this.enabledTechniques.has(name);
  }

  setTechniqueEnabled(name, enabled) {
    if (enabled) this.enabledTechniques.add(name);
    else this.enabledTechniques.delete(name);
  }

  setHumanAim(options = {}) {
    if (typeof options.enabled === 'boolean') {
      this.humanAim.enabled = options.enabled;
    }
    if (typeof options.missMultiplier === 'number' && Number.isFinite(options.missMultiplier)) {
      this.humanAim.missMultiplier = clamp(options.missMultiplier, 0, 3);
    }
  }

  setSprintState(active) {
    if (active && !this.isSprinting) {
      this.sprintStartedAt = Date.now();
    }
    this.isSprinting = active;
    this.bot.setControlState('sprint', active);
  }

  /**
   * Accepts a single username or an array of usernames for 1vN outnumbered combat.
   * @param {string | string[]} targets
   */
  setTarget(targets) {
    const list = Array.isArray(targets) ? targets : [targets];
    if (this.bot.targetSystem) {
      this.bot.targetSystem.setTargets(list);
      this.targetUsername = this.bot.targetSystem.getTargetUsername();
      this.target = this.bot.targetSystem.getTargetEntity();
    } else {
      this.targetUsername = list[0] || '';
      this.target = this.bot.players[this.targetUsername]?.entity || null;
    }
    this.ai.resetOpponentLog();
  }

  startAttacking() {
    this.inCombat = true;
    this.following = true;
    this.comboStreak = 0;
    this.consecutiveHitsLanded = 0;
    this.consecutiveHitsTaken = 0;
    this.sprintHitsSinceCrit = 0;
    this.critsSinceSprintHit = 0;
    this.recentTradeBalance = 0;
    this.aimInitialized = false;
  }

  stopTemporarily() {
    this.inCombat = true;
    this.isSprinting = false;
    this.bot.clearControlStates();
  }

  stop() {
    this.inCombat = false;
    this.following = false;
    this.mode = 'idle';
    this.targetUsername = '';
    this.target = null;
    this.bot.targetSystem?.clear();
    this.consecutiveHitsLanded = 0;
    this.consecutiveHitsTaken = 0;
    this.comboStreak = 0;
    this.hitsTakenCount = 0;
    this.sprintHitsSinceCrit = 0;
    this.critsSinceSprintHit = 0;
    this.lastCritAt = 0;
    this.recentTradeBalance = 0;
    this.isSprinting = false;
    this.sprintStartedAt = 0;
    this.hopMomentumUntil = 0;
    this.wTapUntil = 0;
    this.sTapUntil = 0;
    this.hitSelectUntil = 0;
    this.delayedSprintHitUntil = 0;
    this.jumpResetTicks = 0;
    this.doubleCritReady = false;
    this.doubleCritUntil = 0;
    this.reverseDeflectWindow = false;
    this.reverseDeflectUntil = 0;
    this.pCritAvailable = false;
    this.crouchDodgeUntil = 0;
    this.hopPhaseUntil = 0;
    this.hopWaitingJump = false;
    this.flyoutUntil = 0;
    this.baitUntil = 0;
    this.waitForEnemyCritUntil = 0;
    this.prussoHitSelectUntil = 0;
    this.comboBreakUntil = 0;
    this.strafeDirection = null;
    this.strafeUntil = 0;
    this.aimInitialized = false;
    this.aimVelYaw = 0;
    this.aimVelPitch = 0;
    this.aimSlipUntil = 0;
    this.prevTargetVel = null;
    this.prevTargetId = null;
    this.bot.clearControlStates();
  }

  getHeldWeaponCooldown() {
    const name = this.bot.heldItem?.name;
    if (!name) return DEFAULT_COOLDOWN_MS;
    return WEAPON_COOLDOWNS[name] || DEFAULT_COOLDOWN_MS;
  }

  getCooldownProgress() {
    return Math.min(1.0, (Date.now() - this.lastAttackAt) / this.getHeldWeaponCooldown());
  }

  getTargetHurtTimeRemaining() {
    const elapsed = Date.now() - this.lastHitLandedOnTarget;
    return Math.max(0, HURT_TIMER_MS + HURT_TIMER_BUFFER_MS - elapsed);
  }

  onEntitySwing(entity) {
    if (!this.inCombat || !entity) return;
    if (this.target && entity.id === this.target.id) {
      this.ai.onTargetSwing(entity);
    }
  }

  onEntityHurt(entity) {
    if (!this.inCombat || !entity) return;
    const now = Date.now();

    if (entity.id === this.bot.entity?.id) {
      const wasTrading = now - this.lastHitLandedOnTarget < 950;
      this.lastHurtAt = now;
      this.consecutiveHitsTaken += 1;
      this.consecutiveHitsLanded = 0;
      this.comboStreak = 0;
      this.hitsTakenCount += 1;
      this.critsSinceSprintHit = 0;
      this.recentTradeBalance = Math.max(-5, this.recentTradeBalance - 1);
      this.doubleCritReady = false;
      this.pCritAvailable = true;

      // Note 8 & Note 13: Enemy hit landed — immediately cancel wait timers so we counter-hit!
      this.waitForEnemyCritUntil = 0;
      this.prussoHitSelectUntil = 0;
      this.baitUntil = 0;

      // Reverse Deflection window
      if (this.hasTechnique('reverseDeflect') && now - this.lastHitLandedOnTarget < 420) {
        this.reverseDeflectWindow = true;
        this.reverseDeflectUntil = now + 450;
      }

      // Note 1: Smart selective Jump-Reset (high chance in active trades / vs crits / when cooldown >= 45%; skip when combo-locked >= 3 or spacing)
      const hurtDist =
        this.target?.position && this.bot.entity?.position
          ? this.bot.entity.position.distanceTo(this.target.position)
          : Infinity;
      const enemyAttackWasCrit = Boolean(
        this.target && !this.target.onGround && (this.target.velocity?.y ?? 0) < -0.07
      );
      const cooldownNow = this.getCooldownProgress();
      const shouldSmartJumpReset =
        this.hasTechnique('jumpReset') &&
        hurtDist <= 3.25 &&
        this.consecutiveHitsTaken <= 2 &&
        this.bot.entity?.onGround &&
        this.isSprinting &&
        now >= this.comboBreakUntil &&
        now >= this.sTapUntil &&
        now >= this.baitUntil &&
        !this.bot.isEating &&
        !this.bot.commonsense?.isDoingTask;

      if (shouldSmartJumpReset) {
        const jrChance =
          wasTrading || enemyAttackWasCrit || (cooldownNow >= 0.45 && hurtDist <= 3.0)
            ? 0.92
            : hurtDist <= 2.85
              ? 0.55
              : 0.25;
        if (Math.random() < jrChance) {
          this.jumpResetTicks = 2;
        }
      }

      // Note 11: Mid-Trade Hit-Select & S-Tap spacing reaction (never lock out fast Jump-Reset counters!)
      if (!this.bot.entity?.onGround || this.jumpResetTicks > 0) {
        this.hitSelectUntil = this.jumpResetTicks > 0 && cooldownNow < 0.80 ? now + 140 : 0;
      } else if (
        this.hasTechnique('hitSelect') &&
        this.target?.position &&
        this.bot.entity?.position
      ) {
        const dist = this.bot.entity.position.distanceTo(this.target.position);
        if (dist <= 3.3 && (wasTrading || now - this.lastAttackAt > 220)) {
          this.hitSelectUntil = now + 380;
          if (this.hasTechnique('sTap') && dist < 2.35) {
            this.sTapUntil = Math.max(this.sTapUntil, now + 115);
          }
        }
      }

      if (this.hasTechnique('crouchDodge') && this.ai.opponentStyle === 'crit_spammer') {
        this.crouchDodgeUntil = now + 45;
      }
      return;
    }

    if (this.target && entity.id === this.target.id) {
      this.lastTargetHurtAt = now;
      this.consecutiveHitsTaken = 0;
    }
  }

  isTargetAimingAtBot(botPos, targetEntity) {
    if (!botPos || !targetEntity?.position || typeof targetEntity.yaw !== 'number') {
      return false;
    }
    const dx = botPos.x - targetEntity.position.x;
    const dz = botPos.z - targetEntity.position.z;
    const angleToBot = Math.atan2(-dx, -dz);
    const diff = Math.abs(normalizeAngle(targetEntity.yaw - angleToBot));
    return diff < 0.35;
  }

  isEntityInCobweb(entity) {
    if (!entity?.position || !this.bot.blockAt) return false;
    return [
      entity.position,
      entity.position.offset(0, -1, 0),
      entity.position.offset(0, 1, 0),
    ].some((p) => this.bot.blockAt(p)?.name?.includes('cobweb'));
  }

  getGamesense() {
    const now = Date.now();

    if (this.bot.targetSystem?.hasTargets()) {
      this.targetUsername = this.bot.targetSystem.selectBestTarget();
      this.target = this.bot.targetSystem.getTargetEntity();
    } else if (this.targetUsername) {
      this.target = this.bot.players[this.targetUsername]?.entity || null;
    }

    const targetEntity = this.target;
    const botPos = this.bot.entity?.position || null;
    const targetPos = targetEntity?.position || null;
    const distance = botPos && targetPos ? botPos.distanceTo(targetPos) : Infinity;

    const botVelY = this.bot.entity?.velocity?.y ?? 0;
    const botOnGround = Boolean(this.bot.entity?.onGround);
    const isFallingForCrit = !botOnGround && botVelY < -0.07;

    const targetVelY = targetEntity?.velocity?.y ?? 0;
    const targetOnGround = Boolean(targetEntity?.onGround ?? true);
    const targetAirborne = Boolean(targetEntity && !targetOnGround && Math.abs(targetVelY) > 0.05);
    const targetFalling = Boolean(targetEntity && !targetOnGround && targetVelY < -0.08);
    const targetRising = Boolean(targetEntity && !targetOnGround && targetVelY > 0.1);
    const targetLanding = Boolean(targetEntity && !targetOnGround && targetVelY < -0.14);

    const offHandItem = this.bot.inventory?.slots?.[45] || null;
    const isBusy = Boolean(
      this.bot.commonsense?.isDoingTask ||
      this.bot.isEating ||
      this.bot.utils?.isPotting
    );

    const targetShielding = Boolean(
      targetEntity &&
      targetEntity.metadata?.[8] === 3 &&
      targetEntity.equipment?.[1]?.name === 'shield'
    );

    const cooldownProgress = this.getCooldownProgress();
    const cooldownReady = cooldownProgress >= COOLDOWN_THRESHOLD && this.getTargetHurtTimeRemaining() === 0;
    const pickHitReady = cooldownProgress >= PICK_HIT_THRESHOLD && cooldownProgress < 0.90;
    const weakHitReady = cooldownProgress >= WEAK_HIT_THRESHOLD;
    const targetAimingAtMe = this.isTargetAimingAtBot(botPos, targetEntity);
    const recentlyHit = now - this.lastHurtAt < 450;
    const holdingCombo = this.consecutiveHitsLanded >= 1 && !recentlyHit;
    const sprintRampMs = this.isSprinting ? now - this.sprintStartedAt : 0;

    if (now > this.doubleCritUntil) this.doubleCritReady = false;
    if (now > this.reverseDeflectUntil) this.reverseDeflectWindow = false;

    const baseCtx = {
      now,
      botPos,
      botVelY,
      botOnGround,
      isFallingForCrit,
      sprintRampMs,
      targetEntity,
      targetPos,
      targetVelY,
      targetOnGround,
      targetAirborne,
      targetFalling,
      targetRising,
      targetLanding,
      targetInCobweb: this.isEntityInCobweb(targetEntity),
      targetAimingAtMe,
      distance,
      roundedDistance: Number.isFinite(distance) ? Math.round(distance) : Infinity,
      isBusy,
      isEating: Boolean(this.bot.isEating),
      doingTask: Boolean(this.bot.commonsense?.isDoingTask),
      hasOffHandShield: offHandItem?.name === 'shield',
      targetShielding,
      cooldownProgress,
      cooldownReady,
      pickHitReady,
      weakHitReady,
      recentlyHit,
      holdingCombo,
      vitality: (this.bot.health ?? 20) + (this.bot.food ?? 20) + (this.bot.foodSaturation ?? 5),
    };

    const tactics = this.ai.decideTactics(baseCtx);
    this.mode = tactics.mode;

    if (tactics.triggerFlyout && this.hasTechnique('flyout')) {
      this.flyoutUntil = now + 220;
      this.lastFlyoutAt = now;
    }

    if (tactics.triggerBait && this.hasTechnique('baitWhiff')) {
      this.baitUntil = now + 110;
    }

    if (tactics.waitForEnemyCrit && now - this.lastWaitForCritArmAt > 900) {
      this.waitForEnemyCritUntil = now + 150;
      this.lastWaitForCritArmAt = now;
    }

    if (tactics.usePrussoHitSelect && this.hasTechnique('prussoHitSelect') && now - this.lastPrussoArmAt > 900) {
      this.prussoHitSelectUntil = now + 135;
      this.lastPrussoArmAt = now;
    }

    if (tactics.useComboBreakReset && this.hasTechnique('comboBreak') && now - this.lastComboBreakAt > 950) {
      this.comboBreakUntil = now + 165;
      this.lastComboBreakAt = now;
    }

    if (tactics.delaySprintHit && now > this.delayedSprintHitUntil && now - this.lastAttackAt > 500) {
      this.delayedSprintHitUntil = now + 130;
    }

    return {
      ...baseCtx,
      ...tactics,
    };
  }

  /**
   * Trigger a realistic, rare Tier-1 human aim slip ONLY under hard stress.
   */
  maybeTriggerHumanSlip(ctx, lateralAccel, rawYawDiff) {
    if (!this.humanAim.enabled || this.humanAim.missMultiplier <= 0) return;
    if (ctx.now < this.aimSlipUntil) return;
    if (ctx.now - this.lastAimSlipAt < 1800) return;
    if (ctx.distance > 3.2) return;

    const mult = this.humanAim.missMultiplier;
    let slipChance = 0;

    if (lateralAccel > 0.22 && ctx.distance < 2.65) {
      slipChance = 0.085 * mult;
    } else if (ctx.distance < 1.75 || (ctx.mode === 'doubleCrit' && ctx.distance < 2.1)) {
      slipChance = 0.075 * mult;
    } else if (ctx.recentlyHit && !ctx.botOnGround) {
      slipChance = 0.06 * mult;
    } else if (Math.abs(rawYawDiff) > 0.95) {
      slipChance = 0.08 * mult;
    }

    if (slipChance > 0 && Math.random() < slipChance) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.aimSlipYaw = side * (0.24 + Math.random() * 0.11);
      this.aimSlipPitch = (Math.random() - 0.5) * 0.14;
      this.aimSlipUntil = ctx.now + 130;
      this.lastAimSlipAt = ctx.now;
    }
  }

  /**
   * Tier-1 Humanoid Spring-Damped Aim Controller.
   */
  updateAim(ctx) {
    if (ctx.isBusy || !ctx.targetPos || !ctx.botPos || !this.bot.entity) return;

    const curEntityYaw = typeof this.bot.entity.yaw === 'number' ? this.bot.entity.yaw : 0;
    const curEntityPitch = typeof this.bot.entity.pitch === 'number' ? this.bot.entity.pitch : 0;

    if (!this.aimInitialized) {
      this.aimYaw = curEntityYaw;
      this.aimPitch = curEntityPitch;
      this.aimVelYaw = 0;
      this.aimVelPitch = 0;
      this.aimInitialized = true;
    } else if (Math.abs(normalizeAngle(curEntityYaw - this.aimYaw)) > 0.65) {
      this.aimYaw = curEntityYaw;
      this.aimPitch = curEntityPitch;
    }

    const vel = ctx.targetEntity?.velocity;
    const targetId = ctx.targetEntity?.id ?? null;
    let lateralAccel = 0;
    if (vel && this.prevTargetVel && this.prevTargetId === targetId) {
      lateralAccel = Math.hypot(vel.x - this.prevTargetVel.x, vel.z - this.prevTargetVel.z);
    }
    this.prevTargetVel = vel ? { x: vel.x, y: vel.y, z: vel.z } : null;
    this.prevTargetId = targetId;

    this.aimNoisePhase += 0.24;

    let aimHeight = 1.32 + Math.sin(this.aimNoisePhase * 0.65) * 0.11;
    if (ctx.targetRising) aimHeight += 0.14;
    else if (ctx.useCrouchDodge || ctx.distance < 1.8) aimHeight -= 0.08;

    const leadDamp = lateralAccel > 0.18 ? 0.25 : 1.0;
    const leadScale = (ctx.targetRetreating ? 0.80 : 0.55) * leadDamp;
    const leadX = vel ? vel.x * leadScale : 0;
    const leadZ = vel ? vel.z * leadScale : 0;
    const aimPoint = ctx.targetPos.offset(leadX, aimHeight, leadZ);

    const eyeHeight = this.bot.entity.eyeHeight ?? (this.bot.controlState?.sneak ? 1.27 : 1.62);
    const dx = aimPoint.x - ctx.botPos.x;
    const dy = aimPoint.y - (ctx.botPos.y + eyeHeight);
    const dz = aimPoint.z - ctx.botPos.z;
    const groundDist = Math.hypot(dx, dz);

    const idealYaw = Math.atan2(-dx, -dz);
    const idealPitch = clamp(Math.atan2(dy, Math.max(0.05, groundDist)), -1.45, 1.45);

    const rawYawDiff = normalizeAngle(idealYaw - this.aimYaw);

    if (!this.humanAim.enabled) {
      this.aimYaw = idealYaw;
      this.aimPitch = idealPitch;
      this.aimErrorYaw = 0;
      this.aimErrorPitch = 0;
      this.bot.lookAt(aimPoint, true);
      return;
    }

    this.maybeTriggerHumanSlip(ctx, lateralAccel, rawYawDiff);

    const slipActive = ctx.now < this.aimSlipUntil;
    const targetYaw = slipActive ? normalizeAngle(idealYaw + this.aimSlipYaw) : idealYaw;
    const targetPitch = slipActive ? clamp(idealPitch + this.aimSlipPitch, -1.45, 1.45) : idealPitch;

    const errYaw = normalizeAngle(targetYaw - this.aimYaw);
    const errPitch = targetPitch - this.aimPitch;
    const absErr = Math.abs(errYaw);

    let stiffnessYaw = 0.72;
    let dampingYaw = 0.14;
    let maxStepYaw = 0.50;

    if (absErr > 0.90) {
      stiffnessYaw = 0.66;
      dampingYaw = 0.22;
      maxStepYaw = 1.05;
    } else if (absErr > 0.30) {
      stiffnessYaw = 0.64;
      dampingYaw = 0.18;
      maxStepYaw = 0.72;
    }

    const stiffnessPitch = 0.62;
    const dampingPitch = 0.16;
    const maxStepPitch = 0.55;

    const stepYaw = clamp(this.aimVelYaw * dampingYaw + errYaw * stiffnessYaw, -maxStepYaw, maxStepYaw);
    const stepPitch = clamp(this.aimVelPitch * dampingPitch + errPitch * stiffnessPitch, -maxStepPitch, maxStepPitch);
    this.aimVelYaw = stepYaw;
    this.aimVelPitch = stepPitch;

    const microYaw = absErr < 0.22 ? Math.sin(this.aimNoisePhase * 1.9) * 0.008 : 0;
    const microPitch = Math.abs(errPitch) < 0.22 ? Math.cos(this.aimNoisePhase * 1.3) * 0.006 : 0;

    this.aimYaw = normalizeAngle(this.aimYaw + stepYaw + microYaw);
    this.aimPitch = clamp(this.aimPitch + stepPitch + microPitch, -1.48, 1.48);

    const eyePos = ctx.botPos.offset(0, eyeHeight, 0);
    const lookPoint = eyePos.offset(
      -Math.sin(this.aimYaw) * Math.cos(this.aimPitch) * 3,
      Math.sin(this.aimPitch) * 3,
      -Math.cos(this.aimYaw) * Math.cos(this.aimPitch) * 3
    );
    this.bot.lookAt(lookPoint, true);

    this.aimErrorYaw = Math.abs(normalizeAngle(idealYaw - this.aimYaw));
    this.aimErrorPitch = Math.abs(idealPitch - this.aimPitch);
  }

  /**
   * Momentum-aware, trade-winning strafe controller:
   * - Zero diagonal walking when locking pure straight-line combos or approaches
   * - Snappy lateral steps when stealing trade angles, dodging rushes/crits, flanking shields, or escaping 1vN
   */
  updateStrafe(ctx) {
    if (!ctx.useStrafe && !(ctx.crowd?.isOutnumbered && ctx.crowd.escapeVector)) {
      this.clearStrafe();
      return;
    }

    if (ctx.crowd?.isOutnumbered && ctx.crowd.escapeVector && this.bot.entity) {
      const yaw = this.bot.entity.yaw;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const dotRight = ctx.crowd.escapeVector.x * rightX + ctx.crowd.escapeVector.z * rightZ;
      this.strafeDirection = dotRight >= 0 ? 'right' : 'left';
      this.strafeUntil = ctx.now + 200;
      this.bot.setControlState('left', this.strafeDirection === 'left');
      this.bot.setControlState('right', this.strafeDirection === 'right');
      return;
    }

    if (ctx.flankerClose) {
      if (ctx.now >= this.strafeUntil || !this.strafeDirection) {
        this.strafeDirection = this.strafeDirection === 'left' ? 'right' : 'left';
        this.strafeUntil = ctx.now + 460;
      }
    } else if (ctx.mode === 'shieldBreak' || ctx.useDCritBackStab) {
      // Keep consistent flank direction to slip behind shields / back-stabs
      if (!this.strafeDirection || ctx.now >= this.strafeUntil) {
        this.strafeDirection = this.strafeDirection || (Math.random() < 0.5 ? 'left' : 'right');
        this.strafeUntil = ctx.now + 360;
      }
    } else if (
      this.hasTechnique('deflectStrafe') &&
      ctx.now - this.lastDeflectAt > 250
    ) {
      this.strafeDirection = this.strafeDirection === 'left' ? 'right' : 'left';
      this.strafeUntil = ctx.now + 260;
      this.lastDeflectAt = ctx.now;
    } else if (!this.strafeDirection || ctx.now >= this.strafeUntil) {
      this.strafeDirection = this.strafeDirection === 'left' ? 'right' : 'left';
      this.strafeUntil = ctx.now + 260;
    }

    this.bot.setControlState('left', this.strafeDirection === 'left');
    this.bot.setControlState('right', this.strafeDirection === 'right');
  }

  clearStrafe() {
    this.strafeDirection = null;
    this.strafeUntil = 0;
    this.bot.setControlState('left', false);
    this.bot.setControlState('right', false);
  }

  /**
   * Note 4, 6 & 7: 20Hz-aligned post-hit sprint reset selector.
   * Immediately drops sprint/forward after landing a grounded hit so at least 1-2 physics
   * ticks reset sprint cleanly before rebuilding full sprint KB for the next swing.
   */
  schedulePostHitTap(ctx) {
    if (ctx.useSprintCrit || ctx.useSprintSweep || ctx.useDCritBackStab) {
      return;
    }

    const ping = this.bot.players[this.targetUsername]?.ping || 0;
    const dist = ctx.distance;
    const pingOffset = ping < 50 ? 0 : ping < 100 ? 15 : ping < 200 ? 30 : 45;

    if (
      this.hasTechnique('sTap') &&
      (ctx.opponentJumpResetDetected || dist <= 2.35 || (this.consecutiveHitsLanded >= 2 && dist <= 2.48))
    ) {
      const sDuration = Math.min(185, (dist <= 1.85 ? 155 : 130) + pingOffset);
      this.sTapUntil = ctx.now + sDuration;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
      return;
    }

    if (this.hasTechnique('pausingWTap') && dist <= 2.68) {
      this.wTapUntil = ctx.now + 125 + pingOffset;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      return;
    }

    if (this.hasTechnique('wTap')) {
      this.wTapUntil = ctx.now + 90 + pingOffset;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
    }
  }

  updateMovement(ctx) {
    if (!this.following || !this.inCombat || ctx.isEating || !ctx.targetPos || !ctx.botPos) {
      return;
    }

    if (ctx.mode === 'flyout' && ctx.now < this.flyoutUntil) {
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
      this.bot.setControlState('jump', ctx.botOnGround);
      this.updateStrafe(ctx);
      return;
    }

    const shouldSneak =
      this.hasTechnique('crouchDodge') &&
      (ctx.now < this.crouchDodgeUntil || ctx.useCrouchDodge);
    this.bot.setControlState('sneak', shouldSneak);

    // 1. Vertical jump decisions (disciplined timed crits + true runner lunges — NO random approach jumps!)
    const readyForOptimalLunge =
      ctx.sprintRampMs >= 140 ||
      ctx.now < this.hopMomentumUntil ||
      ctx.distance > 4.6;

    const wantsCritMode =
      ctx.mode === 'crit' || ctx.mode === 'doubleCrit' || ctx.useHopCrit;
    const canJumpCritNow =
      wantsCritMode && (ctx.safeToJumpCrit || ctx.useNoKBCrit || this.doubleCritReady);

    // Jump at >=40% cooldown (or >=35% when chaining doubleCrit) so apex + fall aligns with 95-100% sword charge
    if (this.jumpResetTicks > 0) {
      this.jumpResetTicks -= 1;
      this.bot.setControlState('jump', true);
    } else if (
      canJumpCritNow &&
      ctx.botOnGround &&
      (ctx.cooldownProgress >= 0.40 || (this.doubleCritReady && ctx.cooldownProgress >= 0.35)) &&
      ctx.distance <= 3.0
    ) {
      if (ctx.useHopCrit && !this.hopWaitingJump && ctx.distance > 2.45) {
        this.hopWaitingJump = true;
        this.hopPhaseUntil = ctx.now + 50;
        this.hopMomentumUntil = ctx.now + 700;
        this.bot.setControlState('jump', false);
      } else {
        this.hopWaitingJump = false;
        this.bot.setControlState('jump', true);
      }
    } else if (
      ctx.useLunge &&
      ctx.targetActivelyRunning &&
      ctx.botOnGround &&
      readyForOptimalLunge &&
      ctx.distance > 3.9 &&
      !ctx.doingTask
    ) {
      this.bot.setControlState('jump', true);
    } else {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', false);
    }

    // 2. Horizontal movement (edge-of-reach spacing + pure straight-line sprint bursts)
    const inBait = ctx.now < this.baitUntil;
    const inComboBreak = ctx.now < this.comboBreakUntil;
    const isPassThroughDoubleCrit =
      (ctx.mode === 'doubleCrit' && ctx.distance <= 1.65) || ctx.useDCritBackStab;
    const inSTap =
      this.hasTechnique('sTap') &&
      (ctx.now < this.sTapUntil || (ctx.useSTapDeflect && ctx.distance <= 2.25)) &&
      ctx.distance < STAP_MAX_DISTANCE;
    const closeSpacingFloor = wantsCritMode ? 1.75 : 2.26;
    const inTooCloseSTap =
      this.hasTechnique('sTap') &&
      ctx.distance < closeSpacingFloor &&
      !ctx.targetActivelyRunning &&
      !ctx.targetBackingInCombo &&
      !isPassThroughDoubleCrit &&
      (wantsCritMode || ctx.cooldownProgress < 0.62);

    const inWTap = ctx.now < this.wTapUntil;
    const inDelayedSprintWait = ctx.now < this.delayedSprintHitUntil;
    const inHopPause = this.hopWaitingJump && ctx.now < this.hopPhaseUntil;

    // On downward crit fall, sprint MUST be false so Minecraft registers 1.5x crit instead of sprint hit!
    const dropSprintForCrit =
      wantsCritMode &&
      !ctx.botOnGround &&
      (ctx.isFallingForCrit || ctx.botVelY < 0.02);

    const inWReleaseCrit =
      this.hasTechnique('wReleaseCrit') &&
      !ctx.useNoKBCrit &&
      !ctx.useSprintCrit &&
      !isPassThroughDoubleCrit &&
      (ctx.mode === 'crit' || ctx.mode === 'doubleCrit') &&
      !ctx.botOnGround &&
      (ctx.distance <= 2.25 || ctx.isFallingForCrit);

    // Hold max-reach sweet-spot (2.52 - 2.90) early in cooldown (< 56%), then full-sprint into hit!
    const inMaxComboHold =
      !wantsCritMode &&
      (ctx.useMaxComboSpacing || (ctx.mode === 'combo' && ctx.botOnGround)) &&
      ctx.cooldownProgress < 0.56 &&
      ctx.distance < ctx.sweetSpotMin &&
      !ctx.targetBackingInCombo &&
      !ctx.targetActivelyRunning;

    if (ctx.distance >= STAP_TOO_FAR_DISTANCE) {
      this.sTapUntil = 0;
      this.comboBreakUntil = 0;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask);
    } else if (inBait || inComboBreak || inSTap || inTooCloseSTap) {
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
    } else if (inHopPause || inWTap || inDelayedSprintWait || inWReleaseCrit || inMaxComboHold) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
    } else if (ctx.useStraightLine || ctx.aggressiveRush || isPassThroughDoubleCrit || ctx.distance > ctx.sweetSpotMax) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask && !dropSprintForCrit);
    } else {
      const moveForward = ctx.distance > ctx.sweetSpotMin;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', moveForward);
      this.setSprintState(!ctx.doingTask && moveForward && !dropSprintForCrit);
    }

    // 3. Technique-only strafing (zero random diagonal walking)
    if (ctx.useStrafe || (ctx.crowd?.isOutnumbered && ctx.crowd.escapeVector)) {
      this.updateStrafe(ctx);
    } else {
      this.clearStrafe();
    }
  }

  shouldSwingNow(ctx) {
    if (ctx.distance > MAX_ATTACK_REACH) return false;
    if (ctx.mode === 'flyout') return false;

    const canPickHit = this.hasTechnique('pickHit') && ctx.usePickHit && ctx.pickHitReady;
    const canWeakHit = this.hasTechnique('weakHit') && ctx.useWeakHit && ctx.weakHitReady;
    if (!ctx.cooldownReady && !canPickHit && !canWeakHit) return false;

    if (ctx.allowHitSelect && ctx.now < this.hitSelectUntil) return false;

    // Note 8: Brief hold while waiting for opponent's falling crit (clears on hit)
    if (ctx.now < this.waitForEnemyCritUntil) return false;

    // Note 13: Prusso Hit-Select — let opponent hit us mid-air, then slam them while falling
    if (ctx.now < this.prussoHitSelectUntil && !ctx.recentlyHit && ctx.botVelY > -0.24) {
      return false;
    }

    if (ctx.now < this.delayedSprintHitUntil) return false;

    if (
      this.hasTechnique('goldenRuleKB') &&
      ctx.goldenRuleHoldSprintHit &&
      ctx.botOnGround &&
      ctx.distance < 2.85
    ) {
      return false;
    }

    // Strictly time crits on downward fall (pure jump timing via setControlState, no packets)
    const wantsTimedCrit =
      ctx.mode === 'crit' ||
      ctx.mode === 'doubleCrit' ||
      ctx.useHopCrit;
    if (wantsTimedCrit && !ctx.botOnGround && !ctx.isFallingForCrit) {
      if (!ctx.targetActivelyRunning && !ctx.usePickHit && ctx.distance <= MAX_ATTACK_REACH) {
        return false;
      }
    }

    if (this.hasTechnique('uppercut') && (ctx.targetLanding || ctx.targetRising) && ctx.distance <= MAX_ATTACK_REACH) {
      return true;
    }

    return true;
  }

  async tryAttack(ctx) {
    if (!this.inCombat || this.isAttacking || this.isBreakingShield || ctx.isBusy) return;
    if (!ctx.targetEntity || !ctx.botPos) return;
    if (!this.shouldSwingNow(ctx)) return;

    // Tier-1 Humanoid FOV & Whiff Check
    if (this.humanAim.enabled && this.aimInitialized) {
      const hitboxHalfAngle = Math.atan2(0.42, Math.max(0.8, ctx.distance));
      const hitboxCone = Math.max(0.21, hitboxHalfAngle + 0.06);
      const slipActive = ctx.now < this.aimSlipUntil;
      const offYaw = this.aimErrorYaw > hitboxCone;
      const offPitch = this.aimErrorPitch > Math.max(0.34, hitboxCone * 1.4);

      if (!slipActive && (this.aimErrorYaw > hitboxCone + 0.14 || this.aimErrorPitch > 0.50)) {
        return;
      }

      if (slipActive || offYaw || offPitch) {
        this.lastAttackAt = ctx.now;
        this.missedSwings += 1;
        this.aimSlipUntil = 0;
        this.consecutiveHitsLanded = 0;
        this.bot.swingArm?.('right', true);
        return;
      }
    }

    this.isAttacking = true;
    this.lastAttackAt = ctx.now;
    try {
      if (
        this.hasTechnique('offhandShield') &&
        this.bot.isUsingHeldItem &&
        (ctx.hasOffHandShield || this.bot.heldItem?.name === 'shield')
      ) {
        this.bot.deactivateItem();
      }

      const isSword = (this.bot.heldItem?.name || '').includes('sword');
      const isCritStrike = !ctx.botOnGround && ctx.isFallingForCrit;

      if (isCritStrike) {
        // Minecraft 1.9+/1.21 cancels crits if isSprinting is true — release sprint cleanly!
        this.setSprintState(false);
      } else if (this.hasTechnique('noSweepHits') && isSword && ctx.botOnGround && !ctx.useSprintSweep) {
        // Note 7: Zero accidental sweep hits — ensure full sprint KB on grounded sword hits
        this.bot.setControlState('back', false);
        this.bot.setControlState('forward', true);
        this.setSprintState(true);
      }

      const wasCritHit = isCritStrike;

      await this.bot.attack(ctx.targetEntity);
      this.landedSwings += 1;
      this.lastHitLandedOnTarget = Date.now();
      this.consecutiveHitsLanded += 1;
      this.consecutiveHitsTaken = 0;
      this.comboStreak += 1;
      this.recentTradeBalance = Math.min(5, this.recentTradeBalance + 1);
      this.pCritAvailable = false;
      this.reverseDeflectWindow = false;
      this.waitForEnemyCritUntil = 0;
      this.prussoHitSelectUntil = 0;

      if (wasCritHit) {
        this.critsSinceSprintHit += 1;
        this.sprintHitsSinceCrit = 0;
        this.lastCritAt = this.lastHitLandedOnTarget;
      } else {
        this.sprintHitsSinceCrit += 1;
        this.critsSinceSprintHit = 0;
      }

      if (this.bot.targetSystem) {
        this.bot.targetSystem.recordHitDealt(this.targetUsername, wasCritHit ? 9 : 6);
      }

      if (wasCritHit && this.hasTechnique('doubleCrit') && this.critsSinceSprintHit < 3) {
        this.doubleCritReady = true;
        this.doubleCritUntil = Date.now() + 950;
      } else {
        this.doubleCritReady = false;
      }

      if (!wasCritHit && ctx.targetAimingAtMe && ctx.enemyOnCooldown) {
        this.ai.deflectSuccesses += 1;
      }

      if (ctx.botOnGround) {
        this.schedulePostHitTap(ctx);
      }

      if (this.hasTechnique('offhandShield') && ctx.hasOffHandShield && !ctx.aggressiveRush && !ctx.crowd?.isOutnumbered) {
        this.bot.activateItem(true);
      }
    } catch (err) {
      console.error(`[${this.bot.username}] Attack error:`, err?.message || err);
    } finally {
      this.isAttacking = false;
    }
  }

  async checkAndBreakShield(ctx) {
    if (this.isBreakingShield || !this.inCombat) return;
    if (ctx.isBusy || !ctx.targetEntity || ctx.distance > 3.4) return;
    if (!ctx.targetShielding || ctx.shieldDisabled || this.bot.isUsingHeldItem) return;

    const axe =
      this.bot.utils?.getBestAxe?.() ||
      this.bot.inventory.items().find((item) => item.name.includes('axe') && !item.name.includes('pickaxe'));
    if (!axe) return;

    this.isBreakingShield = true;
    try {
      await this.bot.equip(axe, 'hand');
      if (this.inCombat && this.target && this.bot.entity.position.distanceTo(this.target.position) <= 3.3) {
        await this.bot.lookAt(this.target.position.offset(0, 1.35, 0), true);
        await this.bot.waitForTicks(2);
        await this.bot.attack(this.target, true);
        this.ai.markTargetShieldDisabled(5000);
      }

      if (!this.bot.isEating) {
        await this.bot.waitForTicks(1);
        await this.bot.utils?.equipWeapon(true);
      }
    } catch (err) {
      console.error(`[${this.bot.username}] Shield break error:`, err?.message || err);
    } finally {
      this.isBreakingShield = false;
    }
  }

  tick() {
    if (!this.inCombat && !this.following) return;

    const ctx = this.getGamesense();

    this.ai.manageKitAndSurvival(ctx);
    this.checkAndBreakShield(ctx);

    for (const [name, handler] of this.techniques.entries()) {
      if (!this.enabledTechniques.has(name)) continue;
      Promise.resolve(handler(ctx)).catch((err) => {
        console.error(`[${this.bot.username}] Technique "${name}" error:`, err?.message || err);
      });
    }

    this.updateAim(ctx);
    this.updateMovement(ctx);
    this.tryAttack(ctx);
  }
}

function loadCombatPlugin(bot) {
  bot.combat = new Combat(bot);
}

module.exports = loadCombatPlugin;
module.exports.Combat = Combat;

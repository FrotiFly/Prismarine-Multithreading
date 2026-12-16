/**
 * MANDATORY REFERENCE: `../sword gamesense.txt`
 * Whenever changing anything in this file, ALWAYS reference `sword gamesense.txt`
 * first to verify what you are doing, check exact 1.9+/1.21 Sword PvP mechanics,
 * spacing/timing laws, and counter matrices, and confirm what the bot should aim for.
 */

const CombatAI = require('./CombatAI.js');
const { HealingEngine } = require('./HealingEngine.js');

const WEAPON_TABLE = {
  // Swords (Attack Speed 1.6 -> 625ms)
  wooden_sword:    { cooldownMs: 625,  attackSpeed: 1.6,  damage: 4,   category: 'sword' },
  golden_sword:    { cooldownMs: 625,  attackSpeed: 1.6,  damage: 4,   category: 'sword' },
  stone_sword:     { cooldownMs: 625,  attackSpeed: 1.6,  damage: 5,   category: 'sword' },
  copper_sword:    { cooldownMs: 625,  attackSpeed: 1.6,  damage: 5,   category: 'sword' },
  iron_sword:      { cooldownMs: 625,  attackSpeed: 1.6,  damage: 6,   category: 'sword' },
  diamond_sword:   { cooldownMs: 625,  attackSpeed: 1.6,  damage: 7,   category: 'sword' },
  netherite_sword: { cooldownMs: 625,  attackSpeed: 1.6,  damage: 8,   category: 'sword' },

  // Axes (Wooden/Stone 0.8 -> 1250ms, Copper/Iron 0.9 -> 1111ms, Golden/Diamond/Netherite 1.0 -> 1000ms)
  wooden_axe:      { cooldownMs: 1250, attackSpeed: 0.8,  damage: 7,   category: 'axe' },
  stone_axe:       { cooldownMs: 1250, attackSpeed: 0.8,  damage: 9,   category: 'axe' },
  copper_axe:      { cooldownMs: 1111, attackSpeed: 0.9,  damage: 9,   category: 'axe' },
  golden_axe:      { cooldownMs: 1000, attackSpeed: 1.0,  damage: 7,   category: 'axe' },
  iron_axe:        { cooldownMs: 1111, attackSpeed: 0.9,  damage: 9,   category: 'axe' },
  diamond_axe:     { cooldownMs: 1000, attackSpeed: 1.0,  damage: 9,   category: 'axe' },
  netherite_axe:   { cooldownMs: 1000, attackSpeed: 1.0,  damage: 10,  category: 'axe' },

  // Mace (Attack Speed 0.6 -> 1667ms; massive fall smash bonus)
  mace:            { cooldownMs: 1667, attackSpeed: 0.6,  damage: 6,   category: 'mace' },

  // Trident (Attack Speed 1.1 -> 909ms)
  trident:         { cooldownMs: 909,  attackSpeed: 1.1,  damage: 9,   category: 'trident' },

  // Spears (1.21.11)
  wooden_spear:    { cooldownMs: 650,  attackSpeed: 1.54, damage: 2,   category: 'spear' },
  golden_spear:    { cooldownMs: 950,  attackSpeed: 1.05, damage: 2,   category: 'spear' },
  stone_spear:     { cooldownMs: 750,  attackSpeed: 1.33, damage: 3,   category: 'spear' },
  copper_spear:    { cooldownMs: 850,  attackSpeed: 1.18, damage: 3,   category: 'spear' },
  iron_spear:      { cooldownMs: 950,  attackSpeed: 1.05, damage: 4,   category: 'spear' },
  diamond_spear:   { cooldownMs: 1050, attackSpeed: 0.95, damage: 5,   category: 'spear' },
  netherite_spear: { cooldownMs: 1150, attackSpeed: 0.87, damage: 6,   category: 'spear' },

  // Pickaxes (Attack Speed 1.2 -> 833ms)
  wooden_pickaxe:    { cooldownMs: 833, attackSpeed: 1.2, damage: 2,   category: 'pickaxe' },
  golden_pickaxe:    { cooldownMs: 833, attackSpeed: 1.2, damage: 2,   category: 'pickaxe' },
  stone_pickaxe:     { cooldownMs: 833, attackSpeed: 1.2, damage: 3,   category: 'pickaxe' },
  copper_pickaxe:    { cooldownMs: 833, attackSpeed: 1.2, damage: 3,   category: 'pickaxe' },
  iron_pickaxe:      { cooldownMs: 833, attackSpeed: 1.2, damage: 4,   category: 'pickaxe' },
  diamond_pickaxe:   { cooldownMs: 833, attackSpeed: 1.2, damage: 5,   category: 'pickaxe' },
  netherite_pickaxe: { cooldownMs: 833, attackSpeed: 1.2, damage: 6,   category: 'pickaxe' },

  // Shovels (Attack Speed 1.0 -> 1000ms)
  wooden_shovel:     { cooldownMs: 1000, attackSpeed: 1.0, damage: 2.5, category: 'shovel' },
  golden_shovel:     { cooldownMs: 1000, attackSpeed: 1.0, damage: 2.5, category: 'shovel' },
  stone_shovel:      { cooldownMs: 1000, attackSpeed: 1.0, damage: 3.5, category: 'shovel' },
  copper_shovel:     { cooldownMs: 1000, attackSpeed: 1.0, damage: 3.5, category: 'shovel' },
  iron_shovel:       { cooldownMs: 1000, attackSpeed: 1.0, damage: 4.5, category: 'shovel' },
  diamond_shovel:    { cooldownMs: 1000, attackSpeed: 1.0, damage: 5.5, category: 'shovel' },
  netherite_shovel:  { cooldownMs: 1000, attackSpeed: 1.0, damage: 6.5, category: 'shovel' },

  // Hoes (Wooden/Golden 1000ms, Stone/Copper 500ms, Iron 333ms, Diamond/Netherite 250ms)
  wooden_hoe:        { cooldownMs: 1000, attackSpeed: 1.0, damage: 1,   category: 'hoe' },
  golden_hoe:        { cooldownMs: 1000, attackSpeed: 1.0, damage: 1,   category: 'hoe' },
  stone_hoe:         { cooldownMs: 500,  attackSpeed: 2.0, damage: 1,   category: 'hoe' },
  copper_hoe:        { cooldownMs: 500,  attackSpeed: 2.0, damage: 1,   category: 'hoe' },
  iron_hoe:          { cooldownMs: 333,  attackSpeed: 3.0, damage: 1,   category: 'hoe' },
  diamond_hoe:       { cooldownMs: 250,  attackSpeed: 4.0, damage: 1,   category: 'hoe' },
  netherite_hoe:     { cooldownMs: 250,  attackSpeed: 4.0, damage: 1,   category: 'hoe' },

  // Unarmed / non-weapon item fallback (Attack Speed 4.0 -> 250ms)
  unarmed:           { cooldownMs: 250,  attackSpeed: 4.0, damage: 1,   category: 'unarmed' },
};

const DEFAULT_COOLDOWN_MS = 250;
const HURT_TIMER_MS = 500;
const HURT_TIMER_BUFFER_MS = 0;
const MAX_ATTACK_REACH = 3.00;
const FALLING_CRIT_VEL_Y = -0.18;      // Guarantees Tick 8+ (-0.2277) so server fallDistance >= 0.228 (> 0.2) before crit packet arrives
const COOLDOWN_THRESHOLD = 0.92;       // Crisp sword hits (>90% attackStrengthScale) without sluggish 100% waiting
const CRIT_COOLDOWN_THRESHOLD = 0.91;  // Vanilla MC 1.9-1.21+ grants full 1.5x crits at > 0.90 scale
const BURST_COOLDOWN_THRESHOLD = 0.95; // Near-max quadratic charge without stalling momentum
const FAST_SPRINT_THRESHOLD = 0.91;    // Fast Sprint Hits (> 0.90 scale = full Sprint KB, ZERO weak hits!)
const SWORD_ADVANTAGE_THRESHOLD = 0.846; // 11/13 vanilla Sword HUD ticks (~550ms -> 0.92 scale > 0.90F: full Sprint KB & 1.5x Crits!)
const SWORD_COMBO_DELAY_THRESHOLD = 0.95; // 12 ticks (594-600ms) -> 12.5/12.5 = 1.00F (100% MAX sword damage!)
const STAP_MAX_DISTANCE = 2.95;
const STAP_TOO_FAR_DISTANCE = 4.2;

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function computeEyeToAABBReach(botPos, targetPos, eyeHeight = 1.62) {
  if (!botPos || !targetPos) return Infinity;
  const ex = botPos.x;
  const ey = botPos.y + eyeHeight;
  const ez = botPos.z;
  const cx = clamp(ex, targetPos.x - 0.3, targetPos.x + 0.3);
  const cy = clamp(ey, targetPos.y, targetPos.y + 1.8);
  const cz = clamp(ez, targetPos.z - 0.3, targetPos.z + 0.3);
  return Math.hypot(ex - cx, ey - cy, ez - cz);
}

class Combat {
  /**
   * Dynamic Adaptive Combo-to-Crit 1.9+ / 1.21+ Melee Combat Controller:
   * - No fixed playstyles: adapts crit/combo/counter weights live per fight
   * - High-precision zero-whiff tracking onto enemy hitbox
   * - Maximum DPS combo-to-crit chains & aggressive trade stealing
   *
   * @param {import('mineflayer').Bot} bot
   */
  constructor(bot) {
    this.bot = bot;
    this.ai = new CombatAI(bot, this);
    this.healing = new HealingEngine(bot, this);

    this.botIndex = 0;

    this.inCombat = false;
    this.following = false;
    this.targetUsername = '';
    this.prevTargetUsername = '';
    this.target = null;
    this.mode = 'idle';

    // Hit & combo tracking
    this.lastAttackAt = 0;
    this.lastHurtAt = 0;
    this.lastTargetHurtAt = 0;
    this.lastConfirmedHitAt = 0;
    this.lastHitLandedOnTarget = 0;
    this.consecutiveHitsLanded = 0;
    this.consecutiveHitsTaken = 0;
    this.comboStreak = 0;
    this.landedSwings = 0;
    this.missedSwings = 0;
    this.hitsTakenCount = 0;
    this.sprintHitsSinceCrit = 0;
    this.critsSinceSprintHit = 0;
    this.dCritChainCount = 0;
    this.lastCritAt = 0;
    this.recentTradeBalance = 0;
    this.isAttacking = false;
    this.isBreakingShield = false;
    this.pendingSwing = null;
    this.deflectArmedUntil = 0;
    this.sprintSweepsInRow = 0;

    // Sprint & hop momentum tracking
    this.isSprinting = false;
    this.sprintStartedAt = 0;
    this.sprintStoppedAt = 0;
    this.tickCount = 0;
    this.sprintStartedTick = -1;
    this.sprintStoppedTick = -1;
    this.straightLineStartedAt = 0;
    this.hopMomentumUntil = 0;

    // Real-time target motion & ground-state tracker (Mineflayer leaves targetEntity.onGround=true & vel stale on rel_entity_move)
    this.trackedMotionTargetId = null;
    this.lastTrackedTargetPos = null;
    this.lastTrackedTargetAt = 0;
    this.trackedTargetVel = { x: 0, y: 0, z: 0 };
    this.targetAirborneTicks = 0;

    // Aggressive technique timers & flags
    this.wTapUntil = 0;
    this.sTapUntil = 0;
    this.sprintResetUntil = 0;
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
    this.prussoHitSelectUntil = 0;
    this.lastPrussoArmAt = 0;
    this.sHoldDeflectUntil = 0;
    this.turnbackUntil = 0;
    this.turnbackSide = 1;
    this.threeBlockerUntil = 0;
    this.doubleJumpPending = false;
    this.doubleJumpAt = 0;
    this.wasOnGround = true;
    this.fallingTicks = 0;
    this.fallDistanceEst = 0;
    this.prevBotY = null;
    this.zeroDropTicks = 0;
    this.lastSwapResetAt = 0;
    this.lastCooldownResetTick = -100;
    this.lastHeldItemKey = '';
    this.targetShieldTicks = 0;
    this.pendingSlotRestore = -1;
    this.movementSetSprintThisTick = false;
    this.offBeatCritUntil = 0;
    this.lastOffBeatCritAt = 0;
    this.risingKBHoldUntil = 0;
    this.lastRisingKBHoldAt = 0;
    this.lastDelayedSprintArmAt = 0;
    this.goldenRuleHoldStartedAt = 0;
    this.lastJumpResetAt = 0;
    this.jumpResetActiveUntil = 0;
    this.groundedTicks = 0;
    this.hitOutOfRangeAt = 0;
    this.comboReboundUntil = 0;
    this.tradeCritsLanded = 0;
    this.lastPickHitAt = 0;
    this.justLandedOpenerCritAt = 0;

    // Console Debug Logging State
    this.debugMode = false;
    this.onDebugLog = null;
    this.lastDebugStateKey = '';
    this.lastDebugSwordState = 'ENGAGE_NEUTRAL';
    this.lastDebugTickAt = 0;
    this.lastDebugHoldAt = 0;
    this.lastDebugHoldReason = '';
    this.lastDebugReboundAt = 0;

    // Movement / strafe & obstacle avoidance state
    this.strafeDirection = null;
    this.strafeUntil = 0;
    this.strafePauseUntil = 0;
    this.lastDeflectAt = 0;
    this.lastTickPos = null;
    this.stalledTicks = 0;
    this.collidedTicks = 0;
    this.clearObstacleTicks = 0;
    this.obstacleAvoidUntil = 0;
    this.obstacleAvoidSide = 'left';
    this.obstacleAvoidFlipAt = 0;
    this.obstacleYawOffset = 0;
    this.shoulderStrafeSide = null;
    this.shoulderStrafeUntil = 0;
    this.wasTryingMove = false;
    this.lastObstacleState = null;

    // Precision Spring Aim State (zero deliberate whiffs)
    this.humanAim = {
      enabled: true,
      missMultiplier: 0,
    };
    this.aimInitialized = false;
    this.aimYaw = 0;
    this.aimPitch = 0;
    this.aimVelYaw = 0;
    this.aimVelPitch = 0;
    this.aimErrorYaw = 0;
    this.aimErrorPitch = 0;
    this.aimNoisePhase = Math.random() * Math.PI * 2;
    this.aimDriftPhase = Math.random() * Math.PI * 2;
    this.aimTargetPos = null;
    this.postCritBackUntil = 0;
    this.prevTargetVel = null;
    this.prevTargetId = null;

    this.enabledTechniques = new Set([
      'wTap',
      'pausingWTap',
      'sTap',
      'hitSelect',
      'prussoHitSelect',
      'jumpReset',
      'wReleaseCrit',
      'noKBCrit',
      'sprintCrit',
      'sprintSweep',
      'sidesweep',
      'backsweep',
      'followupSweep',
      'punishSweep',
      'fallingSprintHit',
      'delayedSprintHit',
      'doubleCrit',
      'dCritBackStab',
      'pCrit',
      'uppercut',
      'deflectStrafe',
      'sTapDeflect',
      'sHoldDeflect',
      'reverseDeflect',
      'turnback',
      'crouchDodge',
      'lunge',
      'hopCrit',
      'threeBlocker',
      'doubleJump',
      'pickHit',
      'goldenRuleKB',
      'offhandShield',
      'attributeSwap',
    ]);
    this.techniques = new Map();
  }

  setBotIdentity(botIndex = 0) {
    this.botIndex = Number(botIndex) || 0;
    this.ai.setBotIdentity(this.botIndex);
    this.aimNoisePhase = (this.botIndex * 1.37 + Math.random() * Math.PI) % (Math.PI * 2);
    this.turnbackSide = this.botIndex % 2 === 0 ? 1 : -1;
  }

  setPlaystyle(_playstyle, botIndex = 0) {
    this.setBotIdentity(botIndex);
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

  setDebugMode(enabled) {
    const next = Boolean(enabled);
    if (this.debugMode !== next) {
      this.debugMode = next;
      const name = this.bot?.username || 'bot';
      console.log(`[${name}][DEBUG] Debug mode ${next ? 'ENABLED' : 'DISABLED'}`);
    }
  }

  debugLog(category, message) {
    if (!this.debugMode) return;
    const name = this.bot?.username || 'bot';
    const formatted = `[${name}][DEBUG][${category}] ${message}`;
    console.log(formatted);
    if (typeof this.onDebugLog === 'function') {
      try {
        this.onDebugLog(formatted);
      } catch (_) {}
    }
  }

  formatActiveControls() {
    const c = this.bot?.controlState || {};
    const keys = [];
    if (c.forward) keys.push('W');
    if (c.back) keys.push('S');
    if (c.left) keys.push('A');
    if (c.right) keys.push('D');
    if (c.sprint) keys.push('SPR');
    if (c.jump) keys.push('JMP');
    if (c.sneak) keys.push('SNK');
    return keys.length > 0 ? keys.join('+') : 'IDLE';
  }

  logDebugHold(reason, ctx) {
    if (!this.debugMode) return;
    const now = ctx?.now || Date.now();
    if (reason === this.lastDebugHoldReason && now - this.lastDebugHoldAt < 450) return;
    if (now - this.lastDebugHoldAt < 250) return;
    this.lastDebugHoldReason = reason;
    this.lastDebugHoldAt = now;
    const dist = Number.isFinite(ctx.distance) ? ctx.distance.toFixed(2) : 'inf';
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist.toFixed(2) : dist;
    const cd = Math.round((ctx.cooldownProgress || 0) * 100);
    this.debugLog(
      'HOLD',
      `reason=${reason} state=${ctx.swordState} tag=${ctx.actionTag} dist=${dist}(r=${reach}) cd=${cd}%`
    );
  }

  logDebugTick(ctx) {
    if (!this.debugMode) return;
    const now = ctx.now || Date.now();
    const stateKey = `${ctx.swordState}|${ctx.mode}|${ctx.actionTag}|${this.targetUsername}`;
    const distStr = Number.isFinite(ctx.distance) ? ctx.distance.toFixed(2) : 'inf';
    const reachStr = Number.isFinite(ctx.reachDist) ? ctx.reachDist.toFixed(2) : distStr;
    const cdPct = Math.round((ctx.cooldownProgress || 0) * 100);

    if (stateKey !== this.lastDebugStateKey) {
      const prev = this.lastDebugSwordState || 'NONE';
      this.lastDebugStateKey = stateKey;
      this.lastDebugSwordState = ctx.swordState;
      this.debugLog(
        'STATE',
        `${prev} -> ${ctx.swordState} | mode=${ctx.mode} tag=${ctx.actionTag} target=${this.targetUsername || 'none'} dist=${distStr}(r=${reachStr}) cd=${cdPct}% mom=${Boolean(ctx.hasFullMomentum)}`
      );
    }

    if (now - this.lastDebugTickAt >= 350) {
      this.lastDebugTickAt = now;
      const botAir = ctx.botOnGround ? 'grd' : (ctx.isFallingForCrit ? 'critFall' : `air(${ctx.botVelY.toFixed(2)})`);
      const tgtAir = ctx.targetOnGround ? 'grd' : (ctx.targetRising ? 'rise' : (ctx.targetFalling ? 'fall' : 'air'));
      const tgtHp = typeof ctx.effectiveTargetHp === 'number' ? ctx.effectiveTargetHp.toFixed(1) : '?';
      const posStr = ctx.botPos ? `${ctx.botPos.x.toFixed(2)},${ctx.botPos.y.toFixed(2)},${ctx.botPos.z.toFixed(2)}` : '?';
      const colH = this.bot.entity?.isCollidedHorizontally ? ' colH=1' : '';
      const mirrorStr = ctx.mirrorDetected ? ' mirror=1' : '';
      this.debugLog(
        'TICK',
        `state=${ctx.swordState} tag=${ctx.actionTag} dist=${distStr}(r=${reachStr}) cd=${cdPct}% keys=[${this.formatActiveControls()}] bot=${botAir} tgt=${tgtAir} hp=${tgtHp} hits=+${this.consecutiveHitsLanded}/-${this.consecutiveHitsTaken} tc=${this.tradeCritsLanded} style=${ctx.opponentStyle} adapt=${ctx.adaptedCounter}${mirrorStr} pos=${posStr}${colH}`
      );
    }
  }

  setSprintState(active) {
    const now = Date.now();
    const wasSprinting = Boolean(this.isSprinting || this.bot.controlState?.sprint);
    if (active && !wasSprinting) {
      this.sprintStartedAt = now;
      this.sprintStartedTick = this.tickCount;
    } else if (!active && wasSprinting) {
      this.sprintStoppedAt = now;
      this.sprintStoppedTick = this.tickCount;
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
    this.ai.resetOpponentLog(this.targetUsername);
    this.prevTargetUsername = this.targetUsername || '';
  }

  startAttacking() {
    this.inCombat = true;
    this.following = true;
    this.prevTargetUsername = this.targetUsername || '';
    this.comboStreak = 0;
    this.consecutiveHitsLanded = 0;
    this.consecutiveHitsTaken = 0;
    this.sprintHitsSinceCrit = 0;
    this.critsSinceSprintHit = 0;
    this.dCritChainCount = 0;
    this.recentTradeBalance = 0;
    this.hitOutOfRangeAt = 0;
    this.comboReboundUntil = 0;
    this.tradeCritsLanded = 0;
    this.lastPickHitAt = 0;
    this.justLandedOpenerCritAt = 0;
    this.pendingSwing = null;
    this.deflectArmedUntil = 0;
    this.sprintSweepsInRow = 0;
    this.lastConfirmedHitAt = 0;
    this.lastSwapResetAt = Date.now() - 1000;
    this.lastCooldownResetTick = this.tickCount - 20;
    this.goldenRuleHoldStartedAt = 0;
    this.aimInitialized = false;
    this.trackedMotionTargetId = null;
    this.lastTrackedTargetPos = null;
    this.lastTrackedTargetAt = 0;
    this.trackedTargetVel = { x: 0, y: 0, z: 0 };
    this.targetAirborneTicks = 0;
    this.lastTickPos = null;
    this.stalledTicks = 0;
    this.collidedTicks = 0;
    this.clearObstacleTicks = 0;
    this.obstacleAvoidUntil = 0;
    this.obstacleAvoidSide = this.botIndex % 2 === 0 ? 'left' : 'right';
    this.obstacleAvoidFlipAt = 0;
    this.obstacleYawOffset = 0;
    this.shoulderStrafeSide = null;
    this.shoulderStrafeUntil = 0;
    this.wasTryingMove = false;
    this.lastObstacleState = null;
    this.prevBotY = null;
    this.zeroDropTicks = 0;
    this.targetShieldTicks = 0;
    this.pendingSlotRestore = -1;
    this.movementSetSprintThisTick = false;
    this.healing?.reset?.();
    this.equipWeaponImmediate(true);
  }

  onForcedMove() {
    this.aimInitialized = false;
    this.aimVelYaw = 0;
    this.aimVelPitch = 0;
    this.aimTargetPos = null;
    this.fallingTicks = 0;
    this.fallDistanceEst = 0;
    this.prevBotY = null;
    this.zeroDropTicks = 0;
  }

  equipWeaponImmediate(preferSword = true) {
    const utils = this.bot?.utils;
    if (!utils) return false;
    if (utils.isUsingItem?.() && !this.bot.heldItem?.name?.includes('shield')) return false;
    const best = utils.getBestWeapon?.(preferSword);
    if (!best) return false;
    if (this.bot.heldItem?.name === best.name && this.bot.heldItem?.slot === best.slot) {
      return true;
    }
    if (best.slot >= 36 && best.slot <= 44 && typeof this.bot.setQuickBarSlot === 'function') {
      this.bot.setQuickBarSlot(best.slot - 36);
      this.lastSwapResetAt = Date.now();
      this.lastCooldownResetTick = this.tickCount;
      return true;
    }
    utils.equipWeapon?.(preferSword).catch(() => {});
    return false;
  }

  stopTemporarily() {
    this.inCombat = true;
    this.isSprinting = false;
    this.bot.clearControlStates();
  }

  stop(preserveFfa = false) {
    this.inCombat = false;
    this.following = false;
    this.mode = 'idle';
    this.targetUsername = '';
    this.prevTargetUsername = '';
    this.target = null;
    this.bot.targetSystem?.clear(preserveFfa);
    this.bot.clearControlStates?.();
    this.aimInitialized = false;
    this.consecutiveHitsLanded = 0;
    this.consecutiveHitsTaken = 0;
    this.comboStreak = 0;
    this.hitsTakenCount = 0;
    this.sprintHitsSinceCrit = 0;
    this.critsSinceSprintHit = 0;
    this.dCritChainCount = 0;
    this.lastCritAt = 0;
    this.recentTradeBalance = 0;
    this.pendingSwing = null;
    this.deflectArmedUntil = 0;
    this.sprintSweepsInRow = 0;
    this.lastConfirmedHitAt = 0;
    this.isSprinting = false;
    this.sprintStartedAt = 0;
    this.sprintStoppedAt = 0;
    this.straightLineStartedAt = 0;
    this.hopMomentumUntil = 0;
    this.wTapUntil = 0;
    this.sTapUntil = 0;
    this.sprintResetUntil = 0;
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
    this.prussoHitSelectUntil = 0;
    this.sHoldDeflectUntil = 0;
    this.turnbackUntil = 0;
    this.threeBlockerUntil = 0;
    this.doubleJumpPending = false;
    this.doubleJumpAt = 0;
    this.fallingTicks = 0;
    this.fallDistanceEst = 0;
    this.lastSwapResetAt = 0;
    this.lastCooldownResetTick = -100;
    this.lastHeldItemKey = '';
    this.offBeatCritUntil = 0;
    this.risingKBHoldUntil = 0;
    this.lastDelayedSprintArmAt = 0;
    this.goldenRuleHoldStartedAt = 0;
    this.lastJumpResetAt = 0;
    this.jumpResetActiveUntil = 0;
    this.groundedTicks = 0;
    this.hitOutOfRangeAt = 0;
    this.comboReboundUntil = 0;
    this.tradeCritsLanded = 0;
    this.lastPickHitAt = 0;
    this.justLandedOpenerCritAt = 0;
    this.lastDebugStateKey = '';
    this.lastDebugSwordState = 'ENGAGE_NEUTRAL';
    this.lastDebugTickAt = 0;
    this.lastDebugHoldAt = 0;
    this.lastDebugHoldReason = '';
    this.lastDebugReboundAt = 0;
    this.strafeDirection = null;
    this.strafeUntil = 0;
    this.strafePauseUntil = 0;
    this.lastTickPos = null;
    this.stalledTicks = 0;
    this.collidedTicks = 0;
    this.clearObstacleTicks = 0;
    this.obstacleAvoidUntil = 0;
    this.obstacleAvoidSide = this.botIndex % 2 === 0 ? 'left' : 'right';
    this.obstacleAvoidFlipAt = 0;
    this.obstacleYawOffset = 0;
    this.shoulderStrafeSide = null;
    this.shoulderStrafeUntil = 0;
    this.wasTryingMove = false;
    this.lastObstacleState = null;
    this.aimInitialized = false;
    this.aimVelYaw = 0;
    this.aimVelPitch = 0;
    this.aimTargetPos = null;
    this.postCritBackUntil = 0;
    this.prevTargetVel = null;
    this.prevTargetId = null;
    this.prevBotY = null;
    this.zeroDropTicks = 0;
    this.targetShieldTicks = 0;
    this.pendingSlotRestore = -1;
    this.movementSetSprintThisTick = false;
    this.healing?.reset?.();
    this.bot.clearControlStates();
  }

  getWeaponStats(itemName) {
    if (!itemName) return WEAPON_TABLE.unarmed;
    return WEAPON_TABLE[itemName] || WEAPON_TABLE.unarmed;
  }

  getHeldWeaponCooldown() {
    return this.getWeaponStats(this.bot.heldItem?.name).cooldownMs;
  }

  getElapsedSinceCooldownReset(now = Date.now()) {
    const resetAt = Math.max(this.lastAttackAt, this.lastSwapResetAt);
    return Math.max(0, now - resetAt);
  }

  getTicksSinceCooldownReset() {
    return this.lastCooldownResetTick >= 0
      ? Math.max(0, this.tickCount - this.lastCooldownResetTick)
      : Infinity;
  }

  getCooldownProgress(now = Date.now()) {
    return Math.min(1.0, this.getElapsedSinceCooldownReset(now) / this.getHeldWeaponCooldown());
  }

  /**
   * 84.6% (11/13 ticks) Vanilla Sword Advantage Timing:
   * Swords have a 12.5-tick (625ms) recharge. At Tick 11 (~550ms, 11/13 = 84.6% HUD bar),
   * getAttackStrengthScale(0.5F) = (11 + 0.5) / 12.5 = 0.92 > 0.90F -> FULL Sprint KB & 1.5x Crits
   * 50-75ms faster than waiting for Tick 12/13!
   */
  isSwordAdvantageTickReady(now = Date.now()) {
    const heldCat = this.getWeaponStats(this.bot.heldItem?.name).category;
    if (heldCat !== 'sword') {
      return this.getCooldownProgress(now) >= FAST_SPRINT_THRESHOLD;
    }
    const elapsedMs = this.getElapsedSinceCooldownReset(now);
    const ticksSinceReset = this.getTicksSinceCooldownReset();
    // 546ms tolerance absorbs Node 1-3ms timer jitter so Tick 11 doesn't slip to Tick 12 (600ms)
    return elapsedMs >= 546 && ticksSinceReset >= 11;
  }

  /**
   * 96% (12/12.5 ticks = 600ms) Vanilla Sword Full-Damage Tick:
   * (12 + 0.5) / 12.5 = 1.00F -> 100.0% MAX damage in 600ms (2.50x/s crit DPS / 1.67x/s sprint DPS),
   * never wasting an extra 50ms waiting for Tick 13!
   */
  isSwordFullDamageTickReady(now = Date.now()) {
    const heldCat = this.getWeaponStats(this.bot.heldItem?.name).category;
    if (heldCat !== 'sword') {
      return this.getCooldownProgress(now) >= SWORD_COMBO_DELAY_THRESHOLD;
    }
    const elapsedMs = this.getElapsedSinceCooldownReset(now);
    const ticksSinceReset = this.getTicksSinceCooldownReset();
    return elapsedMs >= 594 && (ticksSinceReset >= 12 || elapsedMs >= 600);
  }

  isSwordTargetTimingReady(targetRatio = 0.96, now = Date.now()) {
    const clamped = clamp(targetRatio, SWORD_ADVANTAGE_THRESHOLD, 1.0);
    const heldCat = this.getWeaponStats(this.bot.heldItem?.name).category;
    if (heldCat !== 'sword') {
      return this.getCooldownProgress(now) >= Math.max(FAST_SPRINT_THRESHOLD, clamped);
    }
    if (clamped <= 0.86) return this.isSwordAdvantageTickReady(now);
    if (clamped >= 0.955) return this.isSwordFullDamageTickReady(now);
    const elapsedMs = this.getElapsedSinceCooldownReset(now);
    const ticksSinceReset = this.getTicksSinceCooldownReset();
    return elapsedMs >= Math.round(625 * clamped) && ticksSinceReset >= 11;
  }

  getWeaponCooldownProgress(itemName, now = Date.now()) {
    const stats = this.getWeaponStats(itemName);
    return Math.min(1.0, this.getElapsedSinceCooldownReset(now) / stats.cooldownMs);
  }

  /**
   * Same-tick hotbar slot lookup:
   * On MC 1.9–1.21.11, sending SetCarriedItemPacket resets server attackStrengthTicker = 0,
   * so swapping into a heavier damage weapon right before attack() causes a 0.2x WEAK HIT.
   * Therefore we keep our main weapon steady for full-damage crits/combos and ONLY quick-swap
   * to a hotbar Axe to instantly disable an active enemy shield (which works at 0% cooldown).
   */
  findAttributeSwapSlot(ctx) {
    if (!this.bot.inventory?.slots || typeof this.bot.setQuickBarSlot !== 'function') return -1;
    const currentQuickBar = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : -1;
    if (currentQuickBar < 0 || currentQuickBar > 8) return -1;
    // Require 2-tick shield confirmation so low-ping players cannot flick-bait our cooldown
    if (!ctx.targetShielding || ctx.shieldDisabled || (this.targetShieldTicks || 0) < 2) return -1;

    for (let i = 0; i < 9; i++) {
      if (i === currentQuickBar) continue;
      const item = this.bot.inventory.slots[36 + i];
      if (!item?.name) continue;
      const stats = this.getWeaponStats(item.name);
      if (stats.category === 'axe') {
        return i;
      }
    }

    return -1;
  }

  getTargetHurtTimeRemaining() {
    const now = Date.now();
    // Account for ~RTT round-trip (receive entityHurt at T+RTT/2, send next attack arriving at now+RTT/2)
    const pingCompMs = Math.min(115, Math.floor((this.bot.player?.ping || 0) * 0.85));
    const serverHurtElapsed = this.lastConfirmedHitAt > 0 ? now - this.lastConfirmedHitAt : Infinity;
    const confirmedRem = Math.max(0, HURT_TIMER_MS + HURT_TIMER_BUFFER_MS - pingCompMs - serverHurtElapsed);
    if (this.pendingSwing && now - this.pendingSwing.at <= 140) {
      return Math.max(confirmedRem, 140 - (now - this.pendingSwing.at));
    }
    if (this.lastConfirmedHitAt > 0) {
      return confirmedRem;
    }
    const elapsed = now - this.lastHitLandedOnTarget;
    return Math.max(0, HURT_TIMER_MS + HURT_TIMER_BUFFER_MS - Math.min(55, Math.floor(pingCompMs * 0.5)) - elapsed);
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
      this.sprintSweepsInRow = 0;
      this.hitsTakenCount += 1;
      this.dCritChainCount = 0;
      this.recentTradeBalance = Math.max(-5, this.recentTradeBalance - 1);
      this.doubleCritReady = false;
      this.pCritAvailable = true;
      if (this.ai && now - (this.ai.lastTargetSwingAt || 0) > 120) {
        this.ai.lastTargetSwingAt = now;
      }
      this.ai.recordTradeOutcome(false, this.ai.lastActionTag, false, {
        botWasAirborne: !this.bot.entity?.onGround,
        enemyWasAirborne: this.targetAirborneTicks > 0,
      });
      if (this.strafeDirection) {
        this.strafeDirection = this.strafeDirection === 'left' ? 'right' : 'left';
        this.strafeUntil = Math.min(this.strafeUntil, now + 90);
      }

      this.prussoHitSelectUntil = 0;
      this.sHoldDeflectUntil = 0;

      if (this.hasTechnique('reverseDeflect') && now - this.lastHitLandedOnTarget < 420) {
        this.reverseDeflectWindow = true;
        this.reverseDeflectUntil = now + 450;
      }

      const eyeHeight = this.bot.entity?.eyeHeight ?? (this.bot.controlState?.sneak ? 1.27 : 1.62);
      const hurtDist =
        this.target?.position && this.bot.entity?.position
          ? this.bot.entity.position.distanceTo(this.target.position)
          : Infinity;
      const hurtReach =
        this.target?.position && this.bot.entity?.position
          ? computeEyeToAABBReach(this.bot.entity.position, this.target.position, eyeHeight)
          : Infinity;
      const targetVel = this.trackedTargetVel || this.target?.velocity || { x: 0, y: 0, z: 0 };
      const enemyAttackWasCrit = Boolean(
        this.target &&
        ((this.targetAirborneTicks > 0 && targetVel.y < -0.06) ||
          (!this.target.onGround && (this.target.velocity?.y ?? 0) < -0.07))
      );
      const cooldownNow = this.getCooldownProgress();
      const inJumpResetArcNow = now < this.jumpResetActiveUntil && !this.bot.entity?.onGround;

      const justOnGround = Boolean(
        this.bot.entity?.onGround ||
        this.groundedTicks >= 1 ||
        ((this.bot.entity?.velocity?.y ?? 0) >= 0.14 && !inJumpResetArcNow)
      );

      // Section 3.4 & 5.3: Never spam Jump Resets on every hit (risks Rising KB!).
      // Prefer immediate grounded Crit/S-Tap Deflection when cooldown >= 82% at close range or on Hit 1 vs delayed/combo players.
      const preferGroundedDeflect = Boolean(
        this.hasTechnique('deflectStrafe') &&
        cooldownNow >= 0.82 &&
        hurtReach <= 3.00 &&
        justOnGround &&
        !inJumpResetArcNow &&
        (hurtReach <= 2.20 ||
          (this.consecutiveHitsTaken === 1 && !enemyAttackWasCrit && this.ai?.opponentStyle === 'combo_player') ||
          (this.consecutiveHitsTaken === 1 && hurtReach <= 2.65))
      );

      const jumpResetCooldownMs = this.consecutiveHitsTaken >= 2 ? 420 : 680;
      const canJumpReset =
        !preferGroundedDeflect &&
        this.hasTechnique('jumpReset') &&
        now - this.lastJumpResetAt >= jumpResetCooldownMs &&
        hurtReach >= 1.95 &&
        hurtReach <= 3.55 &&
        this.consecutiveHitsTaken <= 5 &&
        justOnGround &&
        !inJumpResetArcNow &&
        !this.bot.isEating &&
        !this.bot.commonsense?.isDoingTask;

      if (canJumpReset) {
        // Immediate Reactive Jump Reset + forward sprint cancels horizontal KB & lets us counter-crit on Tick 8!
        this.lastJumpResetAt = now;
        this.jumpResetActiveUntil = now + 640;
        this.jumpResetTicks = 1;
        this.sTapUntil = 0;
        this.wTapUntil = 0;
        this.sprintResetUntil = 0;
        this.bot.setControlState('back', false);
        this.bot.setControlState('forward', true);
        this.setSprintState(true);
        this.bot.setControlState('jump', true);
        if (this.hasTechnique('deflectStrafe') && cooldownNow >= 0.84 && hurtReach <= 3.05) {
          this.deflectArmedUntil = now + 280;
        } else {
          this.deflectArmedUntil = 0;
        }
        this.hitSelectUntil = cooldownNow < 0.65 ? now + 70 : 0;
        this.debugLog(
          'HURT',
          `taken=${this.consecutiveHitsTaken} dist=${Number.isFinite(hurtDist) ? hurtDist.toFixed(2) : 'inf'}(r=${Number.isFinite(hurtReach) ? hurtReach.toFixed(2) : 'inf'}) cd=${Math.round(cooldownNow * 100)}% | JUMP_RESET=ON deflect=${this.deflectArmedUntil > 0 ? 1 : 0}`
        );
      } else if (
        this.hasTechnique('deflectStrafe') &&
        cooldownNow >= 0.82 &&
        hurtReach <= 3.00 &&
        justOnGround &&
        !inJumpResetArcNow &&
        !this.bot.isEating &&
        !this.bot.commonsense?.isDoingTask
      ) {
        this.deflectArmedUntil = now + 260;
        this.jumpResetTicks = 0;
        this.wTapUntil = 0;
        this.sprintResetUntil = 0;
        if (hurtReach <= 2.08 && this.hasTechnique('sTapDeflect') && (cooldownNow < 0.84 || hurtReach < 1.25)) {
          this.sTapUntil = now + 55;
          this.bot.setControlState('forward', false);
          this.setSprintState(false);
          this.bot.setControlState('back', true);
          this.debugLog(
            'HURT',
            `taken=${this.consecutiveHitsTaken} r=${hurtReach.toFixed(2)} cd=${Math.round(cooldownNow * 100)}% | STAP_DEFLECT=ON`
          );
        } else {
          this.sTapUntil = 0;
          this.bot.setControlState('back', false);
          this.bot.setControlState('forward', true);
          this.setSprintState(true);
          this.debugLog(
            'HURT',
            `taken=${this.consecutiveHitsTaken} r=${hurtReach.toFixed(2)} cd=${Math.round(cooldownNow * 100)}% | DEFLECT_STUN=ON`
          );
        }
      } else {
        this.jumpResetTicks = 0;
        this.debugLog(
          'HURT',
          `taken=${this.consecutiveHitsTaken} dist=${Number.isFinite(hurtDist) ? hurtDist.toFixed(2) : 'inf'}(r=${Number.isFinite(hurtReach) ? hurtReach.toFixed(2) : 'inf'}) cd=${Math.round(cooldownNow * 100)}% | JUMP_RESET=OFF onGround=${Boolean(this.bot.entity?.onGround)}`
        );
        if (!this.bot.entity?.onGround) {
          this.hitSelectUntil = 0;
        } else if (
          this.hasTechnique('hitSelect') &&
          this.ai.opponentStyle !== 'scritter' &&
          this.target?.position &&
          this.bot.entity?.position
        ) {
          const reach = computeEyeToAABBReach(this.bot.entity.position, this.target.position, eyeHeight);
          const enemySwingAge = now - (this.ai.lastTargetSwingAt || 0);
          const enemyCd = this.ai.opponentEstimatedCooldown || 625;
          const enemyReady = !this.ai.lastTargetSwingAt || enemySwingAge >= enemyCd * 0.72;
          if (reach >= 2.20 && reach <= 3.05 && enemyReady && (wasTrading || now - this.lastAttackAt > 200)) {
            const dynamicPause = reach >= 2.72 ? 55 : reach >= 2.42 ? 80 : 105;
            this.hitSelectUntil = now + dynamicPause;
          } else {
            this.hitSelectUntil = 0;
          }
        }
      }

      if (this.hasTechnique('crouchDodge') && (this.ai.opponentStyle === 'crit_spammer' || (this.bot.health ?? 20) <= 6)) {
        this.crouchDodgeUntil = now + 50;
      }
      return;
    }

    if (this.target && entity.id === this.target.id) {
      this.lastTargetHurtAt = now;
      this.lastConfirmedHitAt = now;
      this.lastHitLandedOnTarget = now;
      this.consecutiveHitsTaken = 0;
      this.pendingSwing = null;
      this.ai.onTargetDamaged?.(entity);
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

    if (this.targetUsername && this.prevTargetUsername && this.targetUsername !== this.prevTargetUsername) {
      this.consecutiveHitsLanded = 0;
      this.consecutiveHitsTaken = 0;
      this.comboStreak = 0;
      this.sprintHitsSinceCrit = 0;
      this.critsSinceSprintHit = 0;
      this.dCritChainCount = 0;
      this.doubleCritReady = false;
      this.doubleCritUntil = 0;
      this.deflectArmedUntil = 0;
      this.comboReboundUntil = 0;
      this.hitOutOfRangeAt = 0;
      this.targetShieldTicks = 0;
      this.pendingSwing = null;
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.threeBlockerUntil = 0;
      this.sHoldDeflectUntil = 0;
      this.ai?.switchTargetProfile?.(this.targetUsername);
    }
    if (this.targetUsername) {
      this.prevTargetUsername = this.targetUsername;
    }

    const targetEntity = this.target;
    const botPos = this.bot.entity?.position || null;
    const targetPos = targetEntity?.position || null;
    const eyeHeight = this.bot.entity?.eyeHeight ?? (this.bot.controlState?.sneak ? 1.27 : 1.62);
    const distance = botPos && targetPos ? botPos.distanceTo(targetPos) : Infinity;
    const reachDist = botPos && targetPos ? computeEyeToAABBReach(botPos, targetPos, eyeHeight) : Infinity;

    const heldSlot = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : -1;
    const heldKey = `${heldSlot}:${this.bot.heldItem?.name || 'unarmed'}`;
    if (this.lastHeldItemKey && this.lastHeldItemKey !== heldKey) {
      // Cross-tick item switch (e.g. equip/eat/pot) resets server attackStrengthTicker
      this.lastSwapResetAt = now;
      this.lastCooldownResetTick = this.tickCount;
    }
    this.lastHeldItemKey = heldKey;

    const botVelY = this.bot.entity?.velocity?.y ?? 0;
    const botOnGround = Boolean(this.bot.entity?.onGround);
    const botInWater = Boolean(this.bot.entity?.isInWater || this.bot.entity?.isInLava);
    const botInCobweb = this.isEntityInCobweb(this.bot.entity);

    if (botOnGround) {
      this.groundedTicks += 1;
    } else {
      this.groundedTicks = 0;
    }

    // Fix 10: Track actual vertical position delta so wall-pinning / forcedMove never accumulates fake fallDistanceEst!
    const actualDrop = this.prevBotY !== null && botPos ? Math.max(0, this.prevBotY - botPos.y) : 0;
    this.prevBotY = botPos ? botPos.y : null;

    if (botOnGround || botInWater || botInCobweb || botVelY >= 0) {
      this.fallingTicks = 0;
      this.fallDistanceEst = 0;
      this.zeroDropTicks = 0;
    } else if (actualDrop < 0.01) {
      this.zeroDropTicks += 1;
      if (this.zeroDropTicks >= 2) {
        this.fallingTicks = 0;
        this.fallDistanceEst = 0;
      }
    } else {
      this.zeroDropTicks = 0;
      this.fallingTicks += 1;
      this.fallDistanceEst += actualDrop;
    }

    // Mineflayer/Spectra emits physicsTick BEFORE updatePosition sends this tick's movement packet.
    // Requiring !botOnGround, velocity.y < -0.18, fallingTicks >= 3, and fallDistanceEst >= 0.30
    // guarantees Tick 8+ (-0.2277) so the server already has fallDistance >= 0.228 from Tick 6+7!
    const isFallingForCrit =
      !botOnGround &&
      !botInWater &&
      !botInCobweb &&
      botVelY < FALLING_CRIT_VEL_Y &&
      this.fallingTicks >= 3 &&
      this.fallDistanceEst >= 0.30;

    if (!this.wasOnGround && botOnGround && this.doubleJumpPending) {
      this.doubleJumpPending = false;
      this.doubleJumpAt = now + 45;
    }
    this.wasOnGround = botOnGround;

    const motion = this.updateTargetMotionTracker(targetEntity, now);
    const targetVelY = motion.velY;
    const targetOnGround = motion.onGround;
    const targetAirborne = !targetOnGround;
    const targetFalling = Boolean(targetEntity && !targetOnGround && targetVelY < -0.06);
    const targetRising = Boolean(targetEntity && !targetOnGround && targetVelY > 0.08);
    const targetLanding = Boolean(targetEntity && !targetOnGround && targetVelY < -0.13);

    const offHandItem = this.bot.inventory?.slots?.[45] || null;
    const isBusy = Boolean(
      this.bot.commonsense?.isDoingTask ||
      this.bot.isEating ||
      this.bot.utils?.isPotting ||
      this.healing?.metrics?.blocksCombatAttack
    );

    const targetHandFlags = Number(targetEntity?.metadata?.[8] ?? 0);
    const targetUsingHand = (targetHandFlags & 0x01) !== 0;
    const targetActiveOffhand = (targetHandFlags & 0x02) !== 0;
    const targetActiveItem = targetActiveOffhand
      ? targetEntity?.equipment?.[1]?.name
      : (targetEntity?.equipment?.[0]?.name || targetEntity?.heldItem?.name);
    const targetActiveName = targetActiveItem || '';
    const targetShielding = Boolean(targetUsingHand && targetActiveName === 'shield');
    const targetUsingConsumable = Boolean(
      targetUsingHand &&
      targetActiveName &&
      targetActiveName !== 'shield' &&
      targetActiveName !== 'bow' &&
      targetActiveName !== 'crossbow' &&
      (targetActiveName.includes('golden_apple') ||
        targetActiveName.includes('potion') ||
        targetActiveName.includes('apple') ||
        targetActiveName.includes('cooked_') ||
        targetActiveName.includes('steak') ||
        targetActiveName.includes('porkchop') ||
        targetActiveName.includes('mutton') ||
        targetActiveName.includes('chicken') ||
        targetActiveName.includes('bread') ||
        targetActiveName.includes('carrot') ||
        targetActiveName.includes('potato') ||
        targetActiveName.includes('melon') ||
        targetActiveName.includes('berries') ||
        targetActiveName.includes('bottle') ||
        targetActiveName.includes('bucket') ||
        targetActiveName.includes('stew') ||
        targetActiveName.includes('soup') ||
        targetActiveName.includes('chorus_fruit') ||
        targetActiveName.includes('kelp'))
    );
    const targetUsingNonShield = targetUsingConsumable;

    if (targetShielding) {
      this.targetShieldTicks += 1;
    } else {
      this.targetShieldTicks = 0;
    }

    const heldCategory = this.getWeaponStats(this.bot.heldItem?.name).category;
    const cooldownProgress = this.getCooldownProgress(now);
    const hurtClear = this.getTargetHurtTimeRemaining() === 0;
    const cooldownReady = (heldCategory === 'sword' ? this.isSwordFullDamageTickReady(now) : cooldownProgress >= COOLDOWN_THRESHOLD) && hurtClear;
    const critCooldownReady = cooldownProgress >= CRIT_COOLDOWN_THRESHOLD && hurtClear;
    const burstCooldownReady = (heldCategory === 'sword' ? this.isSwordFullDamageTickReady(now) : cooldownProgress >= BURST_COOLDOWN_THRESHOLD) && hurtClear;
    const fastSprintReady = cooldownProgress >= FAST_SPRINT_THRESHOLD && hurtClear;
    const swordAdvantageReady = heldCategory === 'sword'
      ? (this.isSwordAdvantageTickReady(now) && hurtClear)
      : fastSprintReady;
    const targetAimingAtMe = this.isTargetAimingAtBot(botPos, targetEntity);
    const recentlyHit = now - this.lastHurtAt < 450;
    const holdingCombo = this.consecutiveHitsLanded >= 1 && !recentlyHit;
    const isStrafing = Boolean(this.bot.controlState?.left || this.bot.controlState?.right);
    const isPureStraightSprinting = Boolean(
      this.isSprinting &&
      this.bot.controlState?.sprint &&
      this.bot.controlState?.forward &&
      !this.bot.controlState?.back &&
      !isStrafing
    );
    if (!isPureStraightSprinting) {
      this.straightLineStartedAt = 0;
    } else if (!this.straightLineStartedAt) {
      this.straightLineStartedAt = this.sprintStartedAt || now;
    }
    const sprintRampMs = this.isSprinting ? now - this.sprintStartedAt : 0;
    const straightLineMs = isPureStraightSprinting && this.straightLineStartedAt > 0
      ? now - this.straightLineStartedAt
      : 0;

    if (now > this.doubleCritUntil) this.doubleCritReady = false;
    if (now > this.reverseDeflectUntil) this.reverseDeflectWindow = false;

    const inJumpResetArc = now < this.jumpResetActiveUntil && !botOnGround;

    if (
      this.consecutiveHitsTaken >= 1 &&
      this.consecutiveHitsLanded === 0 &&
      now - this.lastHurtAt <= 750 &&
      now - this.lastHitLandedOnTarget > 250 &&
      distance > 3.25 &&
      distance <= 6.0 &&
      targetEntity
    ) {
      const wasArmed = now < this.comboReboundUntil;
      this.hitOutOfRangeAt = now;
      this.comboReboundUntil = Math.max(this.comboReboundUntil, now + 2200);
      if (!wasArmed && now - this.lastDebugReboundAt > 500) {
        this.lastDebugReboundAt = now;
        this.debugLog('EVENT', `REBOUND_STAP_COMBO armed (knocked out to dist=${distance.toFixed(2)})`);
      }
    }
    if (
      now < this.comboReboundUntil &&
      (this.consecutiveHitsLanded >= 1 || (distance < 2.60 && now - this.hitOutOfRangeAt > 350))
    ) {
      this.comboReboundUntil = 0;
    }

    const hitOutOfRangeRebound = Boolean(
      now < this.comboReboundUntil &&
      this.consecutiveHitsLanded === 0 &&
      this.hitsTakenCount > 0 &&
      now - this.lastHurtAt < 2400
    );
    const recentlyKnockedOut = Boolean(
      this.hitOutOfRangeAt > 0 &&
      now - this.hitOutOfRangeAt < 1100 &&
      this.consecutiveHitsLanded === 0
    );

    const targetPing = this.bot.players[this.targetUsername]?.ping || 0;
    if (
      this.pendingSwing &&
      (this.bot.player || this.lastConfirmedHitAt > 0) &&
      now - this.pendingSwing.at > Math.max(220, targetPing + 130) &&
      this.lastConfirmedHitAt < this.pendingSwing.at
    ) {
      const whiffWasCrit = this.pendingSwing.wasCrit;
      this.missedSwings += 1;
      this.landedSwings = Math.max(0, this.landedSwings - 1);
      this.consecutiveHitsLanded = 0;
      this.comboStreak = 0;
      this.sprintSweepsInRow = 0;
      if (this.ai) {
        this.ai.targetEstimatedHp = clamp(this.ai.targetEstimatedHp + (whiffWasCrit ? 4.4 : 2.8), 0.5, 20);
        if (this.ai.recentDamageEvents?.length) this.ai.recentDamageEvents.pop();
      }
      this.pendingSwing = null;
      this.debugLog('EVENT', `WHIFF_DETECTED (no server hurt within ${Math.max(220, targetPing + 130)}ms)`);
    }

    if (reachDist > 3.15 || (this.lastAttackAt > 0 && now - this.lastAttackAt < 120)) {
      this.deflectArmedUntil = 0;
    }
    const deflectArmed = now < this.deflectArmedUntil;

    const enemySwingAge = this.ai.lastTargetSwingAt > 0 ? Math.max(0, now - this.ai.lastTargetSwingAt) : Infinity;
    const enemyEstCd = this.ai.opponentEstimatedCooldown || 625;
    const enemyCooldownProgress = Number.isFinite(enemySwingAge) ? clamp(enemySwingAge / enemyEstCd, 0, 1) : 1.0;

    const baseCtx = {
      now,
      botPos,
      botVelY,
      botOnGround,
      botInWater,
      botInCobweb,
      groundedTicks: this.groundedTicks,
      inJumpResetArc,
      deflectArmed,
      backWallBlocked: Boolean(this.lastObstacleState?.backProbe?.wallBlocked),
      sprintSweepsInRow: this.sprintSweepsInRow,
      hitOutOfRangeRebound,
      recentlyKnockedOut,
      tradeCritsLanded: this.tradeCritsLanded,
      justLandedOpenerCritAt: this.justLandedOpenerCritAt,
      enemyCooldownProgress,
      consecutiveHitsLanded: this.consecutiveHitsLanded,
      consecutiveHitsTaken: this.consecutiveHitsTaken,
      isFallingForCrit,
      fallDistanceEst: this.fallDistanceEst,
      isStrafing,
      sprintRampMs,
      straightLineMs,
      targetEntity,
      targetPos,
      targetVel: motion.vel,
      targetHorizSpeed: motion.horizSpeed,
      targetVelY,
      targetOnGround,
      targetAirborne,
      targetFalling,
      targetRising,
      targetLanding,
      targetInCobweb: this.isEntityInCobweb(targetEntity),
      targetAimingAtMe,
      distance,
      reachDist,
      roundedDistance: Number.isFinite(distance) ? Math.round(distance) : Infinity,
      isBusy,
      isEating: Boolean(this.bot.isEating),
      doingTask: Boolean(this.bot.commonsense?.isDoingTask),
      hasOffHandShield: offHandItem?.name === 'shield',
      hasOffHandTotem: Boolean(offHandItem?.name?.includes('totem')),
      healMetrics: this.healing?.metrics || null,
      targetShielding,
      targetUsingNonShield,
      heldCategory,
      cooldownProgress,
      hurtClear,
      cooldownReady,
      critCooldownReady,
      burstCooldownReady,
      fastSprintReady,
      swordAdvantageReady,
      recentlyHit,
      holdingCombo,
      vitality: (this.bot.health ?? 20) + (this.bot.food ?? 20) + (this.bot.foodSaturation ?? 5),
    };

    const tactics = this.ai.decideTactics(baseCtx);
    this.mode = tactics.mode;

    if (tactics.useOffBeatCrit && now - this.lastOffBeatCritAt > 1100 && now > this.offBeatCritUntil) {
      this.offBeatCritUntil = now + (tactics.offBeatDelayMs || 75);
      this.lastOffBeatCritAt = now;
    }

    if (tactics.holdForRisingKB && !targetOnGround && now - this.lastRisingKBHoldAt > 750 && now > this.risingKBHoldUntil) {
      this.risingKBHoldUntil = now + 55;
      this.lastRisingKBHoldAt = now;
    } else if (targetOnGround) {
      this.risingKBHoldUntil = 0;
    }

    if (tactics.useSHoldDeflect && this.hasTechnique('sHoldDeflect')) {
      this.sHoldDeflectUntil = now + 95;
    }

    if (tactics.useTurnback && this.hasTechnique('turnback')) {
      this.turnbackUntil = now + 100;
      this.turnbackSide = this.strafeDirection === 'left' ? -1 : 1;
    }

    if (tactics.useThreeBlocker && this.hasTechnique('threeBlocker')) {
      if (now >= this.threeBlockerUntil) {
        this.threeBlockerUntil = now + 150;
      }
    }
    const inThreeBlockerWindow = now < this.threeBlockerUntil;
    if (
      inThreeBlockerWindow &&
      (inJumpResetArc ||
        tactics.swordState === 'FLYOUT_EXIT' ||
        tactics.opponentWhiffedRecently ||
        (tactics.enemyOnCooldown && cooldownProgress >= 0.66) ||
        cooldownProgress >= 0.70 ||
        (cooldownProgress >= 0.68 && !tactics.enemyReadyToSwing) ||
        reachDist < 2.48 ||
        reachDist > 3.35)
    ) {
      this.threeBlockerUntil = 0;
    }

    if (
      now < this.sHoldDeflectUntil &&
      (tactics.mode !== 'deflect' ||
        tactics.swordState === 'FLYOUT_EXIT' ||
        deflectArmed ||
        tactics.opponentWhiffedRecently ||
        tactics.enemyOnCooldown ||
        reachDist > 3.20)
    ) {
      this.sHoldDeflectUntil = 0;
    }

    if (tactics.useDoubleJump && this.hasTechnique('doubleJump') && botOnGround && !this.doubleJumpPending) {
      this.doubleJumpPending = true;
    }

    if (tactics.usePrussoHitSelect && this.hasTechnique('prussoHitSelect') && now - this.lastPrussoArmAt > 850) {
      this.prussoHitSelectUntil = now + 100;
      this.lastPrussoArmAt = now;
    }

    if (
      heldCategory === 'sword' &&
      swordAdvantageReady &&
      (tactics.enemyOnCooldown || tactics.swordState === 'ENGAGE_NEUTRAL' || tactics.useFastAdvantageHit)
    ) {
      this.hitSelectUntil = 0;
    }

      if (
      tactics.delaySprintHit &&
      cooldownProgress >= 0.68 &&
      cooldownProgress <= 0.88 &&
      now > this.delayedSprintHitUntil &&
      now - this.lastDelayedSprintArmAt > 500
    ) {
      const cdResetAt = Math.max(this.lastAttackAt, this.lastSwapResetAt) || now;
      const capAt = cdResetAt + Math.min(655, this.getHeldWeaponCooldown() + 30);
      this.delayedSprintHitUntil = Math.min(now + (tactics.delaySprintMs || 85), capAt);
      this.lastDelayedSprintArmAt = now;
    }

    if (tactics.goldenRuleHoldSprintHit && botOnGround && !isFallingForCrit && cooldownProgress >= 0.846) {
      if (!this.goldenRuleHoldStartedAt) {
        this.goldenRuleHoldStartedAt = now;
      }
    } else if (!tactics.goldenRuleHoldSprintHit || cooldownProgress < 0.846) {
      this.goldenRuleHoldStartedAt = 0;
    }

    const effectiveFastThreshold = (heldCategory === 'sword' && tactics.useFastAdvantageHit)
      ? SWORD_ADVANTAGE_THRESHOLD
      : FAST_SPRINT_THRESHOLD;

    return {
      ...baseCtx,
      ...tactics,
      effectiveFastThreshold,
    };
  }

  /**
   * Humanoid Spring-Inertia Aim Controller:
   * - Filtered target position (realistic ~1-2 tick reaction lag on sudden KB/jumps)
   * - Organic slow chest-hitbox drift inside the 0.60x1.80 player AABB (not pixel-locked)
   * - Natural Fitts'-law flick velocity/overshoot & hand sway while landing reliable hits
   */
  updateAim(ctx) {
    if (ctx.healMetrics?.blocksCombatAim || ctx.doingTask || this.bot.utils?.isPotting || !ctx.targetPos || !ctx.botPos || !this.bot.entity) return;

    const curEntityYaw = typeof this.bot.entity.yaw === 'number' ? this.bot.entity.yaw : 0;
    const curEntityPitch = typeof this.bot.entity.pitch === 'number' ? this.bot.entity.pitch : 0;
    const reachNow = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;

    const targetId = ctx.targetEntity?.id ?? null;
    if (!this.aimInitialized || !this.aimTargetPos || this.prevTargetId !== targetId) {
      this.aimYaw = curEntityYaw;
      this.aimPitch = curEntityPitch;
      this.aimVelYaw = 0;
      this.aimVelPitch = 0;
      this.aimTargetPos = ctx.targetPos.clone();
      this.aimInitialized = true;
    } else {
      if (Math.abs(normalizeAngle(curEntityYaw - this.aimYaw)) > 1.45) {
        this.aimYaw = curEntityYaw;
        this.aimPitch = curEntityPitch;
      }
      const snapDist = this.aimTargetPos.distanceTo(ctx.targetPos);
      if (snapDist > 2.0) {
        this.aimTargetPos = ctx.targetPos.clone();
      } else {
        // Fix 5: Fast close-range tracking at >= 85% cooldown so tight strafes never trigger aim_aligning holds
        const trackAlpha = (reachNow < 1.8 && ctx.cooldownProgress >= 0.85)
          ? 0.92
          : ctx.cooldownProgress >= 0.86
            ? 0.78
            : (ctx.cooldownProgress >= 0.78 ? 0.68 : 0.56);
        this.aimTargetPos.x += (ctx.targetPos.x - this.aimTargetPos.x) * trackAlpha;
        this.aimTargetPos.y += (ctx.targetPos.y - this.aimTargetPos.y) * trackAlpha;
        this.aimTargetPos.z += (ctx.targetPos.z - this.aimTargetPos.z) * trackAlpha;
      }
    }

    const vel = ctx.targetVel || ctx.targetEntity?.velocity;
    let lateralAccel = 0;
    if (vel && this.prevTargetVel && this.prevTargetId === targetId) {
      lateralAccel = Math.hypot(vel.x - this.prevTargetVel.x, vel.z - this.prevTargetVel.z);
    }
    this.prevTargetVel = vel ? { x: vel.x, y: vel.y, z: vel.z } : null;
    this.prevTargetId = targetId;

    this.aimNoisePhase += 0.23;
    this.aimDriftPhase += 0.13;
    const missScale = this.humanAim.missMultiplier || 0;
    const settleFactor = ctx.cooldownProgress >= 0.78 ? 0.45 : 1.0;

    const eyeHeight = this.bot.entity.eyeHeight ?? (this.bot.controlState?.sneak ? 1.27 : 1.62);

    // Human chest/upper-torso vertical drift (stayed inside valid AABB reach clamp on height mismatches)
    const yOffset = this.aimTargetPos.y - ctx.botPos.y;
    const optimalHitboxY = clamp((ctx.botPos.y + eyeHeight) - this.aimTargetPos.y, 0.25, 1.56);
    const verticalHumanDrift = Math.sin(this.aimDriftPhase * 0.61) * 0.11 + Math.cos(this.aimDriftPhase * 1.13) * 0.05;
    let aimHeight = Math.abs(yOffset) > 0.26
      ? clamp(optimalHitboxY + verticalHumanDrift * 0.45, 0.25, 1.56)
      : clamp(1.26 + verticalHumanDrift, 0.98, 1.50);
    if (!ctx.botOnGround && ctx.isFallingForCrit) {
      aimHeight = clamp(Math.max(optimalHitboxY, 1.24) + verticalHumanDrift * 0.3, 0.30, 1.50);
    } else if (ctx.targetRising) {
      aimHeight = clamp(optimalHitboxY + 0.06, 0.30, 1.56);
    }
    if (ctx.useCrouchDodge || this.bot.controlState?.sneak || ctx.inJumpResetArc || this.jumpResetTicks > 0) {
      aimHeight = clamp(aimHeight - 0.10, 0.25, 1.50);
    } else if ((ctx.reachDist ?? ctx.distance) < 1.85 && Math.abs(yOffset) <= 0.22) {
      aimHeight -= 0.06;
    }

    // Fix 5: Zero out lead & torsoDriftAmt at point-blank (reachDist < 1.45) so aimPoint never shifts behind the bot's eyes
    let leadX = 0;
    let leadZ = 0;
    let torsoDriftAmt = 0;
    if (reachNow >= 1.45) {
      const leadDamp = lateralAccel > 0.20 ? 0.30 : 1.0;
      const leadScale = (ctx.targetRetreating ? 0.58 : 0.36) * leadDamp;
      leadX = vel ? vel.x * leadScale : 0;
      leadZ = vel ? vel.z * leadScale : 0;
      const leadMag = Math.hypot(leadX, leadZ);
      if (leadMag > 0.20) {
        leadX = (leadX / leadMag) * 0.20;
        leadZ = (leadZ / leadMag) * 0.20;
      }
      torsoDriftAmt = (Math.sin(this.aimDriftPhase * 0.87) * 0.08 + Math.cos(this.aimDriftPhase * 0.41) * 0.04) *
        (ctx.cooldownProgress >= 0.82 ? 0.72 : 1.0);
    }

    const rawDx = this.aimTargetPos.x - ctx.botPos.x;
    const rawDz = this.aimTargetPos.z - ctx.botPos.z;
    const rawDist = Math.hypot(rawDx, rawDz) || 1;
    const perpX = -rawDz / rawDist;
    const perpZ = rawDx / rawDist;

    const aimPoint = this.aimTargetPos.offset(
      leadX + perpX * torsoDriftAmt,
      aimHeight,
      leadZ + perpZ * torsoDriftAmt
    );

    const dx = aimPoint.x - ctx.botPos.x;
    const dy = aimPoint.y - (ctx.botPos.y + eyeHeight);
    const dz = aimPoint.z - ctx.botPos.z;
    const groundDist = Math.hypot(dx, dz);

    const idealYaw = Math.atan2(-dx, -dz);
    const idealPitch = clamp(Math.atan2(dy, Math.max(0.05, groundDist)), -1.45, 1.45);

    const wallAvoidActiveClose = Boolean(this.lastObstacleState?.collidedH && this.stalledTicks >= 3);
    const obstacleYaw = (ctx.now < this.obstacleAvoidUntil && ((ctx.distance ?? Infinity) > 3.8 || wallAvoidActiveClose))
      ? (this.obstacleYawOffset || 0)
      : 0;

    if (!this.humanAim.enabled) {
      const directYaw = normalizeAngle(idealYaw + obstacleYaw);
      this.aimYaw = directYaw;
      this.aimPitch = idealPitch;
      this.aimErrorYaw = Math.abs(obstacleYaw);
      this.aimErrorPitch = 0;
      if (obstacleYaw === 0) {
        this.bot.lookAt(aimPoint, true);
      } else {
        const eyePosDirect = ctx.botPos.offset(0, eyeHeight, 0);
        this.bot.lookAt(
          eyePosDirect.offset(
            -Math.sin(directYaw) * Math.cos(idealPitch) * 3,
            Math.sin(idealPitch) * 3,
            -Math.cos(directYaw) * Math.cos(idealPitch) * 3
          ),
          true
        );
      }
      return;
    }

    // Realistic wrist micro-sway + subtle tremor (never completely frozen to 0.001 rad)
    const handSwayYaw =
      (Math.sin(this.aimNoisePhase * 0.79) * 0.018 + Math.cos(this.aimNoisePhase * 1.41) * 0.011) *
      settleFactor *
      (1 + missScale * 0.6);
    const handSwayPitch =
      (Math.cos(this.aimNoisePhase * 0.67) * 0.014 + Math.sin(this.aimNoisePhase * 1.23) * 0.009) *
      settleFactor *
      (1 + missScale * 0.6);

    const turnbackActive = ctx.now < this.turnbackUntil && !ctx.cooldownReady && ctx.cooldownProgress < 0.68;
    // Audit upgrade: sharper ~66° pivot (1.15 rad) instead of 0.35 rad so turnbacks actually alter hitbox angle
    const turnbackOffset = turnbackActive ? this.turnbackSide * 1.15 : 0;
    const targetYaw = normalizeAngle(idealYaw + obstacleYaw + turnbackOffset + handSwayYaw);
    const targetPitch = clamp(idealPitch + handSwayPitch, -1.45, 1.45);

    const errYaw = normalizeAngle(targetYaw - this.aimYaw);
    const errPitch = targetPitch - this.aimPitch;
    const absErr = Math.abs(errYaw);

    // Human Fitts'-law spring: fast close-range yaw snapping at >= 85% cooldown
    let stiffnessYaw = 0.50;
    let dampingYaw = 0.32;
    let maxStepYaw = 0.48;

    if (reachNow < 1.8 && ctx.cooldownProgress >= 0.85) {
      stiffnessYaw = 0.82;
      dampingYaw = 0.20;
      maxStepYaw = 0.95;
    } else if (absErr > 0.50) {
      stiffnessYaw = 0.56;
      dampingYaw = 0.28;
      maxStepYaw = 0.82;
    } else if (absErr > 0.18) {
      stiffnessYaw = 0.54;
      dampingYaw = 0.30;
      maxStepYaw = 0.58;
    } else if (ctx.cooldownProgress >= 0.78) {
      stiffnessYaw = 0.62;
      dampingYaw = 0.24;
      maxStepYaw = 0.46;
    }

    const flickOvershoot = absErr > 0.38 ? errYaw * 0.05 : 0;
    const stiffnessPitch = 0.46;
    const dampingPitch = 0.30;
    const maxStepPitch = 0.34;

    const stepYaw = clamp(this.aimVelYaw * dampingYaw + (errYaw + flickOvershoot) * stiffnessYaw, -maxStepYaw, maxStepYaw);
    const stepPitch = clamp(this.aimVelPitch * dampingPitch + errPitch * stiffnessPitch, -maxStepPitch, maxStepPitch);
    this.aimVelYaw = stepYaw;
    this.aimVelPitch = stepPitch;

    this.aimYaw = normalizeAngle(this.aimYaw + stepYaw);
    this.aimPitch = clamp(this.aimPitch + stepPitch, -1.48, 1.48);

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
   * Occasional Close-Range Micro-Strafe Controller:
   * Fires brief (<=130ms) close-range bursts only, then yields back to straight-line momentum.
   */
  updateStrafe(ctx) {
    // Allow tactical off-cooldown angle strafes up to 3.30 reach, airborne Strafe D-Crits/Flyout Crits, OR 1vN crowd escape
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    const allowCrowdEscape = Boolean(
      ctx.crowd?.isOutnumbered &&
      (ctx.crowd.isSurrounded || ctx.crowd.closeAttackerCount >= 2) &&
      ctx.cooldownProgress < 0.64 &&
      ctx.crowd.escapeVector &&
      this.bot.entity
    );
    const allowAirCritStrafe = Boolean(
      !ctx.botOnGround &&
      (ctx.useStrafeDCrit || ctx.useStrafeFlyoutCrit) &&
      !ctx.inJumpResetArc &&
      !ctx.deflectArmed &&
      reach <= 3.15
    );
    const allowTacticalMicroStrafe = Boolean(
      ctx.useStrafe &&
      reach <= 3.30 &&
      ctx.cooldownProgress < 0.68 &&
      !ctx.inJumpResetArc
    );

    if (!allowCrowdEscape && !allowTacticalMicroStrafe && !allowAirCritStrafe) {
      this.clearStrafe();
      return;
    }

    if (allowCrowdEscape) {
      const yaw = this.bot.entity.yaw;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const dotRight = ctx.crowd.escapeVector.x * rightX + ctx.crowd.escapeVector.z * rightZ;
      this.strafeDirection = dotRight >= 0 ? 'right' : 'left';
      this.strafeUntil = ctx.now + 150;
      this.bot.setControlState('left', this.strafeDirection === 'left');
      this.bot.setControlState('right', this.strafeDirection === 'right');
      return;
    }

    if (!allowAirCritStrafe && ctx.now < this.strafePauseUntil) {
      this.bot.setControlState('left', false);
      this.bot.setControlState('right', false);
      return;
    }

    const enemyYawVel = this.ai?.enemyYawVel || 0;
    const activeSweepDodge = Math.abs(enemyYawVel) > 0.035 && ctx.enemyCooldownProgress >= 0.70;

    if (!this.strafeDirection || ctx.now >= this.strafeUntil || activeSweepDodge) {
      if (!activeSweepDodge && !allowAirCritStrafe && this.strafeUntil > 0 && ctx.now >= this.strafeUntil) {
        this.strafeUntil = 0;
        this.strafePauseUntil = ctx.now + (reach <= 2.10 ? 135 : 95);
        this.bot.setControlState('left', false);
        this.bot.setControlState('right', false);
        return;
      }
      // Pick side away from enemy crosshair or snap-reverse against their active crosshair velocity
      let chosen = (this.lastDeflectAt > 0 && this.strafeDirection)
        ? (this.strafeDirection === 'left' ? 'right' : 'left')
        : (this.botIndex % 2 === 0 ? 'left' : 'right');
      if (activeSweepDodge) {
        chosen = enemyYawVel > 0 ? 'left' : 'right';
      } else if (ctx.targetEntity?.position && ctx.botPos && typeof ctx.targetEntity.yaw === 'number') {
        const yawToBot = Math.atan2(-(ctx.botPos.x - ctx.targetEntity.position.x), -(ctx.botPos.z - ctx.targetEntity.position.z));
        const enemyAimOffset = normalizeAngle(ctx.targetEntity.yaw - yawToBot);
        if (Math.abs(enemyAimOffset) > 0.08 && Math.abs(enemyAimOffset) < 0.85) {
          // Fix 1: Dodge away from enemy crosshair (in Mineflayer, left moves toward +relX)
          chosen = enemyAimOffset > 0 ? 'left' : 'right';
        }
      }
      this.strafeDirection = chosen;
      this.strafeUntil = ctx.now + (allowAirCritStrafe ? 210 : (reach <= 2.15 ? 145 : 185));
      this.lastDeflectAt = ctx.now;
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

  isTargetPositionOnGround(pos) {
    if (!pos || typeof this.bot.blockAt !== 'function') return true;
    const minY = pos.y - 0.08;
    const maxY = pos.y + 0.05;
    for (const dx of [-0.28, 0.28]) {
      for (const dz of [-0.28, 0.28]) {
        const samplePos = pos.offset(dx, -0.05, dz);
        const block = this.bot.blockAt(samplePos, false);
        if (!block || block.boundingBox === 'empty' || !Array.isArray(block.shapes) || block.shapes.length === 0) {
          continue;
        }
        const blockY = block.position?.y ?? Math.floor(samplePos.y);
        for (const shape of block.shapes) {
          if (!shape) continue;
          const worldTopY = blockY + shape[4];
          if (worldTopY >= minY && worldTopY <= maxY) {
            return true;
          }
        }
      }
    }
    return false;
  }

  updateTargetMotionTracker(targetEntity, now) {
    if (!targetEntity?.position) {
      this.trackedMotionTargetId = null;
      this.lastTrackedTargetPos = null;
      this.lastTrackedTargetAt = 0;
      this.trackedTargetVel = { x: 0, y: 0, z: 0 };
      this.targetAirborneTicks = 0;
      return {
        vel: { x: 0, y: 0, z: 0 },
        velY: 0,
        horizSpeed: 0,
        onGround: true,
      };
    }

    const pos = targetEntity.position;
    if (this.trackedMotionTargetId !== targetEntity.id || !this.lastTrackedTargetPos) {
      this.trackedMotionTargetId = targetEntity.id;
      this.lastTrackedTargetPos = pos.clone();
      this.lastTrackedTargetAt = now;
      const fallbackVel = targetEntity.velocity || { x: 0, y: 0, z: 0 };
      this.trackedTargetVel = { x: fallbackVel.x || 0, y: fallbackVel.y || 0, z: fallbackVel.z || 0 };
      const onGroundInit = this.isTargetPositionOnGround(pos) && Math.abs(this.trackedTargetVel.y) < 0.08;
      this.targetAirborneTicks = onGroundInit ? 0 : 1;
      return {
        vel: this.trackedTargetVel,
        velY: this.trackedTargetVel.y,
        horizSpeed: Math.hypot(this.trackedTargetVel.x, this.trackedTargetVel.z),
        onGround: onGroundInit,
      };
    }

    const dtMs = Math.max(25, now - this.lastTrackedTargetAt);
    const dtTicks = clamp(dtMs / 50, 0.5, 4);
    const dx = (pos.x - this.lastTrackedTargetPos.x) / dtTicks;
    const dy = (pos.y - this.lastTrackedTargetPos.y) / dtTicks;
    const dz = (pos.z - this.lastTrackedTargetPos.z) / dtTicks;

    const teleportJump = Math.hypot(dx, dy, dz) > 2.2;
    if (teleportJump) {
      this.trackedTargetVel = { x: 0, y: 0, z: 0 };
    } else {
      // Smooth slight network packet jitter while keeping instant Y responsiveness for jump/fall detection
      this.trackedTargetVel = {
        x: this.trackedTargetVel.x * 0.30 + dx * 0.70,
        y: Math.abs(dy) > 0.04 ? dy : this.trackedTargetVel.y * 0.40 + dy * 0.60,
        z: this.trackedTargetVel.z * 0.30 + dz * 0.70,
      };
    }

    this.lastTrackedTargetPos = pos.clone();
    this.lastTrackedTargetAt = now;

    // Incorporate packet velocity spike right after KB before position delta arrives
    const pktVel = targetEntity.velocity;
    const recentKb = now - this.lastTargetHurtAt < 120;
    const effVelY = recentKb && pktVel && Math.abs(pktVel.y) > Math.abs(this.trackedTargetVel.y)
      ? pktVel.y
      : this.trackedTargetVel.y;

    const supportOnGround = this.isTargetPositionOnGround(pos);
    const onGround = Boolean(supportOnGround && Math.abs(effVelY) < 0.075 && !recentKb);
    if (onGround) {
      this.targetAirborneTicks = 0;
    } else {
      this.targetAirborneTicks += 1;
    }

    return {
      vel: { x: this.trackedTargetVel.x, y: effVelY, z: this.trackedTargetVel.z },
      velY: effVelY,
      horizSpeed: Math.hypot(this.trackedTargetVel.x, this.trackedTargetVel.z),
      onGround,
    };
  }

  getBlockCollisionInfo(pos, baseY = null) {
    if (!pos || typeof this.bot.blockAt !== 'function') {
      return { solid: false, maxY: 0, worldTopY: 0, isFenceOrWall: false, block: null };
    }
    const block = this.bot.blockAt(pos, false);
    if (!block || block.boundingBox === 'empty' || !Array.isArray(block.shapes) || block.shapes.length === 0) {
      return { solid: false, maxY: 0, worldTopY: 0, isFenceOrWall: false, block };
    }
    let maxY = 0;
    for (const shape of block.shapes) {
      if (shape && typeof shape[4] === 'number' && shape[4] > maxY) {
        maxY = shape[4];
      }
    }
    const worldTopY = (block.position?.y ?? Math.floor(pos.y)) + maxY;
    if (baseY !== null && worldTopY - baseY <= 0.56) {
      // Auto-steppable via prismarine-physics stepHeight (0.6): carpets, bottom slabs, repeaters
      return { solid: false, maxY, worldTopY, isFenceOrWall: false, block };
    }
    if (baseY === null && maxY <= 0.55) {
      return { solid: false, maxY, worldTopY, isFenceOrWall: false, block };
    }
    const name = block.name || '';
    const isFenceOrWall = maxY > 1.05 || name.includes('fence') || name.includes('wall');
    return { solid: true, maxY, worldTopY, isFenceOrWall, block };
  }

  hasCeilingObstacle(pos, botBaseY) {
    if (!pos || typeof this.bot.blockAt !== 'function') return false;
    const block = this.bot.blockAt(pos, false);
    if (!block || block.boundingBox === 'empty' || !Array.isArray(block.shapes) || block.shapes.length === 0) {
      return false;
    }
    const blockY = block.position?.y ?? Math.floor(pos.y);
    for (const shape of block.shapes) {
      if (!shape) continue;
      const worldMinY = blockY + shape[1];
      const worldMaxY = blockY + shape[4];
      if (worldMinY < botBaseY + 2.72 && worldMaxY > botBaseY + 1.78) {
        return true;
      }
    }
    return false;
  }

  probeDirection(botPos, dirX, dirZ, dists = [0.55, 0.95]) {
    const rightX = -dirZ;
    const rightZ = dirX;
    const lateralOffsets = [
      { key: 'left', off: -0.27 },
      { key: 'center', off: 0 },
      { key: 'right', off: 0.27 },
    ];

    let blocked = false;
    let leftShoulderBlocked = false;
    let centerBlocked = false;
    let rightShoulderBlocked = false;
    let canStepJump = false;
    let wallBlocked = false;

    const headCeilingBlocked = this.hasCeilingObstacle(botPos.offset(0, 2.15, 0), botPos.y);

    for (let di = 0; di < dists.length; di++) {
      const d = dists[di];
      const isImmediate = di === 0 || d <= 0.72;
      for (const lat of lateralOffsets) {
        const px = botPos.x + dirX * d + rightX * lat.off;
        const pz = botPos.z + dirZ * d + rightZ * lat.off;
        const footPos = botPos.offset(px - botPos.x, 0.15, pz - botPos.z);
        const waistPos = botPos.offset(px - botPos.x, 1.08, pz - botPos.z);
        const footInfo = this.getBlockCollisionInfo(footPos, botPos.y);
        const waistInfo = this.getBlockCollisionInfo(waistPos);

        if (!footInfo.solid && !waistInfo.solid) continue;

        blocked = true;
        if (lat.key === 'left') leftShoulderBlocked = true;
        if (lat.key === 'center') centerBlocked = true;
        if (lat.key === 'right') rightShoulderBlocked = true;

        if (waistInfo.solid) {
          if (isImmediate || !footInfo.solid) {
            wallBlocked = true;
          }
        } else if (footInfo.isFenceOrWall) {
          wallBlocked = true;
        } else if (footInfo.solid) {
          const topClear = !this.hasCeilingObstacle(botPos.offset(px - botPos.x, 2.08, pz - botPos.z), botPos.y);
          if (!headCeilingBlocked && topClear && footInfo.worldTopY - botPos.y <= 1.25) {
            canStepJump = true;
          } else {
            wallBlocked = true;
          }
        }
      }
    }

    return {
      blocked,
      leftShoulderBlocked,
      centerBlocked,
      rightShoulderBlocked,
      canStepJump,
      wallBlocked,
    };
  }

  pickOpenStrafeSide(botPos, yaw, targetPos) {
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);
    const leftX = -Math.cos(yaw);
    const leftZ = Math.sin(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);

    const scoreSide = (sx, sz) => {
      let score = 0;
      for (const dist of [0.8, 1.45, 2.1]) {
        const p = this.probeDirection(botPos, sx, sz, [dist]);
        if (!p.blocked) score += 3;
        else if (p.canStepJump && !p.wallBlocked) score += 1.5;
        else if (p.wallBlocked) score -= 3;

        const diagX = fwdX * 0.65 + sx * 0.76;
        const diagZ = fwdZ * 0.65 + sz * 0.76;
        const dp = this.probeDirection(botPos, diagX, diagZ, [dist]);
        if (!dp.blocked) score += 2;
        else if (dp.canStepJump && !dp.wallBlocked) score += 1;
        else if (dp.wallBlocked) score -= 2;
      }
      if (targetPos) {
        const toTgtX = targetPos.x - botPos.x;
        const toTgtZ = targetPos.z - botPos.z;
        const len = Math.hypot(toTgtX, toTgtZ) || 1;
        score += ((toTgtX / len) * sx + (toTgtZ / len) * sz) * 0.8;
      }
      return score;
    };

    const leftScore = scoreSide(leftX, leftZ);
    const rightScore = scoreSide(rightX, rightZ);
    if (Math.abs(leftScore - rightScore) < 0.35) {
      return this.obstacleAvoidSide || (this.botIndex % 2 === 0 ? 'left' : 'right');
    }
    return leftScore > rightScore ? 'left' : 'right';
  }

  updateObstacleState(ctx) {
    if (!this.following || !this.inCombat || !ctx.botPos || !this.bot.entity) {
      this.lastTickPos = null;
      this.stalledTicks = 0;
      this.collidedTicks = 0;
      this.obstacleAvoidUntil = 0;
      this.obstacleYawOffset = 0;
      this.shoulderStrafeSide = null;
      this.lastObstacleState = null;
      return null;
    }

    const movedHoriz = this.lastTickPos
      ? Math.hypot(ctx.botPos.x - this.lastTickPos.x, ctx.botPos.z - this.lastTickPos.z)
      : 1;
    this.lastTickPos = ctx.botPos.clone();

    const collidedH = Boolean(this.bot.entity.isCollidedHorizontally);
    this.collidedTicks = collidedH ? this.collidedTicks + 1 : 0;

    if (this.wasTryingMove && (collidedH || movedHoriz < 0.032)) {
      this.stalledTicks += 1;
    } else if (!collidedH && movedHoriz >= 0.08) {
      this.stalledTicks = 0;
    } else if (!this.wasTryingMove) {
      this.stalledTicks = Math.max(0, this.stalledTicks - 1);
    }

    const yaw = typeof this.bot.entity.yaw === 'number' ? this.bot.entity.yaw : 0;
    const fwdX = -Math.sin(yaw);
    const fwdZ = -Math.cos(yaw);

    const frontProbe = this.probeDirection(ctx.botPos, fwdX, fwdZ, [0.55, 0.95]);
    const backProbe = this.probeDirection(ctx.botPos, -fwdX, -fwdZ, [0.52, 0.88]);

    const shoulderOnlyClip =
      !frontProbe.wallBlocked &&
      !frontProbe.centerBlocked &&
      (frontProbe.leftShoulderBlocked !== frontProbe.rightShoulderBlocked);

    if (shoulderOnlyClip && !frontProbe.canStepJump) {
      this.shoulderStrafeSide = frontProbe.leftShoulderBlocked ? 'right' : 'left';
      this.shoulderStrafeUntil = ctx.now + 160;
    } else if (ctx.now >= this.shoulderStrafeUntil) {
      this.shoulderStrafeSide = null;
    }

    const needsWallDetour =
      (frontProbe.wallBlocked && (collidedH || this.stalledTicks >= 2 || (ctx.distance ?? Infinity) > 2.4)) ||
      (collidedH && !frontProbe.canStepJump && this.stalledTicks >= 2) ||
      (this.stalledTicks >= 4 && !frontProbe.canStepJump && !this.bot.controlState?.back);

    if (needsWallDetour) {
      if (this.stalledTicks >= 10 && ctx.now >= this.obstacleAvoidFlipAt) {
        this.obstacleAvoidSide = this.obstacleAvoidSide === 'left' ? 'right' : 'left';
        this.obstacleAvoidFlipAt = ctx.now + 700;
        this.stalledTicks = 3;
      } else if (ctx.now >= this.obstacleAvoidUntil) {
        this.obstacleAvoidSide = this.pickOpenStrafeSide(ctx.botPos, yaw, ctx.targetPos);
      }
      this.obstacleAvoidUntil = ctx.now + 460;
      this.clearObstacleTicks = 0;
    } else if (ctx.now < this.obstacleAvoidUntil) {
      if (!collidedH && !frontProbe.blocked && movedHoriz >= 0.11) {
        this.clearObstacleTicks += 1;
        if (this.clearObstacleTicks >= 3) {
          this.obstacleAvoidUntil = 0;
          this.obstacleYawOffset = 0;
          this.clearObstacleTicks = 0;
        }
      } else {
        this.clearObstacleTicks = 0;
      }
    } else {
      this.obstacleYawOffset = 0;
      this.clearObstacleTicks = 0;
    }

    const allowCloseWallYaw = collidedH && this.stalledTicks >= 3;
    if (ctx.now < this.obstacleAvoidUntil && ((ctx.distance ?? Infinity) > 3.8 || allowCloseWallYaw) && (frontProbe.wallBlocked || collidedH)) {
      const angle = this.stalledTicks >= 6 ? 1.22 : 0.95;
      this.obstacleYawOffset = this.obstacleAvoidSide === 'left' ? angle : -angle;
    } else if (ctx.now >= this.obstacleAvoidUntil || ((ctx.distance ?? Infinity) <= 3.8 && !allowCloseWallYaw)) {
      this.obstacleYawOffset = 0;
    }

    const state = {
      collidedH,
      movedHoriz,
      frontProbe,
      backProbe,
      avoidingWall: ctx.now < this.obstacleAvoidUntil,
      avoidSide: this.obstacleAvoidSide,
      shoulderSide: ctx.now < this.shoulderStrafeUntil ? this.shoulderStrafeSide : null,
    };
    this.lastObstacleState = state;
    return state;
  }

  /**
   * Cooldown-Synced Straight-Line Sprint Reset Selector:
   * - S-Tap when inside <= 2.48 reach to carve back into the 2.55-2.90 3-block combo sweet spot
   * - W-Tap when at optimal 2.48-2.90 reach to reset sprint KB with near-zero momentum loss
   * - Micro Sprint-Toggle (keep W held, drop sprint 1 tick) when chasing/retreating so speed never drops
   */
  schedulePostHitTap(ctx) {
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    if (!ctx.botOnGround) {
      if (reach < 2.85 && !ctx.targetFacingAway && !ctx.targetActivelyRunning) {
        this.sprintResetUntil = ctx.now + 55;
        this.setSprintState(false);
      }
      return;
    }
    if (ctx.targetCornered) {
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = ctx.now + 55;
      this.setSprintState(false);
      return;
    }

    const ping = this.bot.players[this.targetUsername]?.ping || 0;
    const pingOffset = ping < 50 ? 0 : ping < 100 ? 12 : ping < 200 ? 22 : 30;
    const cooldownMs = this.getHeldWeaponCooldown();
    const maxTapMs = Math.max(85, Math.floor(cooldownMs * 0.25));

    // Section 4.5 Sprint Sweep: intentionally keep W + Sprint held WITHOUT resetting sprint so the follow-up hit deals low KB and pins S-holders in combo!
    if (ctx.useSprintSweep) {
      this.sprintSweepsInRow += 1;
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(true);
      this.debugLog('RESET', `SPRINT-SWEEP (no reset) | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    // When backing/retreating outside close chest range or closing from outer combo edge -> 1-2 tick Sprint Toggle (keeps W held so chase speed never drops!)
    // Inside <= 2.15 reach, NEVER keep W held unless they are genuinely turning/sprinting away (otherwise we dive straight into r<1.4 chest trades!)
    if (
      ctx.targetActivelyRunning ||
      ctx.targetFacingAway ||
      reach > 2.88 ||
      (ctx.targetRetreating && reach > 2.15)
    ) {
      this.sprintSweepsInRow = 0;
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = ctx.now + 58;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(false);
      this.debugLog('RESET', `SPRINT-TOGGLE 58ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    this.sprintSweepsInRow = 0;

    // Close / mid-pocket -> unconditional crisp S-Tap back into 2.7-2.95 3-block combo sweet spot
    if (this.hasTechnique('sTap') && reach <= 2.58) {
      const baseMs = reach < 1.80 ? 140 : reach < 2.15 ? 115 : reach < 2.42 ? 96 : 80;
      const sDuration = Math.min(maxTapMs, baseMs + Math.min(20, pingOffset));
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.sTapUntil = ctx.now + sDuration;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
      this.debugLog('RESET', `S-TAP ${sDuration}ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    // Optimal edge reach (2.42 - 2.88) -> crisp 2-tick W-Tap (90ms) to reset sprint KB & hold 2.65-2.95 edge spacing!
    if (ctx.sprintResetStyle === 'pausingWTap' && this.hasTechnique('pausingWTap')) {
      const wDuration = Math.min(maxTapMs, 98 + Math.min(18, pingOffset));
      this.sTapUntil = 0;
      this.sprintResetUntil = 0;
      this.wTapUntil = ctx.now + wDuration;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.debugLog('RESET', `PAUSING W-TAP ${wDuration}ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    if (this.hasTechnique('wTap')) {
      const wDuration = Math.min(maxTapMs, 88 + Math.min(18, pingOffset));
      this.sTapUntil = 0;
      this.sprintResetUntil = 0;
      this.wTapUntil = ctx.now + wDuration;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.debugLog('RESET', `W-TAP ${wDuration}ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
    }
  }

  updateMovement(ctx) {
    this.movementSetSprintThisTick = false;
    if (!this.following || !this.inCombat || !ctx.botPos) {
      this.wasTryingMove = false;
      return;
    }

    if (ctx.healMetrics?.blocksCombatMovement) {
      this.wasTryingMove = true;
      return;
    }

    const obs = this.lastObstacleState;

    // Mobile Eating / Gap Kiting: never stand frozen for 1.6s while eating a golden apple!
    if (ctx.isEating) {
      this.bot.setControlState('sneak', false);
      const backBlocked = Boolean(obs?.backProbe?.blocked || (obs?.collidedH && this.bot.controlState?.back));
      const backWallBlocked = Boolean(obs?.backProbe?.wallBlocked || (obs?.collidedH && !obs?.backProbe?.canStepJump));
      if (ctx.targetPos && ctx.distance < 3.85) {
        this.bot.setControlState('forward', false);
        this.setSprintState(false);
        this.bot.setControlState('back', !backWallBlocked);
        if (backWallBlocked && obs?.avoidSide) {
          this.bot.setControlState('left', obs.avoidSide === 'left');
          this.bot.setControlState('right', obs.avoidSide === 'right');
        } else {
          this.clearStrafe();
        }
        this.bot.setControlState('jump', Boolean((ctx.botOnGround && (!backWallBlocked || obs?.backProbe?.canStepJump)) || ctx.botInWater));
      } else if (ctx.targetPos && ctx.distance < 5.6) {
        this.bot.setControlState('forward', false);
        this.setSprintState(false);
        this.bot.setControlState('back', !backWallBlocked);
        if (backWallBlocked && obs?.avoidSide) {
          this.bot.setControlState('left', obs.avoidSide === 'left');
          this.bot.setControlState('right', obs.avoidSide === 'right');
        } else {
          this.clearStrafe();
        }
        this.bot.setControlState('jump', Boolean((ctx.botOnGround && obs?.backProbe?.canStepJump) || ctx.botInWater));
      } else {
        this.clearStrafe();
        this.bot.setControlState('back', false);
        this.bot.setControlState('jump', Boolean(ctx.botInWater));
      }
      this.wasTryingMove = Boolean(this.bot.controlState?.back || this.bot.controlState?.left || this.bot.controlState?.right);
      return;
    }

    if (!ctx.targetPos || !ctx.targetEntity) {
      this.bot.clearControlStates();
      this.setSprintState(false);
      return;
    }

    const isUsingNow = Boolean(
      this.bot.utils?.isUsingItem?.() ||
      this.bot.spectra?.state?.using ||
      this.bot.usingHeldItem ||
      this.bot.isUsingHeldItem
    );
    if (
      isUsingNow &&
      (ctx.hasOffHandShield || this.bot.heldItem?.name === 'shield') &&
      (ctx.cooldownProgress >= 0.55 ||
        ctx.winningTrade ||
        ctx.useAgroCritSpam ||
        ctx.healMetrics?.lethalPopCheck ||
        ctx.healMetrics?.enemyHoldingAxe)
    ) {
      this.bot.deactivateItem();
    }

    const shouldSneak = Boolean(
      this.hasTechnique('crouchDodge') &&
      (ctx.now < this.crouchDodgeUntil || ctx.useCrouchDodge) &&
      !obs?.collidedH &&
      this.stalledTicks === 0 &&
      ctx.botOnGround
    );
    this.bot.setControlState('sneak', shouldSneak);

    // Healing Disengage: ONLY runs when HP is critically low & HealingEngine explicitly needs distance to eat/pot (never in normal trades!).
    // Turn and sprint-jump away at >= 3.2m instead of slow S-walking into combos.
    if (
      ctx.healMetrics?.wantsDisengage &&
      !ctx.healMetrics?.forceFlyoutDisengage &&
      !ctx.botInCobweb &&
      ctx.swordState !== 'FLYOUT_EXIT' &&
      (ctx.healMetrics?.action === 'band4_disengage_to_5m' || ctx.healMetrics?.action === 'band3_create_window')
    ) {
      if (ctx.distance >= 3.20) {
        const escapeYaw = this.healing?.computeBestEscapeYaw?.(ctx);
        if (typeof escapeYaw === 'number') {
          this.bot.look(escapeYaw, 0, true);
          this.aimInitialized = false;
        }
        this.bot.setControlState('back', false);
        this.clearStrafe();
        this.bot.setControlState('forward', true);
        this.setSprintState(true);
        this.bot.setControlState('jump', Boolean(ctx.botOnGround || ctx.botInWater));
        this.wasTryingMove = true;
        return;
      }
    }

    // Crisp HT1 Flyout Trade Exit + Strafe-Flyout Crit: angle-strafe away from enemy crosshair + jump crit out of reach
    if (ctx.swordState === 'FLYOUT_EXIT') {
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.sHoldDeflectUntil = 0;
      this.deflectArmedUntil = 0;
      this.hopWaitingJump = false;
      const reachFly = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
      const backWallBlocked = Boolean(obs?.backProbe?.wallBlocked || (obs?.collidedH && !obs?.backProbe?.canStepJump));
      let flyoutSide = (this.botIndex + Math.floor(ctx.now / 850)) % 2 === 0 ? 'left' : 'right';
      if (backWallBlocked && obs?.avoidSide) {
        flyoutSide = obs.avoidSide;
      } else if (ctx.targetEntity?.position && ctx.botPos && typeof ctx.targetEntity.yaw === 'number') {
        const yawToBot = Math.atan2(-(ctx.botPos.x - ctx.targetEntity.position.x), -(ctx.botPos.z - ctx.targetEntity.position.z));
        const enemyAimOffset = normalizeAngle(ctx.targetEntity.yaw - yawToBot);
        if (Math.abs(enemyAimOffset) > 0.06 && Math.abs(enemyAimOffset) < 0.90) {
          // Fix 1: Dodge away from enemy crosshair (in Mineflayer, left moves toward +relX)
          flyoutSide = enemyAimOffset > 0 ? 'left' : 'right';
        }
      }
      // If falling for a mid-flyout crit near the 2.65-3.00 edge, pause S briefly so we don't drift outside 3.00 1 tick before Tick 8!
      // Once lastFlyoutHadCrit is true, release hold so we cleanly fly out past opponent reach (> 3.00).
      const holdReachForFlyoutCrit = Boolean(
        ctx.useFlyoutCrit &&
        !this.ai?.lastFlyoutHadCrit &&
        !ctx.botOnGround &&
        reachFly <= 3.00 &&
        ctx.cooldownProgress >= 0.50 &&
        reachFly >= 2.82
      );
      // Section 3.2 "Hit Before Flyout": if grounded & cooldown >= 76% inside 2.80m, land 1 hit to strip enemy's lunge momentum right before S+Jump!
      const prepHitBeforeFlyout = Boolean(
        !this.ai?.lastFlyoutHadCrit &&
        ctx.botOnGround &&
        reachFly <= 2.80 &&
        !backWallBlocked &&
        ctx.hurtClear &&
        ctx.cooldownProgress >= 0.76 &&
        (ctx.consecutiveHitsTaken >= 2 || ctx.healMetrics?.forceFlyoutDisengage)
      );
      if (prepHitBeforeFlyout) {
        this.bot.setControlState('back', false);
        this.clearStrafe();
        this.bot.setControlState('forward', true);
        this.setSprintState(!ctx.doingTask);
        if (!ctx.doingTask) this.movementSetSprintThisTick = true;
        this.bot.setControlState('jump', false);
        this.wasTryingMove = true;
        return;
      }
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', !backWallBlocked && !holdReachForFlyoutCrit);
      this.bot.setControlState('left', flyoutSide === 'left');
      this.bot.setControlState('right', flyoutSide === 'right');
      this.bot.setControlState('jump', Boolean((!this.ai?.lastFlyoutHadCrit && ctx.botOnGround && (!ctx.targetRetreating || obs?.backProbe?.canStepJump)) || ctx.botInWater));
      this.wasTryingMove = true;
      return;
    }

    const readyForOptimalLunge =
      !ctx.isStrafing &&
      ctx.straightLineMs >= 110 &&
      ctx.sprintRampMs >= 110;

    const weaponCooldownMs = this.getHeldWeaponCooldown();
    // Jump so Tick 8 falling crit (+400ms) always hits >= 0.92 cooldown cleanly before landing!
    const optimalCritJumpProgress = clamp((weaponCooldownMs - 435) / weaponCooldownMs, 0.30, 0.72);

    const wantsCritMode =
      !ctx.useFallingSprintHit &&
      !ctx.stayGroundedForTrade &&
      (ctx.useAgroCritSpam ||
        ctx.mode === 'crit' ||
        ctx.mode === 'doubleCrit' ||
        ctx.useLungeDCrit ||
        ctx.useFlyoutLungeUppercut ||
        ctx.useHopCrit ||
        ctx.usePCrit ||
        ctx.useUppercut);

    const groundedCritRecoveryOk =
      ctx.useAgroCritSpam ||
      ctx.useCritChase ||
      ctx.deflectPunishActive ||
      ctx.usePCrit ||
      (ctx.groundedTicks >= 1 && ctx.cooldownProgress >= 0.24) ||
      ctx.groundedTicks >= 2;

    const reachDist = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;

    const cdAllowsCritJump =
      ctx.cooldownProgress < (this.doubleCritReady ? 0.78 : ((ctx.enemyOnCooldown || !ctx.targetAimingAtMe) ? 0.74 : 0.66)) ||
      ((ctx.targetEatingOrUsing || ctx.targetNotMoving || ctx.targetInCobweb || ctx.targetActivelyRunning || ctx.targetFacingAway) && ctx.cooldownProgress < 0.88) ||
      (targetFacingAwayOrDefenseless(ctx) && ctx.cooldownProgress < 0.80) ||
      (ctx.enemyOnCooldown && reachDist <= 2.45 && ctx.cooldownProgress < 0.82);

    function targetFacingAwayOrDefenseless(c) {
      return Boolean(c.targetFacingAway || c.deflectPunishActive || c.opponentWhiffedRecently);
    }

    const canJumpCritNow =
      wantsCritMode &&
      groundedCritRecoveryOk &&
      cdAllowsCritJump &&
      (!ctx.recentlyHit || ctx.enemyOnCooldown || ctx.targetEatingOrUsing || ctx.targetNotMoving) &&
      !ctx.deflectArmed &&
      (reachDist >= 1.35 || this.doubleCritReady || ctx.targetEatingOrUsing || ctx.targetNotMoving || ctx.targetInCobweb || ctx.targetFacingAway || ctx.targetActivelyRunning) &&
      (ctx.useAgroCritSpam ||
        ctx.safeToJumpCrit ||
        ctx.targetEatingOrUsing ||
        ctx.targetNotMoving ||
        ctx.targetInCobweb ||
        ctx.targetFacingAway ||
        ctx.usePCrit ||
        ctx.useUppercut ||
        ctx.useFlyoutLungeUppercut ||
        this.doubleCritReady);

    if (ctx.swordState === 'ENGAGE_NEUTRAL') {
      this.tradeCritsLanded = 0;
    }

    // Clear tap timers early enough for >= 150ms (3+ ticks) uninterrupted W+Sprint ramp BEFORE 84.6% (546ms) Sprint Hits!
    const fastClearThreshold = reachDist < 1.65
      ? 0.62
      : ((ctx.heldCategory === 'sword' && ctx.useFastAdvantageHit) ? 0.58 : 0.66);
    if (reachDist >= 3.04 || ctx.cooldownProgress >= fastClearThreshold || ctx.targetRetreating || ctx.targetFacingAway) {
      this.sTapUntil = 0;
      this.postCritBackUntil = 0;
    }
    if (reachDist >= 3.25 || ctx.cooldownProgress >= fastClearThreshold || ctx.targetActivelyRunning) {
      this.wTapUntil = 0;
    }
    if (ctx.cooldownProgress >= fastClearThreshold) {
      this.sprintResetUntil = 0;
    }

    const inTurnback = ctx.now < this.turnbackUntil;
    const inSHoldDeflect = ctx.now < this.sHoldDeflectUntil && reachDist <= 2.88;
    const inThreeBlocker = ctx.now < this.threeBlockerUntil && reachDist >= (ctx.consecutiveHitsLanded === 0 ? 2.88 : 2.74) && reachDist <= 3.32 && !ctx.targetRetreating && !ctx.targetFacingAway && (ctx.consecutiveHitsLanded === 0 || ctx.cooldownProgress < 0.64);
    const inThreeBlockerStepBack = inThreeBlocker && (ctx.consecutiveHitsLanded === 0 ? reachDist <= 3.04 : reachDist <= 2.76);
    // Release pause ~75ms (2 ticks) early in movement so W+Sprint is ALREADY pre-armed before shouldSwingNow fires!
    const inDelayedSprintPause =
      ctx.delaySprintHit &&
      ctx.cooldownProgress >= 0.68 &&
      ctx.now < this.delayedSprintHitUntil - 75 &&
      reachDist < 2.78 &&
      !ctx.targetRetreating;
    const inDelayedSprintBack = inDelayedSprintPause && reachDist < 2.35;
    const inWhiffBaitStep = Boolean(
      ctx.useWhiffBait &&
      ctx.botOnGround &&
      reachDist < 3.12 &&
      !ctx.targetRetreating
    );

    const advReadyForStrike = ctx.useFastAdvantageHit
      ? (ctx.swordAdvantageReady || ctx.cooldownProgress >= (ctx.effectiveFastThreshold ?? FAST_SPRINT_THRESHOLD))
      : ctx.cooldownProgress >= FAST_SPRINT_THRESHOLD;

    const shouldCommitAirCrit = this.shouldCommitAirCrit(ctx, wantsCritMode);

    const readyForSprintStrike =
      !wantsCritMode &&
      !inDelayedSprintPause &&
      !inWhiffBaitStep &&
      (ctx.botOnGround || ctx.useFallingSprintHit) &&
      advReadyForStrike &&
      reachDist <= 3.08 &&
      !inThreeBlocker &&
      !inSHoldDeflect &&
      !(ctx.allowHitSelect && ctx.now < this.hitSelectUntil - 75);

    const inSTap =
      !ctx.inJumpResetArc &&
      !readyForSprintStrike &&
      this.hasTechnique('sTap') &&
      (ctx.now < this.sTapUntil ||
        (ctx.now < this.postCritBackUntil && reachDist < 2.30 && !ctx.targetRetreating && !ctx.targetFacingAway) ||
        (ctx.useSTapDeflect && reachDist <= 2.08 && ctx.cooldownProgress < 0.60) ||
        (ctx.useBacksweep && reachDist <= 2.20 && ctx.cooldownProgress < 0.60)) &&
      ctx.distance < STAP_MAX_DISTANCE;

    const inWTap =
      !ctx.inJumpResetArc &&
      !readyForSprintStrike &&
      ctx.now < this.wTapUntil;

    const inSprintReset =
      !ctx.inJumpResetArc &&
      !readyForSprintStrike &&
      ctx.now < this.sprintResetUntil;

    const inHopPause = this.hopWaitingJump && ctx.now < this.hopPhaseUntil;

    // Preserve W+Sprint during the rising phase of a Jump Reset so horizontal KB cancels cleanly;
    // Fix 3: Drop sprint earlier when timed air crit is committed (cd >= 0.56 or botVelY < 0.22) so crit_sprint_stop_guard never stalls!
    const jumpResetRising = ctx.inJumpResetArc && ctx.botVelY > -0.05 && this.fallingTicks === 0;
    const dropSprintForCrit = Boolean(
      !ctx.botOnGround &&
      shouldCommitAirCrit &&
      !jumpResetRising &&
      ((wantsCritMode && (ctx.botVelY < (reachDist <= 2.85 && !ctx.useCritChase ? 0.20 : 0.16) || this.fallingTicks >= 1 || ctx.cooldownProgress >= 0.62)) ||
        (this.fallingTicks >= 1 && ctx.botVelY <= -0.06 && reachDist <= 2.75))
    );

    // Cooldown-synced 3-block combo edge surfing + D-crit chain spacing:
    // Keep chest-dive spacing (< 1.85 reach) active up to cd=72% so bots never hold W+Sprint into r=0.2-1.4 nose-to-nose trades,
    // while leaving >=100ms (2 full ticks) before cd=84.6% for W+Sprint to engage cleanly!
    const midComboNow = this.consecutiveHitsLanded >= 1 && !ctx.recentlyHit;
    const dCritPreJumpSpace = Boolean(
      this.doubleCritReady &&
      ctx.botOnGround &&
      !ctx.targetRetreating &&
      !ctx.targetFacingAway &&
      !ctx.targetEatingOrUsing &&
      !ctx.targetNotMoving &&
      ctx.cooldownProgress < Math.min(0.28, optimalCritJumpProgress) &&
      reachDist < 1.78
    );
    const dCritPreJumpHoldFwd = Boolean(
      this.doubleCritReady &&
      ctx.botOnGround &&
      !ctx.targetRetreating &&
      !ctx.targetFacingAway &&
      !ctx.targetEatingOrUsing &&
      !ctx.targetNotMoving &&
      ctx.cooldownProgress < optimalCritJumpProgress &&
      reachDist >= 1.78 &&
      reachDist <= 2.48
    );
    const goldenRuleBackStep = Boolean(
      ctx.goldenRuleHoldSprintHit &&
      ctx.botOnGround &&
      !ctx.targetOnGround &&
      reachDist < 2.75
    );
    const goldenRulePauseFwd = Boolean(
      ctx.goldenRuleHoldSprintHit &&
      ctx.botOnGround &&
      !ctx.targetOnGround &&
      !goldenRuleBackStep &&
      reachDist < 2.98
    );

    const preHitStepBack =
      (!canJumpCritNow || dCritPreJumpSpace) &&
      !ctx.deflectArmed &&
      !inSTap &&
      !inWTap &&
      !inSprintReset &&
      !readyForSprintStrike &&
      !ctx.inJumpResetArc &&
      ctx.botOnGround &&
      !ctx.targetRetreating &&
      !ctx.targetFacingAway &&
      !ctx.targetActivelyRunning &&
      !ctx.targetEatingOrUsing &&
      !ctx.targetNotMoving &&
      (dCritPreJumpSpace ||
        goldenRuleBackStep ||
        (midComboNow
          ? ((ctx.cooldownProgress < 0.60 && reachDist < 1.75) || (ctx.cooldownProgress < 0.54 && reachDist < 2.02))
          : ((ctx.cooldownProgress < 0.60 && reachDist < 1.70) ||
            (ctx.cooldownProgress < 0.54 && reachDist < 2.02))));

    // Section 2.1 #4: NEVER use "Movement Stop" (forward=false) inside the >= 1.95m combo pocket; rebuild 5.6 m/s sprint!
    const preHitPauseForward =
      (!canJumpCritNow || dCritPreJumpHoldFwd) &&
      !ctx.deflectArmed &&
      !inSTap &&
      !inWTap &&
      !inSprintReset &&
      !preHitStepBack &&
      !readyForSprintStrike &&
      !ctx.inJumpResetArc &&
      ctx.botOnGround &&
      !ctx.targetRetreating &&
      !ctx.targetFacingAway &&
      !ctx.targetActivelyRunning &&
      !ctx.targetEatingOrUsing &&
      !ctx.targetNotMoving &&
      (dCritPreJumpHoldFwd ||
        goldenRulePauseFwd ||
        (midComboNow
          ? (ctx.cooldownProgress < 0.54 && reachDist < 1.95)
          : (ctx.cooldownProgress < 0.54 && reachDist < 1.95 && !ctx.useStrafe)));

    // Carve out of chest-clipping range (< 1.80) in air or off-cooldown so we never land inside 0.49 reach!
    // NEVER hold S during an active Jump Reset arc OR at >= 62% cooldown (must leave >= 3 ticks for W+Sprint before 84.6% hit!).
    const airSpacingStepBack =
      !ctx.botOnGround &&
      !ctx.inJumpResetArc &&
      !ctx.deflectArmed &&
      !ctx.useCritChase &&
      !ctx.useFallingSprintHit &&
      !ctx.targetRetreating &&
      !ctx.targetFacingAway &&
      ctx.cooldownProgress < 0.62 &&
      (reachDist < (ctx.targetEatingOrUsing || ctx.targetNotMoving ? 1.15 : 1.55) ||
        (!ctx.targetEatingOrUsing &&
          !ctx.targetNotMoving &&
          ctx.cooldownProgress < 0.60 &&
          (reachDist < 1.88 || (!wantsCritMode && reachDist < 2.28))));

    const wantsBackStep = Boolean(
      ctx.distance < STAP_TOO_FAR_DISTANCE &&
      !inTurnback &&
      (inSHoldDeflect || inSTap || inThreeBlockerStepBack || inWhiffBaitStep || inDelayedSprintBack || preHitStepBack || airSpacingStepBack)
    );
    const backWallBlocked = Boolean(wantsBackStep && obs && (obs.backProbe.wallBlocked || (obs.collidedH && !obs.backProbe.canStepJump)));
    const closePinReleaseForward = Boolean(
      obs?.avoidingWall &&
      reachDist <= 3.8 &&
      obs.frontProbe.centerBlocked &&
      obs.collidedH &&
      this.stalledTicks >= 2
    );

    const wantsObstacleStepJump = Boolean(
      !ctx.doingTask &&
      obs &&
      !wantsBackStep &&
      (ctx.botInWater ||
        (ctx.botOnGround &&
          ((obs.frontProbe.canStepJump && !obs.frontProbe.wallBlocked) ||
            (obs.collidedH && !obs.frontProbe.wallBlocked && this.stalledTicks >= 1))))
    );

    let jumpingForHopOrVerticalDCrit = false;
    // Jump Control: Reactive Jump Reset, Safe Crit Spam / Uppercut / P-Crit, Falling Sprint Hit, Long Chase Lunge, or Obstacle Step-Up / Water Swim
    // Fix 10: Suppress neutral jump-crit attempts while collidedTicks >= 2
    if (this.jumpResetTicks > 0) {
      this.jumpResetTicks -= 1;
      this.bot.setControlState('jump', true);
    } else if (wantsObstacleStepJump) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (wantsBackStep && obs?.backProbe?.canStepJump && !obs.backProbe.wallBlocked && ctx.botOnGround) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (this.doubleJumpAt > 0 && ctx.now >= this.doubleJumpAt && ctx.now < this.doubleJumpAt + 120 && ctx.botOnGround && this.collidedTicks < 2) {
      this.doubleJumpAt = 0;
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.useFlyoutLungeUppercut &&
      ctx.botOnGround &&
      (readyForOptimalLunge || reachDist <= 2.95) &&
      ctx.cooldownProgress >= Math.min(0.28, optimalCritJumpProgress) &&
      reachDist <= 4.30
    ) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.useCritChase &&
      ctx.botOnGround &&
      ctx.cooldownProgress >= Math.min(0.28, optimalCritJumpProgress) &&
      reachDist <= 4.10
    ) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.useAgroCritSpam &&
      ctx.botOnGround &&
      ctx.cooldownProgress >= optimalCritJumpProgress &&
      (ctx.cooldownProgress < 0.88 ||
        ctx.targetEatingOrUsing ||
        ctx.targetNotMoving ||
        ctx.targetInCobweb ||
        ctx.targetFacingAway ||
        ctx.targetActivelyRunning ||
        ctx.enemyOnCooldown ||
        !ctx.targetAimingAtMe ||
        reachDist > 2.65) &&
      reachDist <= (ctx.targetApproaching || ctx.targetEatingOrUsing || ctx.targetNotMoving || ctx.targetInCobweb || ctx.targetFacingAway || ctx.useCritChase ? 3.35 : 2.98) &&
      (reachDist >= 1.65 || ctx.targetEatingOrUsing || ctx.targetNotMoving || ctx.targetInCobweb || ctx.targetFacingAway || ctx.targetActivelyRunning)
    ) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
      if (this.doubleCritReady && !ctx.useDCritBackStab && !ctx.targetRetreating && !ctx.targetFacingAway && reachDist <= 2.18) {
        jumpingForHopOrVerticalDCrit = true;
      }
    } else if (
      ctx.useUppercut &&
      ctx.botOnGround &&
      ctx.targetRising &&
      reachDist <= 2.95 &&
      ctx.cooldownProgress >= Math.max(0.32, optimalCritJumpProgress)
    ) {
      this.bot.setControlState('jump', true);
    } else if (
      ctx.usePCrit &&
      ctx.botOnGround &&
      reachDist <= 2.90 &&
      ctx.cooldownProgress >= Math.max(0.32, optimalCritJumpProgress)
    ) {
      this.bot.setControlState('jump', true);
    } else if (
      canJumpCritNow &&
      ctx.botOnGround &&
      (ctx.cooldownProgress >= optimalCritJumpProgress || (this.doubleCritReady && ctx.cooldownProgress >= Math.max(0.24, optimalCritJumpProgress - 0.06))) &&
      reachDist <= ((ctx.useLungeDCrit && reachDist >= 3.55 && readyForOptimalLunge)
        ? 4.25
        : (ctx.useLungeDCrit && (ctx.targetApproaching || ctx.targetFacingAway || ctx.targetEatingOrUsing || ctx.targetNotMoving) ? 3.25 : 2.98))
    ) {
      if (ctx.useHopCrit && !this.hopWaitingJump && reachDist > 2.35) {
        this.hopWaitingJump = true;
        this.hopPhaseUntil = ctx.now + 55;
        this.hopMomentumUntil = ctx.now + 700;
        this.bot.setControlState('jump', false);
      } else {
        // ASSERT_HOP_PREP & Section 3.3 Double Crit straight-up jump (avoid jumping forward into chest range!)
        if (this.hopWaitingJump || (this.doubleCritReady && !ctx.useDCritBackStab && !ctx.targetRetreating && !ctx.targetFacingAway && reachDist <= 2.18)) {
          jumpingForHopOrVerticalDCrit = true;
        }
        this.hopWaitingJump = false;
        this.bot.setControlState('jump', true);
      }
    } else if (
      ctx.useFallingSprintHit &&
      ctx.botOnGround &&
      ctx.targetAirborne &&
      reachDist <= 3.15 &&
      ctx.cooldownProgress >= 0.45
    ) {
      this.bot.setControlState('jump', true);
    } else if (
      (ctx.useLunge || ctx.useDoubleJump) &&
      ctx.botOnGround &&
      readyForOptimalLunge &&
      ctx.distance > 4.60 &&
      !ctx.doingTask
    ) {
      this.bot.setControlState('jump', true);
    } else {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', false);
    }

    const critOutPointBlankHold = Boolean(
      (ctx.targetEatingOrUsing || ctx.targetNotMoving) &&
      reachDist < 1.32 &&
      !ctx.targetRetreating &&
      !ctx.targetFacingAway
    );

    if (ctx.distance >= STAP_TOO_FAR_DISTANCE) {
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.sHoldDeflectUntil = 0;
      this.threeBlockerUntil = 0;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', !closePinReleaseForward);
      this.setSprintState(!ctx.doingTask && !closePinReleaseForward);
      if (!ctx.doingTask && !closePinReleaseForward) this.movementSetSprintThisTick = true;
    } else if (inTurnback) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask);
      if (!ctx.doingTask) this.movementSetSprintThisTick = true;
    } else if (wantsBackStep) {
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', !backWallBlocked);
    } else if (inHopPause || jumpingForHopOrVerticalDCrit || critOutPointBlankHold) {
      // ASSERT_HOP_PREP / Straight-up Double Crit / Point-blank stationary crit-out: release W & Sprint!
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
    } else if (inThreeBlocker || inWTap || inDelayedSprintPause || preHitPauseForward) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
    } else if (inSprintReset) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(false);
    } else if (closePinReleaseForward) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
    } else {
      // Straight-line W + Sprint (or W + Strafe off-cooldown without killing momentum at 0.56+)
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      const enableSpr = !ctx.doingTask && !dropSprintForCrit;
      this.setSprintState(enableSpr);
      if (enableSpr) this.movementSetSprintThisTick = true;
    }

    const obstacleStrafeSide = obs?.avoidingWall
      ? obs.avoidSide
      : backWallBlocked
        ? (obs?.avoidSide || this.obstacleAvoidSide)
        : obs?.shoulderSide || null;

    if (obstacleStrafeSide) {
      this.strafeDirection = obstacleStrafeSide;
      this.bot.setControlState('left', obstacleStrafeSide === 'left');
      this.bot.setControlState('right', obstacleStrafeSide === 'right');
    } else {
      const strafeCutoff = (ctx.heldCategory === 'sword' && ctx.useFastAdvantageHit) ? 0.60 : 0.68;
      const allowAirCritStrafe = Boolean(
        !ctx.botOnGround &&
        this.collidedTicks < 2 &&
        (ctx.useStrafeDCrit || ctx.useStrafeFlyoutCrit) &&
        !ctx.inJumpResetArc &&
        !ctx.deflectArmed &&
        reachDist <= 3.15
      );
      const crowdEscapeStrafe = Boolean(
        ctx.crowd?.isOutnumbered &&
        (ctx.crowd.isSurrounded || ctx.crowd.closeAttackerCount >= 2) &&
        ctx.cooldownProgress < strafeCutoff &&
        ctx.crowd.escapeVector
      );
      const suppressStrafeForMomentum =
        !crowdEscapeStrafe &&
        !allowAirCritStrafe &&
        (ctx.useThreeBlocker ||
          inThreeBlocker ||
          ctx.useLunge ||
          ctx.useDoubleJump ||
          ctx.useCritChase ||
          ctx.inJumpResetArc ||
          ctx.deflectArmed ||
          this.collidedTicks >= 2 ||
          ctx.cooldownProgress >= strafeCutoff ||
          reachDist > 3.30);

      if (!suppressStrafeForMomentum && (ctx.useStrafe || allowAirCritStrafe || crowdEscapeStrafe)) {
        this.updateStrafe(ctx);
      } else {
        this.clearStrafe();
      }
    }

    this.wasTryingMove = Boolean(
      this.bot.controlState?.forward ||
      this.bot.controlState?.back ||
      this.bot.controlState?.left ||
      this.bot.controlState?.right
    );

    // Keep straightLineStartedAt synchronized with post-movement controls
    const nowPureStraight = Boolean(
      this.isSprinting &&
      this.bot.controlState?.sprint &&
      this.bot.controlState?.forward &&
      !this.bot.controlState?.back &&
      !this.bot.controlState?.left &&
      !this.bot.controlState?.right
    );
    if (!nowPureStraight) {
      this.straightLineStartedAt = 0;
    } else if (!this.straightLineStartedAt) {
      this.straightLineStartedAt = Date.now();
    }
  }

  shouldCommitAirCrit(ctx, wantsTimedCrit) {
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    if (ctx.botOnGround || ctx.useFallingSprintHit || ctx.deflectArmed || reach > 3.65) {
      return false;
    }
    // Strict Rule: Running/turned targets, eating targets, and stationary targets MUST ALWAYS be critted out!
    if (
      ctx.targetActivelyRunning ||
      ctx.targetFacingAway ||
      ctx.targetEatingOrUsing ||
      ctx.targetNotMoving ||
      (ctx.healMetrics?.inGapPunish && ctx.healMetrics?.gapPunishNeedsCrits)
    ) {
      return true;
    }
    if (wantsTimedCrit) {
      if (
        ctx.botVelY > -0.02 &&
        ctx.cooldownProgress >= 0.85 &&
        !this.doubleCritReady &&
        ((reach >= 2.75 && ctx.targetRetreating) ||
          (ctx.enemyReadyToSwing && ctx.targetAimingAtMe && !ctx.targetEatingOrUsing && !ctx.targetNotMoving && !ctx.targetFacingAway && reach <= 2.95))
      ) {
        return false;
      }
      return true;
    }
    const safeCritOpening = Boolean(
      ctx.enemyOnCooldown ||
      !ctx.targetAimingAtMe ||
      this.consecutiveHitsLanded >= 1
    );
    if (!safeCritOpening) return false;
    if (ctx.inJumpResetArc) return true;
    if (this.isSprinting || this.bot.controlState?.sprint) {
      return Boolean(
        reach <= 2.45 &&
        !ctx.targetRetreating &&
        !ctx.targetActivelyRunning &&
        this.fallingTicks >= 2 &&
        ctx.botVelY <= -0.18 &&
        ctx.cooldownProgress >= 0.88
      );
    }
    if (reach > 2.65 || ctx.botVelY < -0.26) return false;
    return this.fallingTicks >= 2 && ctx.botVelY <= -0.14 && ctx.cooldownProgress >= 0.72;
  }

  shouldSwingNow(ctx) {
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    if (reach > MAX_ATTACK_REACH) return false;
    if (ctx.now < this.threeBlockerUntil && reach > MAX_ATTACK_REACH) return false;
    if (ctx.now < this.sHoldDeflectUntil && reach > 2.15) return false;

    // Instant shield disable via hotbar Axe quick-swap doesn't need full charge
    if (ctx.targetShielding && !ctx.shieldDisabled && this.hasTechnique('attributeSwap')) {
      const axeSlot = this.findAttributeSwapSlot(ctx);
      if (axeSlot !== -1) return true;
    }

    // Prusso Hit-Select: let airborne opponent swing/fall below us first before slamming falling 1.5x crit
    if (ctx.now < this.prussoHitSelectUntil && !ctx.recentlyHit && ctx.botVelY > -0.24) {
      return false;
    }

    const hurtClear = typeof ctx.hurtClear === 'boolean' ? ctx.hurtClear : this.getTargetHurtTimeRemaining() === 0;
    const chasingRunnerCritOnly = Boolean(ctx.targetActivelyRunning || ctx.targetFacingAway || ctx.useCritChase);
    const critOnlyPunish = Boolean(
      chasingRunnerCritOnly ||
      ctx.targetEatingOrUsing ||
      ctx.targetNotMoving ||
      (ctx.healMetrics?.inGapPunish && ctx.healMetrics?.gapPunishNeedsCrits)
    );
    const heldCategory = ctx.heldCategory || this.getWeaponStats(this.bot.heldItem?.name).category;
    const targetChargeRatio = typeof ctx.targetChargeRatio === 'number'
      ? ctx.targetChargeRatio
      : (ctx.useFastAdvantageHit ? SWORD_ADVANTAGE_THRESHOLD : 0.96);
    const targetChargeReady = (heldCategory === 'sword'
      ? this.isSwordTargetTimingReady(targetChargeRatio, ctx.now)
      : this.getCooldownProgress(ctx.now) >= Math.max(FAST_SPRINT_THRESHOLD, targetChargeRatio)) && hurtClear;

    if (ctx.swordState === 'SPACING_RESET') {
      return false;
    }
    if (ctx.swordState === 'FLYOUT_EXIT') {
      const flyoutCritReady = heldCategory === 'sword' && ctx.useFastAdvantageHit
        ? ctx.swordAdvantageReady
        : ctx.critCooldownReady;
      const allowFlyoutCrit = Boolean(
        (ctx.useFlyoutCrit || ctx.useStrafeFlyoutCrit) &&
        !ctx.botOnGround &&
        ctx.isFallingForCrit &&
        !this.isSprinting &&
        !this.bot.controlState?.sprint &&
        reach <= MAX_ATTACK_REACH &&
        hurtClear &&
        flyoutCritReady
      );
      // Section 3.2 "Hit Before Flyout": if grounded & cooldown ready inside 2.8m, hit to kill enemy's lunge momentum before flying out!
      const allowHitBeforeFlyout = Boolean(
        ctx.botOnGround &&
        reach <= 2.80 &&
        hurtClear &&
        (heldCategory === 'sword' ? ctx.swordAdvantageReady : ctx.fastSprintReady) &&
        this.isSprinting &&
        this.bot.controlState?.sprint
      );
      if (!allowFlyoutCrit && !allowHitBeforeFlyout) {
        return false;
      }
      return true;
    }

    const cdResetAt = Math.max(this.lastAttackAt, this.lastSwapResetAt) || ctx.now;
    const elapsedSinceReset = ctx.now - cdResetAt;

    // Delayed Sprint Hit: hold grounded sprint hit briefly (~85-105ms) to bait jump resets,
    // EXCEPT if the opponent ALREADY jumped (targetRising) -> strike immediately for Rising KB!
    if (
      ctx.delaySprintHit &&
      ctx.now < this.delayedSprintHitUntil &&
      elapsedSinceReset < 655 &&
      reach < 2.72 &&
      !ctx.targetRetreating &&
      !(!ctx.targetOnGround && ctx.targetRising)
    ) {
      if (ctx.cooldownProgress >= 0.80) {
        this.logDebugHold('delayed_sprint_hit', ctx);
      }
      return false;
    }

    // ZERO Weak Hits: Swords allow 84.6% (Tick 11 = 0.92 scale > 0.90F) floor; otherwise >= 0.91!
    const minAllowedReady = (heldCategory === 'sword' && (ctx.useFastAdvantageHit || targetChargeRatio <= 0.86))
      ? ctx.swordAdvantageReady
      : ctx.fastSprintReady;
    if (!minAllowedReady || !hurtClear) return false;

    // Golden Rule of Knockback: mid-combo, delay grounded sprint-hit up to ~165ms past ready (and <= 655ms total cooldown) if target is falling near ground!
    const goldenHoldElapsed = this.goldenRuleHoldStartedAt > 0 ? ctx.now - this.goldenRuleHoldStartedAt : 0;
    if (ctx.goldenRuleHoldSprintHit && ctx.botOnGround && !ctx.isFallingForCrit && goldenHoldElapsed < 165 && (reach > 2.95 || elapsedSinceReset < 655)) {
      this.logDebugHold('golden_rule_kb', ctx);
      return false;
    }

    // Tactical Fast Sprint Hit: steals trades, catches escapers, finishes low HP!
    // Never fire sprint hits against targets running away / turned away / eating / stationary (crit them out!)
    const allowTacticalFastSprint = Boolean(
      (!critOnlyPunish || (ctx.healMetrics?.gapPunishNeedsSprintHit && !ctx.targetEatingOrUsing && !ctx.targetNotMoving)) &&
      reach <= MAX_ATTACK_REACH &&
      (ctx.botOnGround || ctx.useFallingSprintHit) &&
      (ctx.healMetrics?.wantPostEatFastAttack ||
        ctx.useFastSprintInterrupt ||
        ctx.allowEarlyEscaperPickHit ||
        ctx.useFallingSprintHit ||
        (!ctx.delayComboHit && (ctx.usePickHit || ctx.useFollowupSweep || ctx.useSidesweep || ctx.useBacksweep)))
    );
    if (allowTacticalFastSprint) {
      if (ctx.allowEarlyEscaperPickHit) this.lastPickHitAt = ctx.now;
      return true;
    }

    const wantsTimedCrit =
      critOnlyPunish ||
      (!ctx.useFallingSprintHit &&
        !ctx.stayGroundedForTrade &&
        (ctx.useAgroCritSpam ||
          ctx.mode === 'crit' ||
          ctx.mode === 'doubleCrit' ||
          ctx.useLungeDCrit ||
          ctx.useFlyoutCrit ||
          ctx.useStrafeFlyoutCrit ||
          ctx.useFlyoutLungeUppercut ||
          ctx.useHopCrit ||
          ctx.usePCrit ||
          ctx.useUppercut));

    const commitAirCrit = this.shouldCommitAirCrit(ctx, wantsTimedCrit);

    // Wait for Tick 8 falling crit threshold whenever committing to a Crit (timed OR opportunistic free-fall crit)
    let usedGroundedFallback = false;
    if (commitAirCrit || (wantsTimedCrit && ctx.botOnGround)) {
      if (!ctx.botOnGround && !ctx.isFallingForCrit) {
        this.logDebugHold('wait_tick8_crit_fall', ctx);
        return false;
      }
      if (ctx.botOnGround) {
        const allowGroundedFallback =
          (!critOnlyPunish || ctx.botInCobweb || ctx.botInWater) &&
          !this.bot.controlState?.jump &&
          (reach < 1.85 || ctx.critSuppressed || ctx.cooldownProgress >= 0.82) &&
          (ctx.cooldownReady || minAllowedReady);
        if (!allowGroundedFallback) {
          return false;
        }
        usedGroundedFallback = true;
      }
      if (!usedGroundedFallback) {
        if (ctx.inJumpResetArc && ctx.isFallingForCrit) {
          return heldCategory === 'sword' ? ctx.swordAdvantageReady : ctx.critCooldownReady;
        }
        return targetChargeReady;
      }
      return minAllowedReady;
    }

    // Never allow sprint hits when opponent is running/eating/not-moving
    if (critOnlyPunish) return false;

    // Immediate knockback-tick Deflection: 84.6% Sword (or >= 0.91 non-sword) Sprint Hit!
    const allowAirDeflect = Boolean(
      ctx.deflectArmed &&
      !ctx.isFallingForCrit &&
      minAllowedReady &&
      reach <= MAX_ATTACK_REACH
    );
    if (allowAirDeflect) {
      return true;
    }

    // Air Sprint Counter-Hit when rising or when trading air-to-air without committing to a falling crit
    if (!ctx.botOnGround && !ctx.useFallingSprintHit) {
      if (minAllowedReady && reach <= MAX_ATTACK_REACH) {
        return true;
      }
      return false;
    }

    if (!targetChargeReady) return false;

    if (ctx.allowHitSelect && ctx.now < this.hitSelectUntil) return false;

    return true;
  }

  async tryAttack(ctx) {
    if (!this.inCombat || this.isAttacking || this.isBreakingShield || ctx.isBusy || ctx.healMetrics?.blocksCombatAttack) return;
    if (!ctx.targetEntity || !ctx.botPos) return;
    if (!this.shouldSwingNow(ctx)) return;

    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;

    // Fix 5: Zero-Whiff Hitbox Alignment Guard — never freeze at point-blank (< 0.85 / overlap < 1.15)
    if (this.humanAim.enabled && this.aimInitialized && reach >= 0.85) {
      if (!(reach < 1.15 && this.aimErrorYaw < 1.25)) {
        const hitboxHalfAngle = Math.atan2(reach < 1.45 ? 0.50 : 0.45, Math.max(0.25, reach));
        const hitboxCone = Math.max(reach < 1.45 ? 0.55 : 0.34, hitboxHalfAngle + (reach < 1.6 ? 0.24 : 0.18));
        const maxPitchErr = reach < 1.35 ? 0.95 : 0.56;
        if (this.aimErrorYaw > hitboxCone + 0.14 || this.aimErrorPitch > maxPitchErr) {
          this.logDebugHold('aim_aligning', ctx);
          return;
        }
      }
    }

    const isShieldDisableSwap =
      ctx.targetShielding && !ctx.shieldDisabled && this.hasTechnique('attributeSwap') && this.findAttributeSwapSlot(ctx) !== -1;

    // Fix 11: Unarmed-Swing Fallback — never punch barehanded if a weapon is in inventory!
    if (!isShieldDisableSwap && this.getWeaponStats(this.bot.heldItem?.name).category === 'unarmed') {
      const hasWeapon = Boolean(
        ctx.kit?.hasSword ||
        ctx.kit?.hasAxe ||
        this.bot.utils?.getBestWeapon?.(true)
      );
      if (hasWeapon) {
        const swappedNow = this.equipWeaponImmediate(true);
        if (!swappedNow) {
          await this.bot.utils?.equipWeapon?.(true);
        }
        this.lastSwapResetAt = Date.now();
        this.lastCooldownResetTick = this.tickCount;
        return;
      }
    }

    const wantsTimedCrit =
      !ctx.useFallingSprintHit &&
      !ctx.stayGroundedForTrade &&
      (ctx.useAgroCritSpam ||
        ctx.mode === 'crit' ||
        ctx.mode === 'doubleCrit' ||
        ctx.useLungeDCrit ||
        ctx.useFlyoutCrit ||
        ctx.useStrafeFlyoutCrit ||
        ctx.useFlyoutLungeUppercut ||
        ctx.useHopCrit ||
        ctx.usePCrit ||
        ctx.useUppercut);

    const commitAirCrit = this.shouldCommitAirCrit(ctx, wantsTimedCrit);
    const isCritStrike = !ctx.useFallingSprintHit && !ctx.deflectArmed && !ctx.botOnGround && ctx.isFallingForCrit && (commitAirCrit || !this.isSprinting);

    // Strict Invariant 1 (Critical Hit): Sprint MUST be inactive for >= 1 tick (or >= 35ms) and fallingTicks >= 3 so server registers 1.5x crit!
    if (isCritStrike) {
      if (
        this.isSprinting ||
        this.bot.controlState?.sprint ||
        (this.tickCount <= this.sprintStoppedTick && ctx.now - this.sprintStoppedAt < 35)
      ) {
        this.setSprintState(false);
        this.logDebugHold('crit_sprint_stop_guard', ctx);
        return;
      }
    } else if (!isShieldDisableSwap) {
      // Strict Invariant 2 (Sprint Hit): Every non-crit attack MUST have forward + sprint active >= 1 tick (or >= 35ms)!
      const allowAirSprintCounter = ctx.deflectArmed || !commitAirCrit;
      if (!ctx.botOnGround && !ctx.useFallingSprintHit && !allowAirSprintCounter) {
        return;
      }
      // Fix 2: Do not stall if updateMovement() already set sprint on this tick (SpectraPhysics flushes sprint before attack)
      if (
        !this.isSprinting ||
        !this.bot.controlState?.sprint ||
        !this.bot.controlState?.forward ||
        this.bot.controlState?.back ||
        (!this.movementSetSprintThisTick && this.tickCount <= this.sprintStartedTick && ctx.now - this.sprintStartedAt < 35)
      ) {
        this.bot.setControlState('back', false);
        this.bot.setControlState('forward', true);
        this.setSprintState(true);
        this.logDebugHold('sprint_start_guard', ctx);
        return;
      }
    }

    this.isAttacking = true;
    const originalQuickBarSlot = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : -1;
    let swappedSlot = -1;
    let didShieldBreakSwap = false;

    try {
      const isUsingNow = Boolean(
        this.bot.utils?.isUsingItem?.() ||
        this.bot.spectra?.state?.using ||
        this.bot.usingHeldItem ||
        this.bot.isUsingHeldItem
      );
      if (
        this.hasTechnique('offhandShield') &&
        isUsingNow &&
        (ctx.hasOffHandShield || this.bot.heldItem?.name === 'shield')
      ) {
        this.bot.deactivateItem();
      }

      if (isCritStrike) {
        this.setSprintState(false);
      } else if (!isShieldDisableSwap) {
        this.bot.setControlState('back', false);
        this.bot.setControlState('forward', true);
        this.setSprintState(true);
      }

      // Same-tick quick-swap ONLY for instant shield breaking with a hotbar Axe.
      // SpectraPhysics defers setQuickBarSlot packet flush until next clientTick,
      // so queue pendingSlotRestore for the NEXT tick instead of restoring synchronously!
      if (this.hasTechnique('attributeSwap')) {
        swappedSlot = this.findAttributeSwapSlot(ctx);
        if (swappedSlot !== -1 && originalQuickBarSlot !== -1) {
          didShieldBreakSwap = true;
          this.bot.setQuickBarSlot(swappedSlot);
          this.pendingSlotRestore = originalQuickBarSlot;
        } else {
          swappedSlot = -1;
        }
      }

      const rawCdPct = Math.round((this.getElapsedSinceCooldownReset(Date.now()) / this.getHeldWeaponCooldown()) * 100);
      const rawTicks = this.getTicksSinceCooldownReset();
      const wasGoldenDelayed = this.goldenRuleHoldStartedAt > 0;
      this.lastAttackAt = Date.now();
      this.lastCooldownResetTick = this.tickCount;
      this.goldenRuleHoldStartedAt = 0;
      const wasCritHit = isCritStrike;
      this.deflectArmedUntil = 0;
      this.pendingSwing = {
        at: this.lastAttackAt,
        wasCrit: wasCritHit,
        tag: ctx.actionTag,
      };

      let attackRes;
      try {
        attackRes = this.bot.attack(ctx.targetEntity);
      } catch (attackErr) {
        if (swappedSlot !== -1 && originalQuickBarSlot !== -1) {
          this.bot.setQuickBarSlot(originalQuickBarSlot);
          this.pendingSlotRestore = -1;
          swappedSlot = -1;
        }
        throw attackErr;
      }
      if (attackRes && typeof attackRes.then === 'function') {
        await attackRes;
      }

      if (didShieldBreakSwap) {
        this.ai.markTargetShieldDisabled(5000);
        this.lastSwapResetAt = Date.now();
        this.lastCooldownResetTick = this.tickCount;
        this.consecutiveHitsTaken = 0;
        this.debugLog(
          'HIT',
          `SHIELD BREAK | state=${ctx.swordState} tag=${ctx.actionTag} dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)})`
        );
      } else {
        this.landedSwings += 1;
        this.lastHitLandedOnTarget = Date.now();
        this.consecutiveHitsLanded += 1;
        this.consecutiveHitsTaken = 0;
        if (this.consecutiveHitsLanded >= 2) {
          this.comboReboundUntil = 0;
          this.hitOutOfRangeAt = 0;
        }
        this.comboStreak += 1;
        this.recentTradeBalance = Math.min(5, this.recentTradeBalance + 1);
        this.pCritAvailable = false;
        this.reverseDeflectWindow = false;
        this.prussoHitSelectUntil = 0;
        this.sHoldDeflectUntil = 0;
        this.turnbackUntil = 0;
        this.offBeatCritUntil = 0;
        this.risingKBHoldUntil = 0;
        this.ai.recordTradeOutcome(true, ctx.actionTag, wasCritHit, {
          botWasAirborne: !ctx.botOnGround,
          enemyWasAirborne: ctx.targetAirborne,
        });
        this.healing?.recordBotCombatHit?.(wasCritHit);

        if (wasCritHit) {
          this.critsSinceSprintHit += 1;
          this.dCritChainCount += 1;
          this.sprintHitsSinceCrit = 0;
          this.lastCritAt = this.lastHitLandedOnTarget;
          if (ctx.inJumpResetArc || ctx.swordState === 'TRADE_EXCHANGE') {
            this.tradeCritsLanded += 1;
          }
          if (ctx.swordState === 'FLYOUT_EXIT' || ctx.useFlyoutCrit || ctx.useStrafeFlyoutCrit) {
            this.ai.lastFlyoutHadCrit = true;
            this.ai.lastFlyoutEndedAt = Date.now();
            if (!ctx.targetLowHp && !ctx.targetRetreating && !ctx.backWallBlocked && reach <= 3.05) {
              // Keep flying out briefly after landing the crit so we finish escaping the opponent's reach!
              this.ai.flyoutUntil = Math.min(this.ai.flyoutStartedAt + 520, Date.now() + 185);
            } else {
              this.ai.flyoutUntil = 0;
            }
          }
          if (ctx.useFlyoutLungeUppercut) {
            this.ai.quickComboUntil = Date.now() + 1450;
            this.ai.quickComboStartHits = this.consecutiveHitsLanded;
            this.ai.lastFlyoutEndedAt = 0;
          }
        } else {
          this.justLandedOpenerCritAt = 0;
          this.sprintHitsSinceCrit += 1;
          this.critsSinceSprintHit = 0;
          this.dCritChainCount = 0;
        }

        const isAdv846 = ctx.heldCategory === 'sword' && rawCdPct < 92;
        const isDelayedCombo = !isAdv846 && (ctx.delayComboHit || ctx.delaySprintHit || wasGoldenDelayed);
        const hitLabel = wasCritHit
          ? (ctx.useStrafeFlyoutCrit || ctx.swordState === 'FLYOUT_EXIT'
              ? 'STRAFE FLYOUT CRIT x1.5'
              : ctx.useFlyoutLungeUppercut
                ? 'LUNGE UPPERCUT CRIT x1.5'
                : ctx.useStrafeDCrit
                  ? 'STRAFE DCRIT x1.5'
                  : (isAdv846 ? 'ADV84.6 CRIT x1.5' : (ctx.inJumpResetArc ? 'PUNISH CRIT x1.5' : 'CRIT x1.5')))
          : ctx.inQuickCombo || ctx.actionTag === 'quick_combo'
            ? 'QUICK COMBO HIT'
            : isAdv846
              ? 'ADV84.6 SPRINT HIT'
              : isDelayedCombo
                ? 'DELAYED COMBO HIT'
                : (ctx.useFastSprintInterrupt || ctx.usePickHit || ctx.allowEarlyEscaperPickHit ? 'FAST SPRINT HIT' : 'SPRINT HIT');
        const hpStr = typeof ctx.effectiveTargetHp === 'number' ? ctx.effectiveTargetHp.toFixed(1) : '?';
        this.debugLog(
          'HIT',
          `${hitLabel} | state=${ctx.swordState} tag=${ctx.actionTag} dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) cd=${rawCdPct}%(${Number.isFinite(rawTicks) ? rawTicks : '?'}t) sprMs=${ctx.sprintRampMs} fall=${ctx.fallDistanceEst.toFixed(2)} streak=${this.consecutiveHitsLanded} tc=${this.tradeCritsLanded} adapt=${ctx.adaptedCounter} tgtHp=${hpStr}`
        );

        if (this.bot.targetSystem) {
          this.bot.targetSystem.recordHitDealt(this.targetUsername, wasCritHit ? 9 : 6);
        }

        if (
          wasCritHit &&
          this.hasTechnique('doubleCrit') &&
          !ctx.critSuppressed &&
          (ctx.useAgroCritSpam || ctx.targetFacingAway || ctx.targetActivelyRunning || this.dCritChainCount < (ctx.desiredCritChain || 5))
        ) {
          this.justLandedOpenerCritAt = 0;
          this.doubleCritReady = true;
          this.doubleCritUntil = Date.now() + 950;
        } else {
          this.justLandedOpenerCritAt = 0;
          this.doubleCritReady = false;
        }

        if (!wasCritHit && ctx.targetAimingAtMe && ctx.enemyOnCooldown) {
          this.ai.deflectSuccesses += 1;
        }

        if (ctx.botOnGround && ctx.swordState !== 'FLYOUT_EXIT') {
          this.schedulePostHitTap(ctx);
        } else if (ctx.swordState === 'FLYOUT_EXIT' && !wasCritHit) {
          this.ai.flyoutUntil = Math.max(this.ai.flyoutUntil || 0, Date.now() + 240);
          this.bot.setControlState('forward', false);
          this.setSprintState(false);
          this.bot.setControlState('back', !ctx.backWallBlocked);
        } else if (
          wasCritHit &&
          (ctx.swordState === 'FLYOUT_EXIT' ||
            ctx.useFlyoutCrit ||
            ctx.useStrafeFlyoutCrit ||
            (!(ctx.targetEatingOrUsing || ctx.targetNotMoving) &&
              ((reach < 1.55 && !ctx.targetFacingAway && !ctx.targetActivelyRunning) ||
                (reach < 2.15 && !ctx.targetFacingAway && !ctx.targetRetreating && ctx.targetAimingAtMe))) ||
            ((ctx.targetEatingOrUsing || ctx.targetNotMoving) && reach < 1.20))
        ) {
          this.postCritBackUntil = Date.now() + (ctx.swordState === 'FLYOUT_EXIT' ? 120 : 105);
        }
      }
    } catch (err) {
      console.error(`[${this.bot.username}] Attack error:`, err?.message || err);
    } finally {
      if (!didShieldBreakSwap && swappedSlot !== -1 && originalQuickBarSlot !== -1) {
        this.bot.setQuickBarSlot(originalQuickBarSlot);
      }
      this.isAttacking = false;
    }
  }

  async checkAndBreakShield(ctx) {
    if (this.isBreakingShield || !this.inCombat) return;
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    if (ctx.isBusy || !ctx.targetEntity || reach > 3.15) return;
    const isUsingNow = Boolean(
      this.bot.utils?.isUsingItem?.() ||
      this.bot.spectra?.state?.using ||
      this.bot.usingHeldItem ||
      this.bot.isUsingHeldItem
    );
    if (!ctx.targetShielding || this.targetShieldTicks < 2 || ctx.shieldDisabled || isUsingNow) return;

    // If an axe is already in the hotbar, attributeSwap breaks the shield same-tick in tryAttack!
    if (this.hasTechnique('attributeSwap') && this.findAttributeSwapSlot(ctx) !== -1) {
      return;
    }

    const axe =
      this.bot.utils?.getBestAxe?.() ||
      this.bot.inventory.items().find((item) => item.name.includes('axe') && !item.name.includes('pickaxe'));
    if (!axe) return;

    this.isBreakingShield = true;
    try {
      await this.bot.equip(axe, 'hand');
      this.lastSwapResetAt = Date.now();
      this.lastCooldownResetTick = this.tickCount;
      if (this.inCombat && this.target && this.bot.entity.position.distanceTo(this.target.position) <= 3.3) {
        await this.bot.lookAt(this.target.position.offset(0, 1.35, 0), true);
        await this.bot.waitForTicks(2);
        this.bot.attack(this.target);
        this.lastAttackAt = Date.now();
        this.lastCooldownResetTick = this.tickCount;
        this.ai.markTargetShieldDisabled(5000);
      }

      if (!this.bot.isEating) {
        await this.bot.waitForTicks(1);
        await this.bot.utils?.equipWeapon(true);
        this.lastSwapResetAt = Date.now();
        this.lastCooldownResetTick = this.tickCount;
      }
    } catch (err) {
      console.error(`[${this.bot.username}] Shield break error:`, err?.message || err);
    } finally {
      this.isBreakingShield = false;
    }
  }

  tick() {
    this.tickCount += 1;

    // Restore hotbar slot 1 tick after an attributeSwap shield-break so SpectraPhysics flushes both packets cleanly
    if (this.pendingSlotRestore >= 0) {
      try {
        this.bot.setQuickBarSlot(this.pendingSlotRestore);
        this.lastSwapResetAt = Date.now();
        this.lastCooldownResetTick = this.tickCount;
      } catch (_) {}
      this.pendingSlotRestore = -1;
    }

    if (!this.inCombat && !this.following) return;

    const ctx = this.getGamesense();
    const healMetrics = this.healing ? this.healing.evaluateAndAct(ctx) : null;
    if (healMetrics) {
      ctx.healMetrics = healMetrics;
      if (this.healing?.phase === 'EATING_GAP') {
        ctx.isEating = true;
      }
      if (healMetrics.blocksCombatAttack) {
        ctx.isBusy = true;
      }
    }

    this.ai.manageKitAndSurvival(ctx);
    this.checkAndBreakShield(ctx);

    for (const [name, handler] of this.techniques.entries()) {
      if (!this.enabledTechniques.has(name)) continue;
      Promise.resolve(handler(ctx)).catch((err) => {
        console.error(`[${this.bot.username}] Technique "${name}" error:`, err?.message || err);
      });
    }

    this.updateObstacleState(ctx);
    this.updateAim(ctx);
    this.updateMovement(ctx);
    this.tryAttack(ctx);
    this.logDebugTick(ctx);
  }
}

function loadCombatPlugin(bot) {
  bot.combat = new Combat(bot);
}

module.exports = loadCombatPlugin;
module.exports.Combat = Combat;
module.exports.WEAPON_TABLE = WEAPON_TABLE;

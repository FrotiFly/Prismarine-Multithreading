const CombatAI = require('./CombatAI.js');
const { HealingEngine } = require('./HealingEngine.js');
const {
  advanceSprintResyncStage,
  isValidSwordCharge,
  canExecuteSwordAttack,
  shouldAllowCritJump,
  computeHumanAimParams,
  shouldJumpWhileEating,
  classifyHurtDeflectAction,
  isAxeItemName,
  computeEvasiveStrafeSide,
  computeHurtTimerRemaining,
  isWantsCritMode,
  shouldRecalculateTargetMotion,
  isLikelyPvpHitOnBot,
  isLikelyOurHitOnTarget,
} = require('./CombatInvariants.js');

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
    this.sprintResyncStage = 'ok';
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
    this.lastSwapResetAt = 0;
    this.lastCooldownResetTick = -100;
    this.lastHeldItemKey = '';
    this.offBeatCritUntil = 0;
    this.lastOffBeatCritAt = 0;
    this.risingKBHoldUntil = 0;
    this.lastRisingKBHoldAt = 0;
    this.lastDelayedSprintArmAt = 0;
    this.goldenRuleHoldStartedAt = 0;
    this.lastJumpResetAt = 0;
    this.lastJumpAt = 0;
    this.jumpResetActiveUntil = 0;
    this.groundedTicks = 0;
    this.hitOutOfRangeAt = 0;
    this.comboReboundUntil = 0;
    this.tradeCritsLanded = 0;
    this.lastPickHitAt = 0;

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
    this.lastSmoothAimAt = 0;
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
    if (this.ai?.switchTargetProfile) {
      this.ai.switchTargetProfile(this.targetUsername, { startNewRound: true });
    } else {
      this.ai.resetOpponentLog();
    }
  }

  startAttacking() {
    this.inCombat = true;
    this.following = true;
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
    this.pendingSwing = null;
    this.deflectArmedUntil = 0;
    this.sprintSweepsInRow = 0;
    this.lastConfirmedHitAt = 0;
    this.lastSwapResetAt = Date.now() - 1000;
    this.lastCooldownResetTick = this.tickCount - 20;
    this.sprintResyncStage = 'ok';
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
    this.healing?.reset?.();
  }

  stopTemporarily() {
    this.inCombat = false;
    this.isSprinting = false;
    this.bot.clearControlStates();
  }

  stop(preserveFfa = false) {
    this.ai?.saveActiveProfile?.(true);
    this.inCombat = false;
    this.following = false;
    this.mode = 'idle';
    this.targetUsername = '';
    this.target = null;
    this.bot.targetSystem?.clear(preserveFfa);
    if (this.bot.isUsingHeldItem || this.bot.utils?.isUsingItem?.()) {
      try {
        this.bot.deactivateItem?.();
      } catch (_) {}
    }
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
    this.sprintResyncStage = 'ok';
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
    this.lastJumpAt = 0;
    this.jumpResetActiveUntil = 0;
    this.groundedTicks = 0;
    this.hitOutOfRangeAt = 0;
    this.comboReboundUntil = 0;
    this.tradeCritsLanded = 0;
    this.lastPickHitAt = 0;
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
    this.prevCombatTargetUsername = '';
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
    const stats = this.getWeaponStats(this.bot.heldItem?.name);
    const heldCat = stats.category;
    const elapsedMs = this.getElapsedSinceCooldownReset(now);
    const ticksSinceReset = this.getTicksSinceCooldownReset();
    const spectraTicker = this.bot.spectra?.state?.attackTicker;
    return isValidSwordCharge({
      category: heldCat,
      elapsedMs,
      ticksSinceReset,
      attackTicker: spectraTicker,
      attackSpeed: stats.attackSpeed || 1.6,
      requireFullDamage: false,
      fallbackProgress: this.getCooldownProgress(now),
      delayThreshold: SWORD_COMBO_DELAY_THRESHOLD,
      fastThreshold: FAST_SPRINT_THRESHOLD,
    });
  }

  isServerSprintActive() {
    const sp = this.bot.spectra;
    if (sp?.player && sp?.state) {
      return Boolean(sp.player.sprinting && sp.state.wasSprinting && !this.bot.controlState?.sneak);
    }
    return Boolean(
      this.isSprinting &&
      this.bot.controlState?.sprint &&
      this.bot.controlState?.forward &&
      !this.bot.controlState?.back &&
      !this.bot.controlState?.sneak
    );
  }

  isServerSprintStopped() {
    const sp = this.bot.spectra;
    if (sp?.player && sp?.state) {
      return !sp.player.sprinting && !sp.state.wasSprinting;
    }
    return !this.isSprinting && !this.bot.controlState?.sprint;
  }

  syncSprintResync() {
    const sp = this.bot.spectra;
    if (!sp?.player || !sp?.state) {
      this.sprintResyncStage = 'ok';
      return;
    }
    this.sprintResyncStage = advanceSprintResyncStage(this.sprintResyncStage, {
      playerSprinting: Boolean(sp.player.sprinting),
      wasSprinting: Boolean(sp.state.wasSprinting),
    });
  }

  onForcedMove() {
    this.pendingSwing = null;
    const sp = this.bot.spectra;
    if (sp?.state?.wasSprinting || this.isSprinting) {
      this.sprintResyncStage = 'need_stop';
    }
  }

  /**
   * 96% (12/12.5 ticks = 600ms) Vanilla Sword Full-Damage Tick:
   * (12 + 0.5) / 12.5 = 1.00F -> 100.0% MAX damage in 600ms (2.50x/s crit DPS / 1.67x/s sprint DPS),
   * never wasting an extra 50ms waiting for Tick 13!
   */
  isSwordFullDamageTickReady(now = Date.now()) {
    const stats = this.getWeaponStats(this.bot.heldItem?.name);
    const heldCat = stats.category;
    const elapsedMs = this.getElapsedSinceCooldownReset(now);
    const ticksSinceReset = this.getTicksSinceCooldownReset();
    const spectraTicker = this.bot.spectra?.state?.attackTicker;
    return isValidSwordCharge({
      category: heldCat,
      elapsedMs,
      ticksSinceReset,
      attackTicker: spectraTicker,
      attackSpeed: stats.attackSpeed || 1.6,
      requireFullDamage: true,
      fallbackProgress: this.getCooldownProgress(now),
      delayThreshold: SWORD_COMBO_DELAY_THRESHOLD,
      fastThreshold: FAST_SPRINT_THRESHOLD,
    });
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
    if (!ctx.targetShielding || ctx.shieldDisabled) return -1;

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

  getBotPing() {
    return Math.max(this.bot.player?.ping || 0, this.bot.players?.[this.bot.username]?.ping || 0);
  }

  getTargetHurtTimeRemaining() {
    return computeHurtTimerRemaining({
      now: Date.now(),
      botPing: this.getBotPing(),
      lastConfirmedHitAt: this.lastConfirmedHitAt,
      lastHitLandedOnTarget: this.lastHitLandedOnTarget,
      pendingSwingAt: this.pendingSwing?.at || 0,
      hurtTimerMs: HURT_TIMER_MS,
      bufferMs: HURT_TIMER_BUFFER_MS,
    });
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
      const botHurtDist =
        this.target?.position && this.bot.entity?.position
          ? this.bot.entity.position.distanceTo(this.target.position)
          : Infinity;
      const lastEnemySwingAgoMs =
        this.ai?.lastTargetSwingAt > 0 ? Math.max(0, now - this.ai.lastTargetSwingAt) : Infinity;
      if (
        !isLikelyPvpHitOnBot({
          hasTarget: Boolean(this.target?.position),
          hurtDist: botHurtDist,
          lastEnemySwingAgoMs,
        })
      ) {
        return;
      }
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

      this.healing?.notifyBotHurt?.(now);
      const suppressKbCancel = Boolean(this.healing?.shouldSuppressJumpReset?.(now));
      if (suppressKbCancel) {
        this.jumpResetTicks = 0;
        this.jumpResetActiveUntil = 0;
        this.deflectArmedUntil = 0;
        if (this.healing?.kbBoostUntil > now) {
          this.sTapUntil = 0;
          this.wTapUntil = 0;
          this.sprintResetUntil = 0;
          this.sHoldDeflectUntil = 0;
          const escYaw = this.healing.lastEscapeYaw;
          const curYaw = this.aimInitialized
            ? this.aimYaw
            : (typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0);
          const alreadyAligned =
            typeof escYaw === 'number' &&
            Number.isFinite(escYaw) &&
            Math.abs(normalizeAngle(escYaw - curYaw)) <= 1.35;
          if (!alreadyAligned) {
            this.clearStrafe();
            this.bot.setControlState('sneak', false);
            this.bot.setControlState('forward', false);
            this.setSprintState(false);
            this.bot.setControlState('jump', false);
            this.bot.setControlState('back', true);
          }
        }
      }

      const preferImmediateDeflect = Boolean(
        this.hasTechnique('deflectStrafe') &&
        cooldownNow >= 0.80 &&
        hurtReach <= 3.00 &&
        (this.consecutiveHitsTaken === 1 || enemyAttackWasCrit || this.targetAirborneTicks > 0)
      );

      const canJumpReset =
        !suppressKbCancel &&
        !preferImmediateDeflect &&
        this.hasTechnique('jumpReset') &&
        now - this.lastJumpResetAt >= 360 &&
        hurtReach <= 3.60 &&
        this.consecutiveHitsTaken <= 5 &&
        justOnGround &&
        !inJumpResetArcNow &&
        !this.bot.isEating &&
        !this.bot.commonsense?.isDoingTask;

      const hurtDeflectAction = classifyHurtDeflectAction({
        cooldownProgress: cooldownNow,
        hurtReach,
        hasSTapDeflect: this.hasTechnique('sTapDeflect'),
        hasDeflectStrafe: this.hasTechnique('deflectStrafe'),
        justOnGround,
        suppressKbCancel,
        inJumpResetArc: inJumpResetArcNow,
      });

      if (canJumpReset) {
        // Immediate Reactive Jump Reset + forward sprint cancels horizontal KB & lets us counter-crit on Tick 8!
        const needSprintStopFirst = this.sprintResyncStage === 'need_stop';
        this.lastJumpResetAt = now;
        this.lastJumpAt = now;
        this.jumpResetActiveUntil = now + 640;
        this.jumpResetTicks = 1;
        this.sTapUntil = 0;
        this.wTapUntil = 0;
        this.sprintResetUntil = needSprintStopFirst ? now + 62 : 0;
        this.bot.setControlState('back', false);
        this.bot.setControlState('forward', true);
        this.setSprintState(!needSprintStopFirst);
        this.bot.setControlState('jump', true);
        if (this.hasTechnique('deflectStrafe') && cooldownNow >= 0.84 && hurtReach <= 3.05 && (hurtReach >= 2.50 || this.consecutiveHitsTaken >= 2)) {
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
        hurtDeflectAction !== 'none' &&
        !this.bot.isEating &&
        !this.bot.commonsense?.isDoingTask
      ) {
        const needSprintStopFirst = this.sprintResyncStage === 'need_stop';
        this.deflectArmedUntil = hurtDeflectAction === 'deflect_stun' ? now + 260 : 0;
        this.jumpResetTicks = 0;
        this.wTapUntil = 0;
        this.sprintResetUntil = needSprintStopFirst ? now + 62 : 0;
        if (hurtDeflectAction === 's_tap_deflect') {
          this.sTapUntil = now + 85;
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
          this.setSprintState(!needSprintStopFirst);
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
          if (reach <= 3.05 && (wasTrading || now - this.lastAttackAt > 220)) {
            this.hitSelectUntil = now + 95;
          }
        }
      }

      if (this.hasTechnique('crouchDodge') && (this.bot.health ?? 20) <= 6 && cooldownNow < 0.66) {
        this.crouchDodgeUntil = now + 50;
      }
      return;
    }

    if (this.target && entity.id === this.target.id) {
      const targetPing = this.bot.players[this.targetUsername]?.ping || 0;
      const botPing = this.getBotPing();
      const whiffTimeoutMs = Math.max(240, botPing + targetPing + 140);
      const targetDist =
        this.bot.entity?.position && this.target.position
          ? this.bot.entity.position.distanceTo(this.target.position)
          : Infinity;
      const ourHit = isLikelyOurHitOnTarget({
        hasPendingSwing: Boolean(this.pendingSwing),
        pendingSwingAgeMs: this.pendingSwing ? now - this.pendingSwing.at : Infinity,
        whiffTimeoutMs,
        lastAttackAgoMs: this.lastAttackAt > 0 ? now - this.lastAttackAt : Infinity,
        targetDist,
      });
      this.lastTargetHurtAt = now;
      if (!ourHit) {
        return;
      }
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

    if (this.targetUsername && this.prevCombatTargetUsername && this.targetUsername !== this.prevCombatTargetUsername) {
      this.consecutiveHitsLanded = 0;
      this.consecutiveHitsTaken = 0;
      this.comboStreak = 0;
      this.sprintHitsSinceCrit = 0;
      this.critsSinceSprintHit = 0;
      this.dCritChainCount = 0;
      this.doubleCritReady = false;
      this.doubleCritUntil = 0;
      this.lastHitLandedOnTarget = 0;
      this.lastTargetHurtAt = 0;
      this.lastConfirmedHitAt = 0;
      this.goldenRuleHoldStartedAt = 0;
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.threeBlockerUntil = 0;
      this.sHoldDeflectUntil = 0;
      this.lastJumpAt = 0;
      this.postCritBackUntil = 0;
      this.pendingSwing = null;
      if (this.ai) this.ai.quickComboUntil = 0;
    }
    if (
      this.targetUsername &&
      this.ai?.switchTargetProfile &&
      this.ai.normalizeProfileKey?.(this.ai.activeProfileUsername) !== this.ai.normalizeProfileKey?.(this.targetUsername)
    ) {
      this.ai.switchTargetProfile(this.targetUsername);
    }
    this.prevCombatTargetUsername = this.targetUsername || '';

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

    if (botOnGround) {
      this.groundedTicks += 1;
    } else {
      this.groundedTicks = 0;
    }

    if (botOnGround || botInWater || botVelY >= 0) {
      this.fallingTicks = 0;
      this.fallDistanceEst = 0;
    } else {
      this.fallingTicks += 1;
      this.fallDistanceEst += Math.abs(botVelY);
    }

    // Mineflayer emits physicsTick BEFORE updatePosition sends this tick's movement packet.
    // Requiring !botOnGround, velocity.y < -0.18, fallingTicks >= 3, and fallDistanceEst >= 0.30
    // guarantees Tick 8+ (-0.2277) so the server already has fallDistance >= 0.228 from Tick 6+7!
    const isFallingForCrit =
      !botOnGround &&
      !botInWater &&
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
      this.bot.utils?.isPotting
    );

    const targetHandFlags = Number(targetEntity?.metadata?.[8] ?? 0);
    const targetUsingHand = (targetHandFlags & 0x01) !== 0;
    const targetActiveOffhand = (targetHandFlags & 0x02) !== 0;
    const targetActiveItem = targetActiveOffhand
      ? targetEntity?.equipment?.[1]?.name
      : (targetEntity?.equipment?.[0]?.name || targetEntity?.heldItem?.name);
    const targetShielding = Boolean(targetUsingHand && targetActiveItem === 'shield');
    const targetUsingNonShield = Boolean(targetUsingHand && targetActiveItem !== 'shield');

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
    const botPingNow = this.getBotPing();
    const whiffTimeoutMs = Math.max(240, botPingNow + targetPing + 140);
    if (
      this.pendingSwing &&
      (this.bot.player || this.lastConfirmedHitAt > 0) &&
      now - this.pendingSwing.at > whiffTimeoutMs &&
      this.lastConfirmedHitAt < this.pendingSwing.at
    ) {
      const whiffWasCrit = this.pendingSwing.wasCrit;
      const whiffCountedTradeCrit = Boolean(this.pendingSwing.countedTradeCrit);
      const whiffCountedHealingHit = Boolean(this.pendingSwing.countedHealingHit);
      const whiffTargetHitAmount = this.pendingSwing.targetHitAmount || 0;
      this.missedSwings += 1;
      this.landedSwings = Math.max(0, this.landedSwings - 1);
      this.consecutiveHitsLanded = 0;
      this.comboStreak = 0;
      this.sprintSweepsInRow = 0;
      this.dCritChainCount = 0;
      this.critsSinceSprintHit = 0;
      this.doubleCritReady = false;
      this.doubleCritUntil = 0;
      if (whiffCountedTradeCrit) {
        this.tradeCritsLanded = Math.max(0, this.tradeCritsLanded - 1);
      }
      if (whiffCountedHealingHit) {
        this.healing?.rollbackBotCombatHit?.(whiffWasCrit, now);
      }
      if (whiffTargetHitAmount > 0 && this.bot.targetSystem?.rollbackHitDealt) {
        this.bot.targetSystem.rollbackHitDealt(this.targetUsername, whiffTargetHitAmount);
      }
      if (this.ai) {
        this.ai.targetEstimatedHp = clamp(this.ai.targetEstimatedHp + (whiffWasCrit ? 4.4 : 2.8), 0.5, 20);
        if (this.ai.recentDamageEvents?.length) this.ai.recentDamageEvents.pop();
      }
      this.pendingSwing = null;
      this.debugLog('EVENT', `WHIFF_DETECTED (no server hurt within ${whiffTimeoutMs}ms)`);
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
      botInCobweb: this.isEntityInCobweb(this.bot.entity),
      groundedTicks: this.groundedTicks,
      inJumpResetArc,
      deflectArmed,
      backWallBlocked: Boolean(this.lastObstacleState?.backProbe?.wallBlocked),
      sprintSweepsInRow: this.sprintSweepsInRow,
      hitOutOfRangeRebound,
      recentlyKnockedOut,
      tradeCritsLanded: this.tradeCritsLanded,
      enemyCooldownProgress,
      consecutiveHitsLanded: this.consecutiveHitsLanded,
      consecutiveHitsTaken: this.consecutiveHitsTaken,
      isFallingForCrit,
      fallingTicks: this.fallingTicks,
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
    if (
      now < this.threeBlockerUntil &&
      (inJumpResetArc ||
        tactics.swordState === 'FLYOUT_EXIT' ||
        tactics.opponentWhiffedRecently ||
        (tactics.enemyOnCooldown && cooldownProgress >= 0.68) ||
        cooldownProgress >= 0.72 ||
        (cooldownProgress >= 0.70 && !tactics.enemyReadyToSwing) ||
        reachDist < 2.66 ||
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
      cooldownProgress <= 0.88 &&
      now > this.delayedSprintHitUntil &&
      now - this.lastDelayedSprintArmAt > 500
    ) {
      const cdResetAt = Math.max(this.lastAttackAt, this.lastSwapResetAt) || now;
      const capAt = cdResetAt + this.getHeldWeaponCooldown() + 95;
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
   * Shared Humanoid Spring-Inertia Smooth Aim Step:
   * Reuses Combat's aimYaw/aimPitch/aimVelYaw/aimVelPitch & micro-sway so healing turns
   * (180° disengage/pot flicks, downward pitch, cobweb look, smooth return) never snap.
   */
  stepSmoothAim(targetYaw, targetPitch, opts = {}) {
    if (!this.bot.entity) {
      return { yawErr: 0, pitchErr: 0, aligned: true };
    }
    const {
      urgency = 'normal',
      maxPitch = 1.48,
      yawTol = 0.26,
      pitchTol = 0.22,
      swayScale = urgency === 'critical' ? 0.25 : (urgency === 'high' ? 0.45 : 0.75),
    } = opts;

    const curEntityYaw = typeof this.bot.entity.yaw === 'number' ? this.bot.entity.yaw : 0;
    const curEntityPitch = typeof this.bot.entity.pitch === 'number' ? this.bot.entity.pitch : 0;

    if (!this.aimInitialized) {
      this.aimYaw = curEntityYaw;
      this.aimPitch = curEntityPitch;
      this.aimVelYaw = 0;
      this.aimVelPitch = 0;
      this.aimInitialized = true;
    }

    this.aimNoisePhase += 0.23;
    const handSwayYaw =
      (Math.sin(this.aimNoisePhase * 0.79) * 0.016 + Math.cos(this.aimNoisePhase * 1.41) * 0.009) * swayScale;
    const handSwayPitch =
      (Math.cos(this.aimNoisePhase * 0.67) * 0.012 + Math.sin(this.aimNoisePhase * 1.23) * 0.007) * swayScale;

    const goalYaw = normalizeAngle(targetYaw + handSwayYaw);
    const goalPitch = clamp(targetPitch + handSwayPitch, -maxPitch, maxPitch);

    const errYaw = normalizeAngle(goalYaw - this.aimYaw);
    const errPitch = goalPitch - this.aimPitch;
    const absErr = Math.abs(errYaw);

    let stiffnessYaw = 0.50;
    let dampingYaw = 0.30;
    let maxStepYaw = 0.72;
    let stiffnessPitch = 0.48;
    let dampingPitch = 0.28;
    let maxStepPitch = 0.42;

    if (urgency === 'critical') {
      stiffnessYaw = 0.62;
      dampingYaw = 0.24;
      maxStepYaw = 1.05;
      stiffnessPitch = 0.64;
      dampingPitch = 0.22;
      maxStepPitch = 0.72;
    } else if (urgency === 'high') {
      stiffnessYaw = absErr > 0.50 ? 0.60 : 0.56;
      dampingYaw = 0.26;
      maxStepYaw = absErr > 0.50 ? 0.96 : 0.66;
      stiffnessPitch = 0.56;
      dampingPitch = 0.26;
      maxStepPitch = 0.58;
    } else if (absErr > 0.50) {
      stiffnessYaw = 0.56;
      dampingYaw = 0.28;
      maxStepYaw = 0.82;
    }

    const flickOvershoot = absErr > 0.38 ? errYaw * 0.05 : 0;
    const stepYaw = clamp(this.aimVelYaw * dampingYaw + (errYaw + flickOvershoot) * stiffnessYaw, -maxStepYaw, maxStepYaw);
    const stepPitch = clamp(this.aimVelPitch * dampingPitch + errPitch * stiffnessPitch, -maxStepPitch, maxStepPitch);

    this.aimVelYaw = stepYaw;
    this.aimVelPitch = stepPitch;
    this.aimYaw = normalizeAngle(this.aimYaw + stepYaw);
    this.aimPitch = clamp(this.aimPitch + stepPitch, -maxPitch, maxPitch);
    this.lastSmoothAimAt = Date.now();

    const botPos = this.bot.entity.position;
    if (Math.abs(this.aimPitch) > 1.50 && typeof this.bot.look === 'function') {
      this.bot.look(this.aimYaw, this.aimPitch, true);
    } else if (botPos && typeof this.bot.lookAt === 'function') {
      const eyeHeight = this.bot.entity.eyeHeight ?? (this.bot.controlState?.sneak ? 1.27 : 1.62);
      const eyePos = botPos.offset(0, eyeHeight, 0);
      const lookPoint = eyePos.offset(
        -Math.sin(this.aimYaw) * Math.cos(this.aimPitch) * 3,
        Math.sin(this.aimPitch) * 3,
        -Math.cos(this.aimYaw) * Math.cos(this.aimPitch) * 3
      );
      this.bot.lookAt(lookPoint, true);
    } else if (typeof this.bot.look === 'function') {
      this.bot.look(this.aimYaw, this.aimPitch, true);
    }

    const yawErr = Math.abs(normalizeAngle(targetYaw - this.aimYaw));
    const pitchErr = Math.abs(clamp(targetPitch, -maxPitch, maxPitch) - this.aimPitch);
    return {
      yawErr,
      pitchErr,
      aligned: yawErr <= yawTol && pitchErr <= pitchTol,
    };
  }

  aimAtPointSmooth(point, opts = {}) {
    const botPos = this.bot.entity?.position;
    if (!point || !botPos) {
      return { yawErr: 0, pitchErr: 0, aligned: true };
    }
    const eyeHeight = this.bot.entity.eyeHeight ?? (this.bot.controlState?.sneak ? 1.27 : 1.62);
    const dx = point.x - botPos.x;
    const dy = point.y - (botPos.y + eyeHeight);
    const dz = point.z - botPos.z;
    const groundDist = Math.hypot(dx, dz);
    const targetYaw = Math.atan2(-dx, -dz);
    const targetPitch = Math.atan2(dy, Math.max(0.05, groundDist));
    return this.stepSmoothAim(targetYaw, targetPitch, opts);
  }

  /**
   * Humanoid Spring-Inertia Aim Controller:
   * - Filtered target position (realistic ~1-2 tick reaction lag on sudden KB/jumps)
   * - Organic slow chest-hitbox drift inside the 0.60x1.80 player AABB (not pixel-locked)
   * - Natural Fitts'-law flick velocity/overshoot & hand sway while landing reliable hits
   */
  updateAim(ctx) {
    if (ctx.doingTask || ctx.healMetrics?.blocksCombatAim || !ctx.botPos || !this.bot.entity) return;

    const hm = ctx.healMetrics;
    const keepEscapeAimWhileEating = Boolean(
      ctx.isEating && hm?.eatRunningAway && typeof hm.escapeYaw === 'number' && Number.isFinite(hm.escapeYaw)
    );
    if (
      keepEscapeAimWhileEating ||
      (hm?.wantsDisengage &&
        !ctx.isEating &&
        !hm.wantPreDisengageHit &&
        !hm.waitingForKbDisengage &&
        typeof hm.escapeYaw === 'number' &&
        Number.isFinite(hm.escapeYaw))
    ) {
      this.stepSmoothAim(hm.escapeYaw, -0.08, {
        urgency: hm.kbBoostActive ? 'critical' : 'high',
        maxPitch: 1.48,
        yawTol: 0.28,
        pitchTol: 0.25,
      });
      return;
    }

    if (ctx.isBusy && !ctx.isEating) return;

    if (!ctx.targetPos) return;

    const curEntityYaw = typeof this.bot.entity.yaw === 'number' ? this.bot.entity.yaw : 0;
    const curEntityPitch = typeof this.bot.entity.pitch === 'number' ? this.bot.entity.pitch : 0;

    const targetId = ctx.targetEntity?.id ?? null;
    if (!this.aimInitialized || !this.aimTargetPos || this.prevTargetId !== targetId) {
      this.aimYaw = this.aimInitialized ? this.aimYaw : curEntityYaw;
      this.aimPitch = this.aimInitialized ? this.aimPitch : curEntityPitch;
      this.aimVelYaw = 0;
      this.aimVelPitch = 0;
      this.aimTargetPos = ctx.targetPos.clone();
      this.aimInitialized = true;
    } else {
      if (Math.abs(normalizeAngle(curEntityYaw - this.aimYaw)) > 1.45 && (ctx.now - (this.lastSmoothAimAt || 0) > 250)) {
        this.aimYaw = curEntityYaw;
        this.aimPitch = curEntityPitch;
      }
      const snapDist = this.aimTargetPos.distanceTo(ctx.targetPos);
      if (snapDist > 2.5) {
        this.aimTargetPos = ctx.targetPos.clone();
      } else {
        // Smooth humanoid tracking: filters high-ping packet micro-teleports while staying locked before swings & backstabs
        const { trackAlpha } = computeHumanAimParams({
          distance: ctx.distance,
          cooldownProgress: ctx.cooldownProgress,
          isBackstab: Boolean(ctx.useDCritBackStab),
        });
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

    const leadDamp = lateralAccel > 0.20 ? 0.30 : 1.0;
    const leadScale = (ctx.targetRetreating ? 0.58 : 0.36) * leadDamp;
    let leadX = vel ? vel.x * leadScale : 0;
    let leadZ = vel ? vel.z * leadScale : 0;
    const leadMag = Math.hypot(leadX, leadZ);
    if (leadMag > 0.20) {
      leadX = (leadX / leadMag) * 0.20;
      leadZ = (leadZ / leadMag) * 0.20;
    }

    // Gentle horizontal torso drift (±0.10 blocks inside ±0.30 hitbox so aim isn't glued to exact center pixel)
    const rawDx = this.aimTargetPos.x - ctx.botPos.x;
    const rawDz = this.aimTargetPos.z - ctx.botPos.z;
    const rawDist = Math.hypot(rawDx, rawDz) || 1;
    const perpX = -rawDz / rawDist;
    const perpZ = rawDx / rawDist;
    const torsoDriftAmt = (Math.sin(this.aimDriftPhase * 0.87) * 0.08 + Math.cos(this.aimDriftPhase * 0.41) * 0.04) *
      (ctx.cooldownProgress >= 0.82 ? 0.72 : 1.0);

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

    const obstacleYaw = (ctx.now < this.obstacleAvoidUntil && (ctx.distance ?? Infinity) > 3.8) ? (this.obstacleYawOffset || 0) : 0;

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
    const turnbackOffset = turnbackActive ? this.turnbackSide * 0.35 : 0;
    const targetYaw = normalizeAngle(idealYaw + obstacleYaw + turnbackOffset + handSwayYaw);
    const targetPitch = clamp(idealPitch + handSwayPitch, -1.45, 1.45);

    const errYaw = normalizeAngle(targetYaw - this.aimYaw);
    const errPitch = targetPitch - this.aimPitch;
    if (Math.abs(errYaw) > 0.35 && this.aimVelYaw !== 0 && Math.sign(errYaw) !== Math.sign(this.aimVelYaw)) {
      this.aimVelYaw *= 0.25;
    }
    const absErr = Math.abs(errYaw);

    // Human Fitts'-law spring: fluid acceleration & fast natural flicks without robotic instant snaps
    const { stiffnessYaw, dampingYaw, maxStepYaw } = computeHumanAimParams({
      distance: ctx.distance,
      cooldownProgress: ctx.cooldownProgress,
      absErr,
      isBackstab: Boolean(ctx.useDCritBackStab),
    });

    const flickOvershoot = absErr > 0.38 ? errYaw * 0.05 : 0;
    const stiffnessPitch = (ctx.distance < 3.20 || ctx.useDCritBackStab) ? 0.60 : 0.46;
    const dampingPitch = 0.30;
    const maxStepPitch = (ctx.distance < 3.20 || ctx.useDCritBackStab) ? 0.62 : 0.34;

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
      (ctx.useStrafeDCrit ||
        ctx.useStrafeFlyoutCrit ||
        (ctx.useDCritBackStab && ctx.botVelY > 0.05 && reach <= 2.15)) &&
      !ctx.inJumpResetArc &&
      !ctx.deflectArmed &&
      reach <= 3.15
    );
    const microStrafeMaxReach = ctx.useOffAngleWeave ? 4.05 : 3.30;
    const allowTacticalMicroStrafe = Boolean(
      ctx.useStrafe &&
      reach <= microStrafeMaxReach &&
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

    if (!this.strafeDirection || ctx.now >= this.strafeUntil) {
      if (!allowAirCritStrafe && this.strafeUntil > 0 && ctx.now >= this.strafeUntil) {
        this.strafeUntil = 0;
        const pauseJitter = Math.round((Math.random() - 0.5) * 40);
        this.strafePauseUntil = ctx.now + Math.max(60, (reach <= 2.10 ? 125 : 90) + pauseJitter);
        this.bot.setControlState('left', false);
        this.bot.setControlState('right', false);
        return;
      }
      // Pick side away from enemy crosshair (or alternate smoothly to break circle locks)
      let chosen = (this.lastDeflectAt > 0 && this.strafeDirection)
        ? (this.strafeDirection === 'left' ? 'right' : 'left')
        : (this.botIndex % 2 === 0 ? 'left' : 'right');
      if (ctx.targetEntity?.position && ctx.botPos && typeof ctx.targetEntity.yaw === 'number') {
        const yawToBot = Math.atan2(-(ctx.botPos.x - ctx.targetEntity.position.x), -(ctx.botPos.z - ctx.targetEntity.position.z));
        const enemyAimOffset = normalizeAngle(ctx.targetEntity.yaw - yawToBot);
        if (Math.abs(enemyAimOffset) > 0.08 && Math.abs(enemyAimOffset) < 0.85) {
          // Enemy crosshair lags slightly to one side -> cut the opposite direction
          chosen = computeEvasiveStrafeSide(enemyAimOffset, chosen);
        }
      }
      const strafeJitter = Math.round((Math.random() - 0.5) * 55);
      this.strafeDirection = chosen;
      this.strafeUntil = ctx.now + Math.max(115, (allowAirCritStrafe ? 210 : (reach <= 2.15 ? 150 : 190)) + strafeJitter);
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
    const motionSample = shouldRecalculateTargetMotion({
      prevPos: this.lastTrackedTargetPos,
      nextPos: pos,
      elapsedMs: dtMs,
      maxStaleMs: 150,
    });
    if (motionSample.recalc) {
      if (motionSample.staleDecay) {
        this.trackedTargetVel = {
          x: this.trackedTargetVel.x * 0.25,
          y: this.trackedTargetVel.y * 0.25,
          z: this.trackedTargetVel.z * 0.25,
        };
        if (Math.hypot(this.trackedTargetVel.x, this.trackedTargetVel.y, this.trackedTargetVel.z) < 0.01) {
          this.trackedTargetVel = { x: 0, y: 0, z: 0 };
        }
      } else {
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
      }

      this.lastTrackedTargetPos = pos.clone();
      this.lastTrackedTargetAt = now;
    }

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

    if (ctx.now < this.obstacleAvoidUntil && (ctx.distance ?? Infinity) > 3.8 && (frontProbe.wallBlocked || collidedH)) {
      const angle = this.stalledTicks >= 6 ? 1.22 : 0.95;
      this.obstacleYawOffset = this.obstacleAvoidSide === 'left' ? angle : -angle;
    } else if (ctx.now >= this.obstacleAvoidUntil || (ctx.distance ?? Infinity) <= 3.8) {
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
      const sprintAlreadyOff = this.bot.spectra?.player ? !this.bot.spectra.player.sprinting : false;
      const keepFwdChase = reach >= 2.85 || ctx.targetFacingAway || ctx.targetActivelyRunning || ctx.useDCritBackStab;
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = ctx.now + 62;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', keepFwdChase && sprintAlreadyOff);
      this.setSprintState(false);
      return;
    }
    if (ctx.useAgroCritSpam && ctx.targetCornered) {
      const sprintAlreadyOff = this.bot.spectra?.player ? !this.bot.spectra.player.sprinting : false;
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = ctx.now + 62;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', sprintAlreadyOff);
      this.setSprintState(false);
      return;
    }
    // When Sprint Hit just armed an immediate Double Crit bounce, drop sprint 1 full tick without backing out via S-Tap!
    if (this.doubleCritReady && !ctx.delayComboHit && !ctx.stackHoldBeforeCrit && reach <= 2.95) {
      const sprintAlreadyOff = this.bot.spectra?.player ? !this.bot.spectra.player.sprinting : false;
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = ctx.now + 62;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', sprintAlreadyOff);
      this.setSprintState(false);
      return;
    }

    const ping = this.bot.players[this.targetUsername]?.ping || 0;
    const pingOffset = ping < 50 ? 0 : ping < 100 ? 10 : ping < 200 ? 18 : 24;
    const cooldownMs = this.getHeldWeaponCooldown();
    const maxTapMs = Math.max(70, Math.floor(cooldownMs * 0.18));

    // High-Ping Hit Stacking & Outer-Edge Chasing: guaranteed 1+ full tick Sprint Toggle (62ms) ensures server sees stop_sprinting -> start_sprinting
    if (
      ctx.useSprintSweep ||
      ctx.targetActivelyRunning ||
      ctx.targetFacingAway ||
      reach > 2.78 ||
      (ctx.targetRetreating && reach > 2.15) ||
      (ctx.useHighPingHitStack && reach > 1.92)
    ) {
      const sprintAlreadyOff = this.bot.spectra?.player ? !this.bot.spectra.player.sprinting : false;
      const toggleMs = 62;
      this.sprintSweepsInRow = ctx.useSprintSweep ? this.sprintSweepsInRow + 1 : 0;
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = ctx.now + toggleMs;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', sprintAlreadyOff);
      this.setSprintState(false);
      this.debugLog('RESET', `SPRINT-TOGGLE ${toggleMs}ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    this.sprintSweepsInRow = 0;

    // Close pocket (<= 2.38, or <= 1.92 during high-ping hit stacks) -> crisp S-Tap back into 3-block combo sweet spot
    const sTapCeiling = ctx.useHighPingHitStack ? 1.92 : 2.38;
    if (this.hasTechnique('sTap') && reach <= sTapCeiling) {
      const baseMs = reach < 1.75 ? 105 : reach < 2.10 ? 88 : 72;
      const sDuration = Math.min(maxTapMs + 15, baseMs + Math.min(16, pingOffset));
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.sTapUntil = ctx.now + sDuration;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
      this.debugLog('RESET', `S-TAP ${sDuration}ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    // Optimal edge reach (2.38 - 2.78) -> crisp 1-2 tick W-Tap (68-82ms) to reset sprint KB with minimal speed loss!
    if (ctx.sprintResetStyle === 'pausingWTap' && this.hasTechnique('pausingWTap')) {
      const wDuration = Math.min(maxTapMs, 78 + Math.min(14, pingOffset));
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
      const wDuration = Math.min(maxTapMs, 68 + Math.min(14, pingOffset));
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
    if (!this.following || !this.inCombat || !ctx.botPos) {
      this.wasTryingMove = false;
      return;
    }

    const obs = this.lastObstacleState;
    const hm = ctx.healMetrics;

    if (hm?.blocksCombatMovement) {
      this.jumpResetTicks = 0;
      this.wasTryingMove = Boolean(this.bot.controlState?.forward || this.bot.controlState?.back);
      return;
    }

    // Mobile Eating / Gap Kiting: never stand frozen for 1.6s while eating a golden apple!
    if (ctx.isEating) {
      this.jumpResetTicks = 0;
      this.bot.setControlState('sneak', false);

      // Post-180° disengage gap: keep moving forward along escapeYaw while eating without illegal sprinting
      if (hm?.eatRunningAway && !ctx.botInCobweb && typeof hm.escapeYaw === 'number' && Number.isFinite(hm.escapeYaw)) {
        const curYaw = this.aimInitialized
          ? this.aimYaw
          : (typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0);
        const yawDiff = Math.abs(normalizeAngle(hm.escapeYaw - curYaw));
        const fwdWallBlocked = Boolean(
          obs?.frontProbe?.wallBlocked || (obs?.collidedH && this.bot.controlState?.forward && !obs?.frontProbe?.canStepJump)
        );
        if (yawDiff <= 1.25) {
          this.bot.setControlState('back', false);
          this.bot.setControlState('forward', !fwdWallBlocked);
          this.setSprintState(false);
          if (fwdWallBlocked && obs?.avoidSide) {
            this.bot.setControlState('left', obs.avoidSide === 'left');
            this.bot.setControlState('right', obs.avoidSide === 'right');
          } else {
            this.clearStrafe();
          }
          this.bot.setControlState(
            'jump',
            shouldJumpWhileEating({
              botOnGround: ctx.botOnGround,
              botInWater: ctx.botInWater,
              runningAway: true,
              distance: ctx.distance,
              canStepJump: Boolean(obs?.frontProbe?.canStepJump),
              wallBlocked: fwdWallBlocked,
            })
          );
        } else {
          this.clearStrafe();
          this.bot.setControlState('forward', false);
          this.setSprintState(false);
          this.bot.setControlState('back', !obs?.backProbe?.wallBlocked);
          this.bot.setControlState('jump', Boolean(ctx.botInWater));
        }
        this.wasTryingMove = true;
        return;
      }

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
        this.bot.setControlState(
          'jump',
          shouldJumpWhileEating({
            botOnGround: ctx.botOnGround,
            botInWater: ctx.botInWater,
            runningAway: false,
            distance: ctx.distance,
            canStepJump: Boolean(obs?.backProbe?.canStepJump),
            wallBlocked: backWallBlocked,
          })
        );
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
        this.bot.setControlState(
          'jump',
          shouldJumpWhileEating({
            botOnGround: ctx.botOnGround,
            botInWater: ctx.botInWater,
            runningAway: false,
            distance: ctx.distance,
            canStepJump: Boolean(obs?.backProbe?.canStepJump),
            wallBlocked: backWallBlocked,
          })
        );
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

    if (
      (this.bot.utils?.isUsingItem?.() || this.bot.isUsingHeldItem) &&
      !ctx.isEating &&
      !hm?.blocksCombatAttack &&
      (ctx.hasOffHandShield || this.bot.heldItem?.name === 'shield') &&
      (ctx.cooldownProgress >= 0.55 || ctx.winningTrade || ctx.useAgroCritSpam)
    ) {
      this.bot.deactivateItem();
    }

    const shouldSneak = Boolean(
      this.hasTechnique('crouchDodge') &&
      (ctx.now < this.crouchDodgeUntil || ctx.useCrouchDodge) &&
      ctx.cooldownProgress < 0.66 &&
      (this.bot.health ?? 20) <= 6 &&
      !obs?.collidedH &&
      this.stalledTicks === 0 &&
      ctx.botOnGround
    );
    this.bot.setControlState('sneak', shouldSneak);

    // HealingEngine Band 3/4 smooth-turn disengage sprint-jump away — takes priority over FLYOUT_EXIT so healing actually gains distance!
    if (
      hm?.wantsDisengage &&
      !ctx.isEating &&
      !hm.wantPreDisengageHit &&
      !ctx.botInCobweb &&
      typeof hm.escapeYaw === 'number' &&
      Number.isFinite(hm.escapeYaw)
    ) {
      this.jumpResetTicks = 0;
      const curYaw = this.aimInitialized
        ? this.aimYaw
        : (typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0);
      const yawDiff = Math.abs(normalizeAngle(hm.escapeYaw - curYaw));
      this.bot.setControlState('sneak', false);
      this.clearStrafe();
      const alignThreshold = hm.kbBoostActive ? 1.35 : 1.25;
      if (yawDiff <= alignThreshold) {
        this.bot.setControlState('back', false);
        this.bot.setControlState('forward', true);
        this.setSprintState(true);
        this.bot.setControlState('jump', Boolean(ctx.botOnGround || ctx.botInWater));
      } else {
        this.bot.setControlState('forward', false);
        this.setSprintState(false);
        this.bot.setControlState('back', !obs?.backProbe?.wallBlocked);
        this.bot.setControlState('jump', Boolean(ctx.botInWater));
      }
      this.wasTryingMove = true;
      return;
    }

    // Crisp Kylaz Flyout Exit: hold S + subtle angle strafe out of enemy swing; only jump-flyout at edge when riding KB or landing a safe flyout crit!
    if (ctx.swordState === 'FLYOUT_EXIT' && !hm?.kbBoostActive) {
      this.jumpResetTicks = 0;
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
          flyoutSide = computeEvasiveStrafeSide(enemyAimOffset, flyoutSide);
        }
      }
      const holdReachForFlyoutCrit = Boolean(
        ctx.useFlyoutCrit &&
        !this.ai?.lastFlyoutHadCrit &&
        !ctx.botOnGround &&
        reachFly <= 3.00 &&
        ctx.cooldownProgress >= 0.50 &&
        reachFly >= 2.82
      );
      const shouldJumpFlyout = Boolean(
        ctx.botInWater ||
        (obs?.backProbe?.canStepJump && !obs.backProbe.wallBlocked && ctx.botOnGround) ||
        (!this.ai?.lastFlyoutHadCrit &&
          ctx.botOnGround &&
          !ctx.targetRetreating &&
          ((ctx.useFlyoutCrit && ctx.cooldownProgress >= 0.35 && ctx.enemyOnCooldown) ||
            (reachFly >= 2.55 && ctx.enemyReadyToSwing && ctx.targetAimingAtMe)))
      );
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', !backWallBlocked && !holdReachForFlyoutCrit);
      this.bot.setControlState('left', flyoutSide === 'left');
      this.bot.setControlState('right', flyoutSide === 'right');
      this.bot.setControlState('jump', shouldJumpFlyout);
      this.wasTryingMove = true;
      return;
    }

    const readyForOptimalLunge =
      !ctx.isStrafing &&
      ctx.straightLineMs >= 110 &&
      ctx.sprintRampMs >= 110;

    const weaponCooldownMs = this.getHeldWeaponCooldown();
    // Jump so Tick 8 falling crit (+400ms) aligns right with 84.6% (550ms sword) / >= 91% (non-sword) for relentless chain DPS
    const optimalCritJumpProgress = clamp((weaponCooldownMs - 455) / weaponCooldownMs, 0.18, 0.70);

    const wantsCritMode = isWantsCritMode(ctx);

    const msSinceLastJump = this.lastJumpAt > 0 ? ctx.now - this.lastJumpAt : Infinity;
    const groundedCritRecoveryOk =
      ctx.groundedTicks >= 1 &&
      msSinceLastJump >= 110 &&
      (ctx.cooldownProgress >= 0.22 ||
        ctx.useFallingCritEntry ||
        this.doubleCritReady ||
        ctx.groundedTicks >= 2);

    const reachDist = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;

    const cdAllowsCritJump = !ctx.botOnGround
      ? true
      : (ctx.useFallingCritEntry || ctx.useFlyoutLungeUppercut) && reachDist >= 3.20
        ? ctx.cooldownProgress < 0.86
        : (ctx.targetEatingOrUsing || ctx.targetInCobweb || ctx.targetFacingAway || ctx.useAgroCritSpam || this.doubleCritReady || ctx.comboToCritReady)
          ? ctx.cooldownProgress < 0.74
          : (ctx.useLungeDCrit ? ctx.cooldownProgress < 0.70 : ctx.cooldownProgress < 0.66);

    function targetFacingAwayOrDefenseless(c) {
      return Boolean(c.targetFacingAway || c.deflectPunishActive || c.opponentWhiffedRecently);
    }

    const minCritJumpReach =
      (this.doubleCritReady || ctx.enemyOnCooldown || !ctx.targetAimingAtMe || ctx.useAgroCritSpam) ? 1.20 : 1.55;

    const canJumpCritNow =
      wantsCritMode &&
      groundedCritRecoveryOk &&
      cdAllowsCritJump &&
      (!ctx.recentlyHit || ctx.enemyOnCooldown || this.doubleCritReady || ctx.targetAirborne) &&
      !ctx.deflectArmed &&
      (reachDist >= minCritJumpReach || ctx.targetEatingOrUsing || ctx.targetInCobweb || ctx.targetFacingAway) &&
      (ctx.useAgroCritSpam ||
        ctx.useFallingCritEntry ||
        ctx.safeToJumpCrit ||
        ctx.targetEatingOrUsing ||
        ctx.targetInCobweb ||
        ctx.targetFacingAway ||
        ctx.usePCrit ||
        ctx.useUppercut ||
        ctx.useFlyoutLungeUppercut ||
        this.doubleCritReady);

    if (ctx.swordState === 'ENGAGE_NEUTRAL') {
      this.tradeCritsLanded = 0;
    }

    // Clear tap timers early enough for >= 150ms (3+ ticks) uninterrupted W+Sprint ramp BEFORE 84.6% Sprint Hits!
    const fastClearThreshold = (ctx.heldCategory === 'sword' && ctx.useFastAdvantageHit) ? 0.56 : 0.60;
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
    const inThreeBlocker = ctx.now < this.threeBlockerUntil && reachDist >= 2.66 && reachDist <= 3.32 && !ctx.targetRetreating && !ctx.targetFacingAway;
    const inThreeBlockerStepBack = inThreeBlocker && (ctx.consecutiveHitsLanded === 0 ? reachDist <= 3.04 : reachDist <= 2.78);
    // Release pause ~75ms (2 ticks) early in movement so W+Sprint is ALREADY pre-armed before shouldSwingNow fires!
    const inDelayedSprintPause =
      ctx.delaySprintHit &&
      ctx.now < this.delayedSprintHitUntil - 75 &&
      reachDist < 2.72 &&
      !ctx.targetRetreating;
    const inDelayedSprintBack = inDelayedSprintPause && reachDist < 2.05;
    const inWhiffBaitStep = Boolean(
      ctx.useWhiffBait &&
      ctx.botOnGround &&
      reachDist < 3.12 &&
      !ctx.targetRetreating
    );

    const advReadyForStrike = ctx.useFastAdvantageHit
      ? (ctx.swordAdvantageReady || ctx.cooldownProgress >= (ctx.effectiveFastThreshold ?? FAST_SPRINT_THRESHOLD))
      : ctx.cooldownProgress >= FAST_SPRINT_THRESHOLD;

    const readyForSprintStrike =
      (!wantsCritMode || (ctx.botOnGround && !cdAllowsCritJump && ctx.cooldownProgress >= 0.72)) &&
      !inDelayedSprintPause &&
      !inWhiffBaitStep &&
      (ctx.botOnGround || ctx.useFallingSprintHit) &&
      advReadyForStrike &&
      reachDist <= 3.08 &&
      !inThreeBlocker &&
      !inSHoldDeflect &&
      !(ctx.allowHitSelect && ctx.now < this.hitSelectUntil - 75);

    const chainingDCritBounce = Boolean(canJumpCritNow && this.doubleCritReady && reachDist >= 1.45);
    const inSTap =
      !ctx.inJumpResetArc &&
      !readyForSprintStrike &&
      !chainingDCritBounce &&
      this.hasTechnique('sTap') &&
      (ctx.now < this.sTapUntil ||
        (ctx.now < this.postCritBackUntil && reachDist < 2.20 && !ctx.targetRetreating && !ctx.targetFacingAway) ||
        (ctx.useSTapDeflect && reachDist <= 2.08) ||
        (ctx.useBacksweep && reachDist <= 2.20)) &&
      ctx.distance < STAP_MAX_DISTANCE;

    const inWTap =
      !ctx.inJumpResetArc &&
      !readyForSprintStrike &&
      ctx.now < this.wTapUntil;

    const inSprintReset =
      !ctx.inJumpResetArc &&
      !readyForSprintStrike &&
      ctx.now < this.sprintResetUntil;

    // Shared air-crit commitment rule (identical in updateMovement & shouldSwingNow so air_wait_crit never deadlocks!)
    const shouldCommitAirCrit = this.shouldCommitAirCrit(ctx, wantsCritMode);
    // Preserve W+Sprint during rising phase for fluid Kylaz lunge arcs and Jump Reset KB cancel;
    // drop sprint at Tick 5/6 (botVelY < 0.08 or fallingTicks >= 1) so stop_sprinting flushes cleanly before Tick 8!
    const jumpResetRising = ctx.inJumpResetArc && ctx.botVelY > -0.05 && this.fallingTicks === 0;
    const dropSprintForCrit = Boolean(
      !ctx.botOnGround &&
      shouldCommitAirCrit &&
      !jumpResetRising &&
      ((wantsCritMode &&
        (ctx.useFallingCritEntry
          ? (ctx.botVelY < 0.08 || this.fallingTicks >= 1)
          : (ctx.botVelY < 0.08 || this.fallingTicks >= 1 || ctx.cooldownProgress >= 0.62))) ||
        (this.fallingTicks >= 1 && ctx.botVelY <= -0.05))
    );

    // Cooldown-synced 3-block combo edge surfing:
    // Suppress backstep/forward-pause thrashing whenever committing to crit mode so takeoff stays smooth!
    const midComboNow = this.consecutiveHitsLanded >= 1 && !ctx.recentlyHit;
    const stackingHighPing = Boolean(ctx.useHighPingHitStack && midComboNow);
    const preHitStepBack =
      !wantsCritMode &&
      !canJumpCritNow &&
      !ctx.useDCritBackStab &&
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
      (stackingHighPing
        ? (ctx.cooldownProgress < 0.42 && reachDist < 1.60)
        : midComboNow
          ? (ctx.cooldownProgress < 0.44 && reachDist < 1.72)
          : (ctx.cooldownProgress < 0.42 && reachDist < 1.68));

    const preHitPauseForward =
      !wantsCritMode &&
      !canJumpCritNow &&
      !ctx.useDCritBackStab &&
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
      (stackingHighPing
        ? (ctx.cooldownProgress < 0.42 && reachDist < 1.75)
        : midComboNow
          ? (ctx.cooldownProgress < 0.44 && reachDist < 1.98)
          : (ctx.cooldownProgress < 0.44 && reachDist < 1.88 && !ctx.useStrafe));

    // Carve out of chest-clipping range (< 1.75) in air or off-cooldown — NEVER during Pass-Through D-Crit Backstabs!
    const airSpacingStepBack =
      !ctx.botOnGround &&
      !ctx.useDCritBackStab &&
      !ctx.inJumpResetArc &&
      !ctx.deflectArmed &&
      !ctx.useCritChase &&
      !ctx.useFallingSprintHit &&
      !ctx.targetRetreating &&
      !ctx.targetFacingAway &&
      ctx.cooldownProgress < 0.70 &&
      (reachDist < 1.50 ||
        (ctx.cooldownProgress < 0.64 &&
          (reachDist < 1.80 || (!wantsCritMode && reachDist < 2.18))));

    const wantsBackStep = Boolean(
      ctx.distance < STAP_TOO_FAR_DISTANCE &&
      !inTurnback &&
      (inSHoldDeflect || inSTap || inThreeBlockerStepBack || inWhiffBaitStep || inDelayedSprintBack || preHitStepBack || airSpacingStepBack)
    );
    const backWallBlocked = Boolean(wantsBackStep && obs && (obs.backProbe.wallBlocked || (obs.collidedH && !obs.backProbe.canStepJump)));
    const closePinReleaseForward = Boolean(
      obs?.collidedH &&
      obs?.frontProbe?.wallBlocked &&
      obs?.frontProbe?.centerBlocked &&
      (obs.avoidingWall || this.collidedTicks >= 2) &&
      reachDist <= 3.8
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

    const critJumpMinCd = Math.max(0.22, optimalCritJumpProgress);
    const critJumpOk = shouldAllowCritJump({
      cooldownProgress: ctx.cooldownProgress,
      minCooldown: critJumpMinCd,
      groundedTicks: ctx.groundedTicks,
      msSinceLastJump,
      inSprintReset,
      inWTap,
      inThreeBlocker,
      inDelayedSprintPause,
      wantsBackStep,
      isJumpReset: this.jumpResetTicks > 0,
      isFallingCritEntry: Boolean(ctx.useFallingCritEntry),
    }).ok;

    // Jump Control: Reactive Jump Reset, Obstacle Step-Up, or Smooth Cooldown-Synced Crit/Lunge Arcs (zero jumping in place!)
    if (this.jumpResetTicks > 0) {
      this.jumpResetTicks -= 1;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (wantsObstacleStepJump) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (
      critJumpOk &&
      ctx.useFallingCritEntry &&
      ctx.botOnGround &&
      ctx.cooldownProgress < (reachDist >= 3.20 ? 0.86 : 0.74) &&
      reachDist >= (ctx.isHighPing
        ? (ctx.targetAimingAtMe && ctx.enemyReadyToSwing ? 3.60 : 3.25)
        : (ctx.targetAimingAtMe && ctx.enemyReadyToSwing ? 3.80 : 3.40)) &&
      reachDist <= 5.45
    ) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (
      critJumpOk &&
      ctx.useFlyoutLungeUppercut &&
      ctx.botOnGround &&
      ctx.cooldownProgress < (reachDist >= 3.20 ? 0.86 : 0.74) &&
      reachDist <= 4.30
    ) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (
      critJumpOk &&
      ctx.useCritChase &&
      ctx.botOnGround &&
      ctx.cooldownProgress < 0.74 &&
      reachDist <= 4.10
    ) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (
      critJumpOk &&
      ctx.useAgroCritSpam &&
      ctx.botOnGround &&
      ctx.cooldownProgress < 0.74 &&
      reachDist <= (ctx.targetApproaching || ctx.targetEatingOrUsing || ctx.targetInCobweb || ctx.targetFacingAway || ctx.useCritChase ? 3.30 : 3.05) &&
      (reachDist >= 1.35 || ctx.targetEatingOrUsing || ctx.targetInCobweb || ctx.targetFacingAway)
    ) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (
      critJumpOk &&
      ctx.useUppercut &&
      ctx.botOnGround &&
      ctx.targetRising &&
      reachDist <= 3.08 &&
      ctx.cooldownProgress >= Math.max(0.24, critJumpMinCd) &&
      ctx.cooldownProgress < 0.72
    ) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (
      critJumpOk &&
      ctx.usePCrit &&
      ctx.botOnGround &&
      reachDist <= 3.12 &&
      ctx.cooldownProgress < 0.72
    ) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (
      critJumpOk &&
      canJumpCritNow &&
      ctx.botOnGround &&
      reachDist <= (ctx.useLungeDCrit && (ctx.targetApproaching || ctx.targetFacingAway || ctx.targetEatingOrUsing || this.doubleCritReady) ? 3.25 : 3.05)
    ) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (
      !wantsBackStep &&
      !inThreeBlocker &&
      !inWTap &&
      !inSprintReset &&
      ctx.groundedTicks >= 1 &&
      msSinceLastJump >= 110 &&
      ctx.useFallingSprintHit &&
      ctx.botOnGround &&
      ctx.targetAirborne &&
      reachDist <= 3.15 &&
      ctx.cooldownProgress >= 0.45
    ) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else if (
      !wantsBackStep &&
      ctx.groundedTicks >= 1 &&
      msSinceLastJump >= 110 &&
      (ctx.useLunge || ctx.useDoubleJump) &&
      ctx.botOnGround &&
      readyForOptimalLunge &&
      ctx.distance > 4.60 &&
      !ctx.doingTask
    ) {
      this.hopWaitingJump = false;
      this.lastJumpAt = ctx.now;
      this.bot.setControlState('jump', true);
    } else {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', false);
    }

    // Mid-air Pass-Through Backstab brake: once past the opponent's plane (behind/flank of crosshair), stop forward so we land 1.3-2.5m behind their back!
    const backstabPassedTarget = Boolean(
      !ctx.botOnGround &&
      ctx.useDCritBackStab &&
      !ctx.targetAimingAtMe &&
      !ctx.targetRetreating &&
      ctx.botVelY <= 0.04 &&
      reachDist >= 1.20
    );

    const needsSprintResyncStop = this.sprintResyncStage === 'need_stop';
    const sprintAlreadyOffForResync = this.bot.spectra?.player ? !this.bot.spectra.player.sprinting : false;
    const needsForwardDropForCrit = Boolean(dropSprintForCrit && !this.isServerSprintStopped());

    if (ctx.distance >= STAP_TOO_FAR_DISTANCE) {
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.sHoldDeflectUntil = 0;
      this.threeBlockerUntil = 0;
      this.bot.setControlState('back', false);
      const allowFwd = !closePinReleaseForward && !needsForwardDropForCrit && (!needsSprintResyncStop || sprintAlreadyOffForResync);
      this.bot.setControlState('forward', allowFwd);
      this.setSprintState(!ctx.doingTask && !closePinReleaseForward && !dropSprintForCrit && !needsSprintResyncStop);
    } else if (inTurnback) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask && !needsSprintResyncStop);
    } else if (wantsBackStep) {
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', !backWallBlocked);
    } else if (inThreeBlocker || inWTap || inDelayedSprintPause || preHitPauseForward || backstabPassedTarget) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
    } else if (inSprintReset || needsSprintResyncStop) {
      const sprintAlreadyOff = this.isServerSprintStopped() || sprintAlreadyOffForResync;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', sprintAlreadyOff);
      this.setSprintState(false);
    } else if (closePinReleaseForward) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
    } else {
      // Straight-line W + Sprint; release W when dropping sprint for a crit so spectra player.sprinting clears in 1 tick!
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', !needsForwardDropForCrit);
      this.setSprintState(!ctx.doingTask && !dropSprintForCrit);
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
      const strafeCutoff = ctx.useOffAngleWeave
        ? 0.62
        : ((ctx.heldCategory === 'sword' && ctx.useFastAdvantageHit) ? 0.56 : 0.60);
      const allowAirCritStrafe = Boolean(
        !ctx.botOnGround &&
        (ctx.useStrafeDCrit ||
          ctx.useStrafeFlyoutCrit ||
          (ctx.useDCritBackStab && ctx.botVelY > 0.05 && reachDist <= 2.15)) &&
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
          ctx.cooldownProgress >= strafeCutoff ||
          reachDist > (ctx.useOffAngleWeave ? 4.05 : 3.30));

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
    const maxCommitReach = ctx.useFallingCritEntry ? 4.35 : 3.18;
    if (ctx.botOnGround || ctx.useFallingSprintHit || ctx.deflectArmed || reach > maxCommitReach) {
      return false;
    }
    if (wantsTimedCrit) {
      // Only bail out of an active crit arc while still clearly rising (never at apex right before Tick 8!)
      if (
        ctx.botVelY > 0.06 &&
        ((ctx.cooldownProgress >= 0.80 && reach >= 2.75 && ctx.targetRetreating) ||
          (ctx.cooldownProgress >= 0.88 && ctx.enemyReadyToSwing && ctx.targetAimingAtMe && !ctx.targetEatingOrUsing && !ctx.targetFacingAway && reach <= 2.95))
      ) {
        return false;
      }
      return true;
    }
    const safeCritOpening = Boolean(
      ctx.enemyOnCooldown ||
      !ctx.targetAimingAtMe ||
      this.consecutiveHitsLanded >= 1 ||
      this.doubleCritReady
    );
    if (!safeCritOpening) return false;
    if (ctx.inJumpResetArc) return true;
    // Commit to opportunistic falling crit by Tick 6 (fallingTicks >= 1) so dropSprintForCrit clears sprint 2 ticks before Tick 8
    if (this.isSprinting || this.bot.controlState?.sprint) {
      return Boolean(
        reach <= 2.80 &&
        !ctx.targetActivelyRunning &&
        this.fallingTicks >= 1 &&
        ctx.botVelY <= -0.06 &&
        ctx.cooldownProgress >= 0.72
      );
    }
    if (reach > 2.90 || ctx.botVelY < -0.34) return false;
    return this.fallingTicks >= 1 && ctx.botVelY <= -0.06 && ctx.cooldownProgress >= 0.68;
  }

  getEffectiveAttackMaxReach(ctx) {
    if (!ctx.botPos || !ctx.targetPos) {
      return MAX_ATTACK_REACH;
    }
    const dx = ctx.targetPos.x - ctx.botPos.x;
    const dz = ctx.targetPos.z - ctx.botPos.z;
    const horiz = Math.hypot(dx, dz);
    if (horiz < 0.1) return MAX_ATTACK_REACH;
    const ux = dx / horiz;
    const uz = dz / horiz;
    const botVel = this.bot.entity?.velocity || { x: 0, z: 0 };
    const tgtVel = ctx.targetVel || { x: 0, z: 0 };
    const relVx = (botVel.x || 0) - (tgtVel.x || 0);
    const relVz = (botVel.z || 0) - (tgtVel.z || 0);
    const closingBlocksPerSec = (relVx * ux + relVz * uz) * 20;

    if (
      !ctx.useEarly3Block &&
      ctx.targetRetreating &&
      !ctx.targetFacingAway &&
      closingBlocksPerSec < -1.6
    ) {
      return MAX_ATTACK_REACH - 0.10;
    }
    if (
      !ctx.useEarly3Block ||
      !ctx.botOnGround ||
      !this.isSprinting ||
      !this.bot.controlState?.forward ||
      this.bot.controlState?.back ||
      ctx.targetRetreating ||
      ctx.targetFacingAway
    ) {
      return MAX_ATTACK_REACH;
    }
    if (closingBlocksPerSec <= 1.2) return MAX_ATTACK_REACH;
    const botPing = ctx.botPing ?? this.getBotPing();
    const targetPing = Math.max(0, (ctx.combinedPing || botPing) - botPing);
    const leadSec = clamp((botPing * 0.35 + targetPing * 0.15) / 1000, 0, 0.035);
    const earlyBonus = clamp(closingBlocksPerSec * leadSec, 0, 0.10);
    return MAX_ATTACK_REACH + earlyBonus;
  }

  shouldSwingNow(ctx) {
    if (ctx.healMetrics?.blocksCombatAttack) return false;
    if (
      ctx.healMetrics?.wantsDisengage &&
      !ctx.healMetrics?.wantPreDisengageHit &&
      !ctx.healMetrics?.waitingForKbDisengage
    ) {
      return false;
    }
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    const effectiveMaxReach = this.getEffectiveAttackMaxReach(ctx);
    if (reach > effectiveMaxReach) return false;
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

    if (ctx.healMetrics?.wantPostEatFastAttack && ctx.cooldownReady && hurtClear && reach <= effectiveMaxReach) {
      return true;
    }

    if (ctx.swordState === 'SPACING_RESET') {
      return false;
    }
    if (ctx.swordState === 'FLYOUT_EXIT') {
      const flyoutCritReady = ctx.heldCategory === 'sword' && ctx.useFastAdvantageHit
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
      if (!allowFlyoutCrit) {
        return false;
      }
      return true;
    }

    // Delayed Sprint Hit: hold grounded sprint hit briefly (~85-105ms) to maintain combo spacing / bait jump resets!
    if (ctx.delaySprintHit && ctx.now < this.delayedSprintHitUntil && reach < 2.72 && !ctx.targetRetreating) {
      if (ctx.cooldownProgress >= 0.80) {
        this.logDebugHold('delayed_sprint_hit', ctx);
      }
      return false;
    }

    // High-Ping Hit Stacking (§7.2): fire at earliest full-KB Tick 11 (84.6% / > 0.90F scale) while delayed KB keeps enemy in range — ZERO weak hits!
    const allowHighPingStackSwing = Boolean(
      ctx.heldCategory === 'sword' &&
      ctx.useHighPingHitStack &&
      ctx.botOnGround &&
      !ctx.recentlyHit &&
      hurtClear &&
      reach <= effectiveMaxReach &&
      ctx.swordAdvantageReady
    );
    if (allowHighPingStackSwing) {
      return true;
    }

    // Full-charge (>0.90) Pick Hit ONLY at valid Tick 11+ (84.6%) to clip fleeing escapers at the outer edge (ZERO <0.90 weak hits!)
    const allowOpportunisticPickHit = Boolean(
      ctx.heldCategory === 'sword' &&
      ctx.botOnGround &&
      !ctx.recentlyHit &&
      hurtClear &&
      reach <= effectiveMaxReach &&
      ctx.swordAdvantageReady &&
      ctx.allowEarlyEscaperPickHit &&
      reach >= 2.65 &&
      ctx.targetRetreating &&
      !ctx.targetApproaching
    );
    if (allowOpportunisticPickHit) {
      return true;
    }

    // Swords allow 84.6% (Tick 11 = 0.92 scale > 0.90F -> full Sprint KB & 1.5x Crits); otherwise >= 0.91!
    const minAllowedReady = (ctx.heldCategory === 'sword' && ctx.useFastAdvantageHit)
      ? ctx.swordAdvantageReady
      : ctx.fastSprintReady;
    if (!minAllowedReady || !hurtClear) return false;

    // Golden Rule of Knockback: brief 1-2 tick hold (<= 90ms) when target is falling right above ground (skip during high-ping hit stacks)
    const goldenHoldElapsed = this.goldenRuleHoldStartedAt > 0 ? ctx.now - this.goldenRuleHoldStartedAt : 0;
    if (!ctx.useHighPingHitStack && ctx.goldenRuleHoldSprintHit && ctx.botOnGround && !ctx.isFallingForCrit && goldenHoldElapsed < 90) {
      this.logDebugHold('golden_rule_kb', ctx);
      return false;
    }

    // Tactical Fast Sprint Hit: steals trades, interrupts eating, catches escapers, finishes low HP!
    // Never bypass combo-maintenance hit delaying unless it's an urgent interrupt/escaper/falling chase.
    const allowTacticalFastSprint = Boolean(
      reach <= effectiveMaxReach &&
      (ctx.botOnGround || ctx.useFallingSprintHit) &&
      (ctx.useFastSprintInterrupt ||
        ctx.allowEarlyEscaperPickHit ||
        ctx.useFallingSprintHit ||
        (!ctx.delayComboHit && (ctx.usePickHit || ctx.useFollowupSweep || ctx.useSidesweep || ctx.useBacksweep)))
    );
    if (allowTacticalFastSprint) {
      return true;
    }

    const wantsTimedCrit = isWantsCritMode(ctx);

    const commitAirCrit = this.shouldCommitAirCrit(ctx, wantsTimedCrit);

    // Wait for Tick 8 falling crit threshold whenever committing to a Crit (timed OR opportunistic free-fall crit)
    if (commitAirCrit || (wantsTimedCrit && ctx.botOnGround)) {
      if (!ctx.botOnGround && !ctx.isFallingForCrit) {
        this.logDebugHold('wait_tick8_crit_fall', ctx);
        return false;
      }
      if (ctx.botOnGround) {
        const allowRunnerSnipe =
          (ctx.targetFacingAway || ctx.targetActivelyRunning) &&
          !this.bot.controlState?.jump &&
          reach >= 2.60 &&
          this.isSprinting &&
          this.bot.controlState?.sprint &&
          minAllowedReady;
        // Deadlock safety: if grounded without jumping when >= 84.6% full-charge cooldown (or suppressed/chest-close), strike grounded NOW instead of stalling!
        const closeFallbackReach = this.doubleCritReady ? 1.20 : 1.55;
        const allowGroundedFallback =
          !this.bot.controlState?.jump &&
          (reach < closeFallbackReach || ctx.critSuppressed || ctx.swordAdvantageReady || ctx.cooldownProgress >= SWORD_ADVANTAGE_THRESHOLD) &&
          (ctx.cooldownReady || minAllowedReady);
        if (!allowRunnerSnipe && !allowGroundedFallback) {
          return false;
        }
      }
      if (ctx.inJumpResetArc && ctx.isFallingForCrit) {
        return ctx.heldCategory === 'sword' ? ctx.swordAdvantageReady : ctx.critCooldownReady;
      }
      if (ctx.preferFullChargeBurst && !ctx.useAgroCritSpam && !ctx.useCritSpam && !ctx.targetActivelyRunning && !ctx.useCritChase && reach <= 2.55) {
        if (!ctx.burstCooldownReady) return false;
      } else if (!(ctx.heldCategory === 'sword' && ctx.useFastAdvantageHit ? ctx.swordAdvantageReady : ctx.critCooldownReady)) {
        return false;
      }
      return true;
    }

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

    const heldCategory = ctx.heldCategory || this.getWeaponStats(this.bot.heldItem?.name).category;
    const canAdvantageSword = Boolean(
      !wantsTimedCrit &&
      !ctx.delayComboHit &&
      heldCategory === 'sword' &&
      ctx.useFastAdvantageHit &&
      ctx.swordAdvantageReady &&
      ctx.botOnGround
    );
    const canFastSprintSword = Boolean(
      !wantsTimedCrit &&
      !ctx.delayComboHit &&
      heldCategory === 'sword' &&
      ctx.preferFastAttack &&
      ctx.fastSprintReady &&
      ctx.botOnGround
    );
    const groundedReady = ctx.delayComboHit
      ? ((heldCategory === 'sword' ? this.isSwordFullDamageTickReady(ctx.now) : ctx.cooldownProgress >= SWORD_COMBO_DELAY_THRESHOLD) && hurtClear)
      : (ctx.preferFullChargeBurst ? ctx.burstCooldownReady : ctx.cooldownReady);
    if (!groundedReady && !canAdvantageSword && !canFastSprintSword) return false;

    if (ctx.allowHitSelect && ctx.now < this.hitSelectUntil) return false;

    return true;
  }

  async tryAttack(ctx) {
    if (!this.inCombat || this.isAttacking || this.isBreakingShield || ctx.isBusy || ctx.healMetrics?.blocksCombatAttack) return;
    if (!ctx.targetEntity || !ctx.botPos) return;
    if (!this.shouldSwingNow(ctx)) return;

    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;

    // Zero-Whiff Hitbox Alignment Guard (relaxed at chest-close range where lateral motion shifts yaw fast):
    if (this.humanAim.enabled && this.aimInitialized) {
      const hitboxHalfAngle = Math.atan2(0.45, Math.max(0.30, reach));
      const hitboxCone = Math.max(0.34, hitboxHalfAngle + 0.18);
      const maxPitchErr = reach < 1.35 ? 0.85 : 0.56;
      if (this.aimErrorYaw > hitboxCone + 0.14 || this.aimErrorPitch > maxPitchErr) {
        this.logDebugHold('aim_aligning', ctx);
        return;
      }
    }

    const wantsTimedCrit = isWantsCritMode(ctx);

    const commitAirCrit = this.shouldCommitAirCrit(ctx, wantsTimedCrit);
    const isCritStrike = !ctx.useFallingSprintHit && !ctx.deflectArmed && !ctx.botOnGround && ctx.isFallingForCrit && (commitAirCrit || !this.isSprinting);
    const isShieldDisableSwap =
      ctx.targetShielding && !ctx.shieldDisabled && this.hasTechnique('attributeSwap') && this.findAttributeSwapSlot(ctx) !== -1;

    const spectraStrength = typeof this.bot.spectra?.attackStrength === 'function'
      ? this.bot.spectra.attackStrength()
      : null;

    if (!isCritStrike && !isShieldDisableSwap) {
      const allowAirSprintCounter = ctx.deflectArmed || !commitAirCrit;
      if (!ctx.botOnGround && !ctx.useFallingSprintHit && !allowAirSprintCounter) {
        return;
      }
    }

    const attackCheck = canExecuteSwordAttack({
      isCritStrike,
      isShieldDisableSwap,
      heldCategory: ctx.heldCategory || 'sword',
      spectraAttackStrength: spectraStrength,
      serverSprintActive: this.isServerSprintActive(),
      serverSprintStopped: this.isServerSprintStopped(),
      sprintResyncStage: this.sprintResyncStage,
      justStoppedSprintThisTick: this.tickCount <= this.sprintStoppedTick && ctx.now - this.sprintStoppedAt < 35,
      justStartedSprintThisTick: this.tickCount <= this.sprintStartedTick && ctx.now - this.sprintStartedAt < 35,
      canSprint: (this.bot.food ?? 20) > 6 && !ctx.botInCobweb,
    });

    if (!attackCheck.ok) {
      if (attackCheck.reason === 'crit_sprint_stop_guard' || attackCheck.reason === 'sprint_resync_stop') {
        if (attackCheck.reason === 'crit_sprint_stop_guard') {
          this.bot.setControlState('forward', false);
        }
        this.setSprintState(false);
      } else if (attackCheck.reason === 'sprint_start_guard') {
        this.bot.setControlState('sneak', false);
        this.bot.setControlState('back', false);
        this.bot.setControlState('forward', true);
        this.setSprintState(true);
      }
      this.logDebugHold(attackCheck.reason, ctx);
      return;
    }

    this.isAttacking = true;
    const originalQuickBarSlot = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : -1;
    let swappedSlot = -1;

    try {
      if (
        this.hasTechnique('offhandShield') &&
        this.bot.isUsingHeldItem &&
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

      // Same-tick quick-swap ONLY for instant shield breaking with a hotbar Axe
      // (mainhand damage attacks never slot-swap so SetCarriedItemPacket never resets server cooldown!)
      let didShieldBreakSwap = false;
      if (this.hasTechnique('attributeSwap')) {
        swappedSlot = this.findAttributeSwapSlot(ctx);
        if (swappedSlot !== -1 && originalQuickBarSlot !== -1) {
          didShieldBreakSwap = true;
          this.bot.setQuickBarSlot(swappedSlot);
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
      if (ctx.allowEarlyEscaperPickHit) {
        this.lastPickHitAt = this.lastAttackAt;
      }
      const wasCritHit = isCritStrike;
      this.deflectArmedUntil = 0;
      this.pendingSwing = {
        at: this.lastAttackAt,
        wasCrit: wasCritHit,
        tag: ctx.actionTag,
        countedTradeCrit: false,
        countedHealingHit: false,
        targetHitAmount: 0,
      };

      let attackRes;
      try {
        attackRes = this.bot.attack(ctx.targetEntity);
      } finally {
        if (swappedSlot !== -1 && originalQuickBarSlot !== -1) {
          this.bot.setQuickBarSlot(originalQuickBarSlot);
          this.lastSwapResetAt = Date.now();
          this.lastCooldownResetTick = this.tickCount;
          swappedSlot = -1;
        }
      }
      if (attackRes && typeof attackRes.then === 'function') {
        await attackRes;
      }

      if (!wasCritHit && !didShieldBreakSwap) {
        // Player#attack clears server sprint on KB hit; require explicit stop_sprinting -> start_sprinting resync!
        this.sprintResyncStage = 'need_stop';
      } else {
        this.sprintResyncStage = 'ok';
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
        this.healing?.recordBotCombatHit?.(wasCritHit, Date.now());
        if (this.pendingSwing) this.pendingSwing.countedHealingHit = true;

        if (wasCritHit) {
          this.critsSinceSprintHit += 1;
          this.dCritChainCount += 1;
          this.sprintHitsSinceCrit = 0;
          this.lastCritAt = this.lastHitLandedOnTarget;
          if (ctx.inJumpResetArc || ctx.swordState === 'TRADE_EXCHANGE') {
            this.tradeCritsLanded += 1;
            if (this.pendingSwing) this.pendingSwing.countedTradeCrit = true;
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
            this.ai.quickComboTargetHits = 1;
            this.ai.lastFlyoutEndedAt = 0;
          } else if (
            ctx.swordState !== 'FLYOUT_EXIT' &&
            !ctx.useFlyoutCrit &&
            !ctx.useStrafeFlyoutCrit &&
            !ctx.targetEatingOrUsing &&
            !ctx.targetInCobweb
          ) {
            if ((ctx.useDCritBackStab || ctx.targetFacingAway) && reach <= 3.00) {
              // Backstab Crit -> immediate 2-hit 84.6% Sprint Combo into their back/side -> bounces back to D-Crits!
              this.ai.quickComboUntil = Date.now() + 1450;
              this.ai.quickComboStartHits = this.consecutiveHitsLanded;
              this.ai.quickComboTargetHits = 2;
            } else if (this.dCritChainCount >= 2 && reach >= 2.00 && reach <= 3.05 && (!ctx.targetAirborne || reach >= 2.35 || !ctx.isHighPing)) {
              // D-Crit -> Quick Sprint Hit -> D-Crit rhythm!
              this.ai.quickComboUntil = Date.now() + 1150;
              this.ai.quickComboStartHits = this.consecutiveHitsLanded;
              this.ai.quickComboTargetHits = 1;
            }
          }
        } else {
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
          const hitAmount = wasCritHit ? 9 : 6;
          this.bot.targetSystem.recordHitDealt(this.targetUsername, hitAmount);
          if (this.pendingSwing) this.pendingSwing.targetHitAmount = hitAmount;
        }

        const armPostSprintDCrit = Boolean(
          !wasCritHit &&
          this.hasTechnique('doubleCrit') &&
          !ctx.critSuppressed &&
          !ctx.delayComboHit &&
          !ctx.targetShielding &&
          (ctx.desiredComboHits || 1) <= 1 &&
          reach <= 3.05 &&
          this.dCritChainCount < (ctx.desiredCritChain || 5)
        );
        if ((wasCritHit && this.hasTechnique('doubleCrit') && !ctx.critSuppressed && (ctx.useAgroCritSpam || this.dCritChainCount < (ctx.desiredCritChain || 5))) || armPostSprintDCrit) {
          this.doubleCritReady = true;
          this.doubleCritUntil = Date.now() + 1200;
        } else {
          this.doubleCritReady = false;
        }

        if (!wasCritHit && ctx.targetAimingAtMe && ctx.enemyOnCooldown) {
          this.ai.deflectSuccesses += 1;
        }

        if (ctx.botOnGround || !wasCritHit) {
          this.schedulePostHitTap(ctx);
        } else if (
          wasCritHit &&
          (ctx.swordState === 'FLYOUT_EXIT' ||
            ctx.useFlyoutCrit ||
            ctx.useStrafeFlyoutCrit ||
            (reach < 1.45 && !ctx.targetFacingAway && !ctx.targetActivelyRunning) ||
            (!this.doubleCritReady && reach < 2.05 && !ctx.targetFacingAway && !ctx.targetRetreating && ctx.targetAimingAtMe))
        ) {
          this.postCritBackUntil = Date.now() + (ctx.swordState === 'FLYOUT_EXIT' ? 120 : 100);
        }
      }

      if (
        this.hasTechnique('offhandShield') &&
        ctx.hasOffHandShield &&
        !ctx.isEating &&
        !ctx.healMetrics?.blocksCombatAttack &&
        !ctx.healMetrics?.shieldDisabled &&
        !ctx.winningTrade &&
        this.consecutiveHitsTaken >= 2 &&
        ctx.targetFalling &&
        !ctx.useAgroCritSpam &&
        !ctx.useCritChase &&
        !ctx.crowd?.isOutnumbered
      ) {
        this.bot.activateItem(true);
      }
    } catch (err) {
      console.error(`[${this.bot.username}] Attack error:`, err?.message || err);
    } finally {
      if (swappedSlot !== -1 && originalQuickBarSlot !== -1) {
        this.bot.setQuickBarSlot(originalQuickBarSlot);
      }
      this.isAttacking = false;
    }
  }

  async checkAndBreakShield(ctx) {
    if (this.isBreakingShield || !this.inCombat) return;
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    if (ctx.isBusy || ctx.healMetrics?.blocksCombatAttack || !ctx.targetEntity || reach > 3.15) return;
    if (!ctx.targetShielding || ctx.shieldDisabled || this.bot.utils?.isUsingItem?.() || this.bot.isUsingHeldItem) return;

    // If an axe is already in the hotbar, attributeSwap breaks the shield same-tick in tryAttack!
    if (this.hasTechnique('attributeSwap') && this.findAttributeSwapSlot(ctx) !== -1) {
      return;
    }

    const axe =
      this.bot.utils?.getBestAxe?.() ||
      this.bot.inventory.items().find((item) => isAxeItemName(item.name));
    if (!axe) return;

    this.isBreakingShield = true;
    let didEquipAxe = false;
    try {
      await this.bot.equip(axe, 'hand');
      didEquipAxe = true;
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
    } catch (err) {
      console.error(`[${this.bot.username}] Shield break error:`, err?.message || err);
    } finally {
      if (didEquipAxe && !this.bot.isEating) {
        try {
          await this.bot.waitForTicks(1);
          await this.bot.utils?.equipWeapon(true);
          this.lastSwapResetAt = Date.now();
          this.lastCooldownResetTick = this.tickCount;
        } catch (restoreErr) {
          console.error(`[${this.bot.username}] Shield break weapon restore error:`, restoreErr?.message || restoreErr);
        }
      }
      this.isBreakingShield = false;
    }
  }

  tick() {
    this.tickCount += 1;
    this.syncSprintResync();
    if (!this.inCombat && !this.following) return;

    const ctx = this.getGamesense();

    if (this.healing) {
      const healMetrics = this.healing.evaluateAndAct(ctx);
      ctx.healMetrics = healMetrics;
      if (this.healing.phase === 'EATING_GAP') {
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
      Promise.resolve()
        .then(() => handler(ctx))
        .catch((err) => {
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

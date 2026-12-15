const CombatAI = require('./CombatAI.js');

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
    this.straightLineStartedAt = 0;
    this.hopMomentumUntil = 0;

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
    this.lastHeldItemKey = '';
    this.offBeatCritUntil = 0;
    this.lastOffBeatCritAt = 0;
    this.risingKBHoldUntil = 0;
    this.lastRisingKBHoldAt = 0;
    this.lastDelayedSprintArmAt = 0;
    this.lastJumpResetAt = 0;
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

    // Movement / strafe state
    this.strafeDirection = null;
    this.strafeUntil = 0;
    this.strafePauseUntil = 0;
    this.lastDeflectAt = 0;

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
      this.debugLog(
        'TICK',
        `state=${ctx.swordState} tag=${ctx.actionTag} dist=${distStr}(r=${reachStr}) cd=${cdPct}% keys=[${this.formatActiveControls()}] bot=${botAir} tgt=${tgtAir} hp=${tgtHp} hits=+${this.consecutiveHitsLanded}/-${this.consecutiveHitsTaken} tc=${this.tradeCritsLanded} style=${ctx.opponentStyle}`
      );
    }
  }

  setSprintState(active) {
    const now = Date.now();
    const wasSprinting = Boolean(this.isSprinting || this.bot.controlState?.sprint);
    if (active && !wasSprinting) {
      this.sprintStartedAt = now;
    } else if (!active && wasSprinting) {
      this.sprintStoppedAt = now;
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
    this.aimInitialized = false;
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
    this.lastHeldItemKey = '';
    this.offBeatCritUntil = 0;
    this.risingKBHoldUntil = 0;
    this.lastDelayedSprintArmAt = 0;
    this.lastJumpResetAt = 0;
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
    this.aimInitialized = false;
    this.aimVelYaw = 0;
    this.aimVelPitch = 0;
    this.prevTargetVel = null;
    this.prevTargetId = null;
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

  getCooldownProgress(now = Date.now()) {
    return Math.min(1.0, this.getElapsedSinceCooldownReset(now) / this.getHeldWeaponCooldown());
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

  getTargetHurtTimeRemaining() {
    const now = Date.now();
    // On a live server where entityHurt has been observed, use confirmed server hurt-time plus short packet grace
    const serverHurtElapsed = this.lastConfirmedHitAt > 0 ? now - this.lastConfirmedHitAt : Infinity;
    const confirmedRem = Math.max(0, HURT_TIMER_MS + HURT_TIMER_BUFFER_MS - serverHurtElapsed);
    if (this.pendingSwing && now - this.pendingSwing.at <= 140) {
      return Math.max(confirmedRem, 140 - (now - this.pendingSwing.at));
    }
    if (this.lastConfirmedHitAt > 0) {
      return confirmedRem;
    }
    const elapsed = now - this.lastHitLandedOnTarget;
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
      this.sprintSweepsInRow = 0;
      this.hitsTakenCount += 1;
      this.dCritChainCount = 0;
      this.recentTradeBalance = Math.max(-5, this.recentTradeBalance - 1);
      this.doubleCritReady = false;
      this.pCritAvailable = true;
      if (this.ai && now - (this.ai.lastTargetSwingAt || 0) > 120) {
        this.ai.lastTargetSwingAt = now;
      }
      this.ai.recordTradeOutcome(false);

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
      const enemyAttackWasCrit = Boolean(
        this.target && !this.target.onGround && (this.target.velocity?.y ?? 0) < -0.07
      );
      const cooldownNow = this.getCooldownProgress();
      const inJumpResetArcNow = now < this.jumpResetActiveUntil && !this.bot.entity?.onGround;

      const justOnGround = Boolean(
        this.bot.entity?.onGround ||
        (this.groundedTicks >= 1 && (this.bot.entity?.velocity?.y ?? 0) >= 0.14)
      );

      // HT1 Priority 1: Immediate Grounded Deflection / S-Tap Deflect / Reverse Deflect when cooldown >= 82%!
      // Knockback velocity puts onGround=false on the very tick of hurt, so check justOnGround (groundedTicks >= 1).
      const canDeflectImmediately =
        this.hasTechnique('deflectStrafe') &&
        cooldownNow >= 0.82 &&
        hurtReach <= 3.00 &&
        justOnGround &&
        !inJumpResetArcNow &&
        this.consecutiveHitsTaken <= 3 &&
        !enemyAttackWasCrit &&
        !this.bot.isEating &&
        !this.bot.commonsense?.isDoingTask;

      if (canDeflectImmediately) {
        this.deflectArmedUntil = now + 260;
        this.jumpResetTicks = 0;
        this.wTapUntil = 0;
        this.sprintResetUntil = 0;
        if (hurtReach <= 2.08 && this.hasTechnique('sTapDeflect')) {
          this.sTapUntil = now + 48;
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
        const canJumpReset =
          this.hasTechnique('jumpReset') &&
          now - this.lastJumpResetAt >= 450 &&
          hurtDist >= 1.45 &&
          hurtReach <= 3.35 &&
          this.consecutiveHitsTaken <= 4 &&
          justOnGround &&
          !this.bot.isEating &&
          !this.bot.commonsense?.isDoingTask &&
          (this.isSprinting || wasTrading || enemyAttackWasCrit || this.consecutiveHitsTaken >= 1);

        if (canJumpReset) {
          // Immediate 1-tick Reactive Jump Reset + forward sprint cancels KB cleanly without pre-jumping into swings!
          this.lastJumpResetAt = now;
          this.jumpResetActiveUntil = now + 260;
          this.jumpResetTicks = 1;
          this.deflectArmedUntil = 0;
          this.sTapUntil = 0;
          this.wTapUntil = 0;
          this.sprintResetUntil = 0;
          this.bot.setControlState('back', false);
          this.bot.setControlState('forward', true);
          this.setSprintState(true);
          this.bot.setControlState('jump', true);
          this.hitSelectUntil = cooldownNow < 0.68 ? now + 75 : 0;
          this.debugLog(
            'HURT',
            `taken=${this.consecutiveHitsTaken} dist=${Number.isFinite(hurtDist) ? hurtDist.toFixed(2) : 'inf'}(r=${Number.isFinite(hurtReach) ? hurtReach.toFixed(2) : 'inf'}) cd=${Math.round(cooldownNow * 100)}% | JUMP_RESET=ON arc=260ms`
          );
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
      }

      if (this.hasTechnique('crouchDodge') && (this.ai.opponentStyle === 'crit_spammer' || (this.bot.health ?? 20) <= 10)) {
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

    const targetHandFlags = Number(targetEntity?.metadata?.[8] ?? 0);
    const targetUsingHand = (targetHandFlags & 0x01) !== 0;
    const targetActiveOffhand = (targetHandFlags & 0x02) !== 0;
    const targetActiveItem = targetActiveOffhand
      ? targetEntity?.equipment?.[1]?.name
      : (targetEntity?.equipment?.[0]?.name || targetEntity?.heldItem?.name);
    const targetShielding = Boolean(targetUsingHand && targetActiveItem === 'shield');
    const targetUsingNonShield = Boolean(targetUsingHand && targetActiveItem !== 'shield');

    const cooldownProgress = this.getCooldownProgress(now);
    const hurtClear = this.getTargetHurtTimeRemaining() === 0;
    const cooldownReady = cooldownProgress >= COOLDOWN_THRESHOLD && hurtClear;
    const critCooldownReady = cooldownProgress >= CRIT_COOLDOWN_THRESHOLD && hurtClear;
    const burstCooldownReady = cooldownProgress >= BURST_COOLDOWN_THRESHOLD && hurtClear;
    const fastSprintReady = cooldownProgress >= FAST_SPRINT_THRESHOLD && hurtClear;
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
      distance > 2.90 &&
      distance <= 6.0 &&
      targetEntity
    ) {
      const wasArmed = now < this.comboReboundUntil;
      this.hitOutOfRangeAt = now;
      this.comboReboundUntil = Math.max(this.comboReboundUntil, now + 2600);
      if (!wasArmed && now - this.lastDebugReboundAt > 500) {
        this.lastDebugReboundAt = now;
        this.debugLog('EVENT', `REBOUND_STAP_COMBO armed (knocked out to dist=${distance.toFixed(2)})`);
      }
    }

    const hitOutOfRangeRebound = Boolean(
      now < this.comboReboundUntil &&
      this.consecutiveHitsLanded < 2 &&
      this.hitsTakenCount > 0 &&
      now - this.lastHurtAt < 2800
    );
    const recentlyKnockedOut = Boolean(
      this.hitOutOfRangeAt > 0 &&
      now - this.hitOutOfRangeAt < 1300 &&
      this.consecutiveHitsLanded < 2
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
      groundedTicks: this.groundedTicks,
      inJumpResetArc,
      deflectArmed,
      sprintSweepsInRow: this.sprintSweepsInRow,
      hitOutOfRangeRebound,
      recentlyKnockedOut,
      tradeCritsLanded: this.tradeCritsLanded,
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
      cooldownProgress,
      hurtClear,
      cooldownReady,
      critCooldownReady,
      burstCooldownReady,
      fastSprintReady,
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
        this.threeBlockerUntil = now + 120;
      }
    }
    if (
      now < this.threeBlockerUntil &&
      (inJumpResetArc ||
        tactics.swordState === 'FLYOUT_EXIT' ||
        tactics.swordState === 'TRADE_EXCHANGE' ||
        tactics.opponentWhiffedRecently ||
        tactics.enemyOnCooldown ||
        reachDist <= MAX_ATTACK_REACH ||
        reachDist > 3.45)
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

    if (tactics.delaySprintHit && now > this.delayedSprintHitUntil && now - this.lastDelayedSprintArmAt > 850) {
      this.delayedSprintHitUntil = now + 75;
      this.lastDelayedSprintArmAt = now;
    }

    return {
      ...baseCtx,
      ...tactics,
    };
  }

  /**
   * Humanoid Spring-Inertia Aim Controller.
   * Smooth acceleration/deceleration flicks, natural breathing sway, slight dash overshoot,
   * and target-motion lead while staying tight on center-mass when swing is ready.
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
    } else if (Math.abs(normalizeAngle(curEntityYaw - this.aimYaw)) > 1.45) {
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

    this.aimNoisePhase += 0.21;
    const missScale = this.humanAim.missMultiplier || 0;
    // Scale micro-sway down as attack cooldown finishes so swings stay dead-accurate on hitbox
    const settleFactor = ctx.cooldownProgress >= 0.78 ? 0.15 : 1.0;

    const eyeHeight = this.bot.entity.eyeHeight ?? (this.bot.controlState?.sneak ? 1.27 : 1.62);

    // Optimal 3D eye-to-AABB vertical clamp maximizes true 3.00-block server raycast reach across any Y difference
    const yOffset = ctx.targetPos.y - ctx.botPos.y;
    const optimalHitboxY = clamp((ctx.botPos.y + eyeHeight) - ctx.targetPos.y, 0.25, 1.56);
    let aimHeight = Math.abs(yOffset) > 0.22
      ? optimalHitboxY
      : 1.32 + Math.sin(this.aimNoisePhase * 0.43) * 0.03 * settleFactor;
    if (!ctx.botOnGround && ctx.isFallingForCrit) {
      aimHeight = Math.min(1.48, Math.max(optimalHitboxY, 1.28));
    } else if (ctx.targetRising) {
      aimHeight = clamp(optimalHitboxY + 0.08, 0.30, 1.58);
    }
    if (ctx.useCrouchDodge || this.bot.controlState?.sneak || ctx.inJumpResetArc || this.jumpResetTicks > 0) {
      aimHeight = clamp(aimHeight - 0.10, 0.25, 1.50);
    } else if ((ctx.reachDist ?? ctx.distance) < 1.85 && Math.abs(yOffset) <= 0.22) {
      aimHeight -= 0.06;
    }

    const leadDamp = lateralAccel > 0.20 ? 0.30 : 1.0;
    const leadScale = (ctx.targetRetreating ? 0.72 : 0.45) * leadDamp;
    const leadX = vel ? vel.x * leadScale : 0;
    const leadZ = vel ? vel.z * leadScale : 0;
    const aimPoint = ctx.targetPos.offset(leadX, aimHeight, leadZ);

    const dx = aimPoint.x - ctx.botPos.x;
    const dy = aimPoint.y - (ctx.botPos.y + eyeHeight);
    const dz = aimPoint.z - ctx.botPos.z;
    const groundDist = Math.hypot(dx, dz);

    const idealYaw = Math.atan2(-dx, -dz);
    const idealPitch = clamp(Math.atan2(dy, Math.max(0.05, groundDist)), -1.45, 1.45);

    if (!this.humanAim.enabled) {
      this.aimYaw = idealYaw;
      this.aimPitch = idealPitch;
      this.aimErrorYaw = 0;
      this.aimErrorPitch = 0;
      this.bot.lookAt(aimPoint, true);
      return;
    }

    // Subtle organic mouse micro-drift (near-zero before swing so crosshair stays dead-center)
    const handSwayYaw =
      (Math.sin(this.aimNoisePhase * 0.79) * 0.010 + Math.cos(this.aimNoisePhase * 1.41) * 0.006) *
      settleFactor *
      (1 + missScale * 0.6);
    const handSwayPitch =
      (Math.cos(this.aimNoisePhase * 0.67) * 0.008 + Math.sin(this.aimNoisePhase * 1.23) * 0.005) *
      settleFactor *
      (1 + missScale * 0.6);

    // Only apply brief turnback yaw cut well off cooldown so swings always stay dead-center on hitbox
    const turnbackActive = ctx.now < this.turnbackUntil && !ctx.cooldownReady && ctx.cooldownProgress < 0.68;
    const turnbackOffset = turnbackActive ? this.turnbackSide * 0.35 : 0;
    const targetYaw = normalizeAngle(idealYaw + turnbackOffset + handSwayYaw);
    const targetPitch = clamp(idealPitch + handSwayPitch, -1.45, 1.45);

    const errYaw = normalizeAngle(targetYaw - this.aimYaw);
    const errPitch = targetPitch - this.aimPitch;
    const absErr = Math.abs(errYaw);

    // HT1 Fitts'-law flick profile: ultra-fast 1-2 tick pass-through snap + tight center-mass lock
    let stiffnessYaw = 0.70;
    let dampingYaw = 0.22;
    let maxStepYaw = 0.75;

    if (absErr > 0.55) {
      stiffnessYaw = 0.80;
      dampingYaw = 0.16;
      maxStepYaw = 1.45;
    } else if (absErr > 0.20) {
      stiffnessYaw = 0.74;
      dampingYaw = 0.18;
      maxStepYaw = 0.92;
    } else if (ctx.cooldownProgress >= 0.78) {
      stiffnessYaw = 0.84;
      dampingYaw = 0.14;
      maxStepYaw = 0.62;
    }

    const stiffnessPitch = 0.68;
    const dampingPitch = 0.20;
    const maxStepPitch = 0.65;

    const stepYaw = clamp(this.aimVelYaw * dampingYaw + errYaw * stiffnessYaw, -maxStepYaw, maxStepYaw);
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
    // Only strafe when outnumbered in 1vN OR during a strict off-cooldown close-range deflect/sidesweep
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    const allowCrowdEscape = Boolean(ctx.crowd?.isOutnumbered && ctx.crowd.escapeVector && this.bot.entity);
    const allowTacticalMicroStrafe = Boolean(
      ctx.useStrafe &&
      reach <= 1.82 &&
      ctx.cooldownProgress < 0.70 &&
      !ctx.inJumpResetArc
    );

    if (!allowCrowdEscape && !allowTacticalMicroStrafe) {
      this.clearStrafe();
      return;
    }

    if (allowCrowdEscape) {
      const yaw = this.bot.entity.yaw;
      const rightX = Math.cos(yaw);
      const rightZ = -Math.sin(yaw);
      const dotRight = ctx.crowd.escapeVector.x * rightX + ctx.crowd.escapeVector.z * rightZ;
      this.strafeDirection = dotRight >= 0 ? 'right' : 'left';
      this.strafeUntil = ctx.now + 140;
      this.bot.setControlState('left', this.strafeDirection === 'left');
      this.bot.setControlState('right', this.strafeDirection === 'right');
      return;
    }

    if (ctx.now < this.strafePauseUntil) {
      this.bot.setControlState('left', false);
      this.bot.setControlState('right', false);
      return;
    }

    if (!this.strafeDirection || ctx.now >= this.strafeUntil) {
      if (this.strafeUntil > 0 && ctx.now >= this.strafeUntil) {
        this.strafeUntil = 0;
        this.strafePauseUntil = ctx.now + 600;
        this.bot.setControlState('left', false);
        this.bot.setControlState('right', false);
        return;
      }
      this.strafeDirection = (this.lastDeflectAt > 0 && this.strafeDirection === 'left')
        ? 'right'
        : (this.botIndex % 2 === 0 ? 'left' : 'right');
      this.strafeUntil = ctx.now + 95;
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

  /**
   * Cooldown-Synced Straight-Line Sprint Reset Selector:
   * - S-Tap when inside <= 2.48 reach to carve back into the 2.55-2.90 3-block combo sweet spot
   * - W-Tap when at optimal 2.48-2.90 reach to reset sprint KB with near-zero momentum loss
   * - Micro Sprint-Toggle (keep W held, drop sprint 1 tick) when chasing/retreating so speed never drops
   */
  schedulePostHitTap(ctx) {
    if (!ctx.botOnGround) return;
    if (ctx.useAgroCritSpam && ctx.targetCornered) return;

    const ping = this.bot.players[this.targetUsername]?.ping || 0;
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    const pingOffset = ping < 50 ? 0 : ping < 100 ? 10 : ping < 200 ? 18 : 26;
    const cooldownMs = this.getHeldWeaponCooldown();
    const maxTapMs = Math.max(45, Math.floor(cooldownMs * 0.24));

    // When backing/retreating or closing from outer combo edge -> 1-tick Sprint Toggle (keeps W held so chase speed never drops!)
    if (ctx.useSprintSweep || ctx.targetActivelyRunning || ctx.targetFacingAway || ctx.targetRetreating || reach > 2.88) {
      this.sprintSweepsInRow = ctx.useSprintSweep ? this.sprintSweepsInRow + 1 : 0;
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = ctx.now + 45;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(false);
      this.debugLog('RESET', `SPRINT-TOGGLE 45ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    this.sprintSweepsInRow = 0;

    // Close / body-clipping -> crisp S-Tap back into 2.55-2.90 3-block combo sweet spot
    if (this.hasTechnique('sTap') && reach <= 2.38) {
      const baseMs = reach < 1.98 ? 85 : 58;
      const sDuration = Math.min(maxTapMs, baseMs + Math.min(16, pingOffset));
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.sTapUntil = ctx.now + sDuration;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
      this.debugLog('RESET', `S-TAP ${sDuration}ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    // Optimal edge reach (2.38 - 2.88) -> crisp 1-tick W-Tap (or Pausing W-Tap) to reset sprint KB & keep combo momentum
    if (ctx.sprintResetStyle === 'pausingWTap' && this.hasTechnique('pausingWTap')) {
      const wDuration = Math.min(maxTapMs, 48 + Math.min(12, pingOffset));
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
      const wDuration = Math.min(maxTapMs, 42 + Math.min(12, pingOffset));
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
      return;
    }

    // Mobile Eating / Gap Kiting: never stand frozen for 1.6s while eating a golden apple!
    if (ctx.isEating) {
      this.clearStrafe();
      this.bot.setControlState('sneak', false);
      if (ctx.targetPos && ctx.distance < 3.85) {
        this.bot.setControlState('forward', false);
        this.setSprintState(false);
        this.bot.setControlState('back', true);
        this.bot.setControlState('jump', Boolean(ctx.botOnGround));
      } else if (ctx.targetPos && ctx.distance < 5.6) {
        this.bot.setControlState('forward', false);
        this.setSprintState(false);
        this.bot.setControlState('back', true);
        this.bot.setControlState('jump', false);
      } else {
        this.bot.setControlState('back', false);
        this.bot.setControlState('jump', false);
      }
      return;
    }

    if (!ctx.targetPos || !ctx.targetEntity) {
      this.bot.clearControlStates();
      this.setSprintState(false);
      return;
    }

    if (
      this.bot.isUsingHeldItem &&
      (ctx.hasOffHandShield || this.bot.heldItem?.name === 'shield') &&
      (ctx.cooldownProgress >= 0.55 || ctx.winningTrade || ctx.useAgroCritSpam)
    ) {
      this.bot.deactivateItem();
    }

    const shouldSneak =
      this.hasTechnique('crouchDodge') &&
      (ctx.now < this.crouchDodgeUntil || ctx.useCrouchDodge);
    this.bot.setControlState('sneak', shouldSneak);

    // Crisp HT1 Flyout Trade Exit: hop/back out cleanly to reset broken momentum, then snap back to W+Sprint
    if (ctx.swordState === 'FLYOUT_EXIT') {
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.sHoldDeflectUntil = 0;
      this.deflectArmedUntil = 0;
      this.hopWaitingJump = false;
      this.clearStrafe();
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
      this.bot.setControlState('jump', Boolean(ctx.botOnGround && !ctx.targetRetreating));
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
        ctx.useHopCrit ||
        ctx.usePCrit ||
        ctx.useUppercut);

    const groundedCritRecoveryOk =
      ctx.useAgroCritSpam ||
      ctx.useCritChase ||
      ctx.deflectPunishActive ||
      ctx.usePCrit ||
      ctx.groundedTicks >= 2;

    const reachDist = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;

    const canJumpCritNow =
      wantsCritMode &&
      groundedCritRecoveryOk &&
      !ctx.recentlyHit &&
      !ctx.deflectArmed &&
      (reachDist >= 1.65 || ctx.targetEatingOrUsing || ctx.targetInCobweb || ctx.targetFacingAway) &&
      (ctx.useAgroCritSpam ||
        ctx.safeToJumpCrit ||
        ctx.targetEatingOrUsing ||
        ctx.targetInCobweb ||
        ctx.targetFacingAway ||
        ctx.usePCrit ||
        ctx.useUppercut ||
        this.doubleCritReady);

    if (ctx.swordState === 'ENGAGE_NEUTRAL') {
      this.tradeCritsLanded = 0;
    }

    // Jump Control: Reactive Jump Reset, Safe Crit Spam / Uppercut / P-Crit, Falling Sprint Hit, or Long Chase Lunge (> 4.6 blocks)
    if (this.jumpResetTicks > 0) {
      this.jumpResetTicks -= 1;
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
      reachDist <= 3.30 &&
      (reachDist >= 1.75 || ctx.targetEatingOrUsing || ctx.targetInCobweb || ctx.targetFacingAway)
    ) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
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
      (ctx.cooldownProgress >= optimalCritJumpProgress || (this.doubleCritReady && ctx.cooldownProgress >= Math.max(0.26, optimalCritJumpProgress - 0.05))) &&
      reachDist <= (ctx.useLungeDCrit ? 3.25 : 2.98)
    ) {
      if (ctx.useHopCrit && !this.hopWaitingJump && reachDist > 2.35) {
        this.hopWaitingJump = true;
        this.hopPhaseUntil = ctx.now + 25;
        this.hopMomentumUntil = ctx.now + 700;
        this.bot.setControlState('jump', false);
      } else {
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

    // Clear tap timers early enough for >= 140ms uninterrupted W+Sprint ramp BEFORE 0.91 Sprint Hits!
    const fastClearThreshold = 0.68;
    if (reachDist >= 3.04 || ctx.cooldownProgress >= fastClearThreshold || ctx.targetRetreating || ctx.targetFacingAway) {
      this.sTapUntil = 0;
    }
    if (reachDist >= 3.25 || ctx.cooldownProgress >= fastClearThreshold || ctx.targetActivelyRunning) {
      this.wTapUntil = 0;
    }
    if (ctx.cooldownProgress >= fastClearThreshold) {
      this.sprintResetUntil = 0;
    }

    const inTurnback = ctx.now < this.turnbackUntil;
    const inSHoldDeflect = ctx.now < this.sHoldDeflectUntil && reachDist <= 3.20;
    const inThreeBlocker = ctx.now < this.threeBlockerUntil && reachDist > MAX_ATTACK_REACH && reachDist <= 3.35;
    const inThreeBlockerStepBack = inThreeBlocker && reachDist <= 3.04;
    const inDelayedSprintPause =
      ctx.delaySprintHit &&
      ctx.now < this.delayedSprintHitUntil &&
      reachDist < 2.65 &&
      !ctx.targetRetreating;

    const readyForSprintStrike =
      !wantsCritMode &&
      !inDelayedSprintPause &&
      (ctx.botOnGround || ctx.useFallingSprintHit) &&
      ctx.cooldownProgress >= FAST_SPRINT_THRESHOLD &&
      reachDist <= 3.08 &&
      !inThreeBlocker &&
      !inSHoldDeflect &&
      !(ctx.allowHitSelect && ctx.now < this.hitSelectUntil);

    const inSTap =
      !ctx.inJumpResetArc &&
      !readyForSprintStrike &&
      this.hasTechnique('sTap') &&
      (ctx.now < this.sTapUntil || (ctx.useSTapDeflect && reachDist <= 2.08) || (ctx.useBacksweep && reachDist <= 2.20)) &&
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

    // Drop sprint in mid-air ONLY when in crit mode OR clearly high enough to land a 1.5x crit (fallingTicks >= 2, enemy on cooldown)
    const safeFreeCrit = Boolean(
      ctx.enemyOnCooldown ||
      !ctx.targetAimingAtMe ||
      (this.consecutiveHitsLanded >= 2 && !ctx.recentlyHit)
    );
    const commitExistingCritFall =
      !this.isSprinting &&
      this.fallingTicks >= 2 &&
      ctx.botVelY <= -0.14 &&
      ctx.cooldownProgress >= 0.78 &&
      reachDist <= 3.15;
    const freeFallingCritWindow =
      !ctx.botOnGround &&
      safeFreeCrit &&
      this.fallingTicks >= 2 &&
      ctx.botVelY <= -0.12 &&
      ctx.cooldownProgress >= 0.78 &&
      reachDist <= 3.45;
    const dropSprintForCrit =
      !ctx.useFallingSprintHit &&
      !ctx.deflectArmed &&
      !ctx.botOnGround &&
      reachDist <= 3.55 &&
      (commitExistingCritFall ||
        freeFallingCritWindow ||
        (wantsCritMode &&
          (ctx.isFallingForCrit || this.fallingTicks >= 1 || ctx.botVelY < 0.06 || ctx.cooldownProgress >= 0.72)));

    // Cooldown-synced 3-block combo edge surfing:
    // Mid-combo (>=1 hit landed): carve back if chest-close (< 2.42) so we hold 2.55-2.90 3-block combos!
    // Neutral / recovering (0 hits landed): hold outside 2.85 off-cooldown so enemy cannot steal first hit!
    const midComboNow = this.consecutiveHitsLanded >= 1 && !ctx.recentlyHit;
    const preHitStepBack =
      !canJumpCritNow &&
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
      (midComboNow
        ? (ctx.cooldownProgress < 0.54 && reachDist < 2.42)
        : ((ctx.cooldownProgress < 0.64 && reachDist < 3.08 && ctx.targetApproaching && ctx.enemyReadyToSwing) ||
          (ctx.cooldownProgress < 0.56 && reachDist < 2.85) ||
          (ctx.cooldownProgress < 0.66 && reachDist < 2.28)));

    const preHitPauseForward =
      !canJumpCritNow &&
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
      (midComboNow
        ? (ctx.cooldownProgress < 0.58 && reachDist < 2.74)
        : ((ctx.cooldownProgress < 0.60 && reachDist < 3.12) ||
          (ctx.cooldownProgress < 0.66 && reachDist < 2.68)));

    // If knocked into the air off-cooldown inside opponent reach, hold S cleanly instead of diving chest-to-chest!
    const airSpacingStepBack =
      !ctx.botOnGround &&
      !ctx.inJumpResetArc &&
      !ctx.useCritChase &&
      !ctx.useFallingSprintHit &&
      !wantsCritMode &&
      !ctx.targetRetreating &&
      !ctx.targetFacingAway &&
      ctx.cooldownProgress < 0.64 &&
      reachDist < 2.65;

    if (ctx.distance >= STAP_TOO_FAR_DISTANCE) {
      this.sTapUntil = 0;
      this.wTapUntil = 0;
      this.sprintResetUntil = 0;
      this.sHoldDeflectUntil = 0;
      this.threeBlockerUntil = 0;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask);
    } else if (inTurnback) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask);
    } else if (inSHoldDeflect || inSTap || inThreeBlockerStepBack || preHitStepBack || airSpacingStepBack) {
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
    } else if (inThreeBlocker || inWTap || inDelayedSprintPause || preHitPauseForward) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
    } else if (inSprintReset || inHopPause) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(false);
    } else {
      // Pure Straight-Line W + Sprint Momentum!
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask && !dropSprintForCrit);
    }

    const suppressStrafeForMomentum =
      !ctx.crowd?.isOutnumbered &&
      (ctx.useThreeBlocker ||
        inThreeBlocker ||
        ctx.useLunge ||
        ctx.useDoubleJump ||
        ctx.useCritChase ||
        ctx.inJumpResetArc ||
        ctx.deflectArmed ||
        ctx.cooldownProgress >= 0.70 ||
        reachDist > 1.82);

    if (!suppressStrafeForMomentum && (ctx.useStrafe || (ctx.crowd?.isOutnumbered && ctx.crowd.escapeVector))) {
      this.updateStrafe(ctx);
    } else {
      this.clearStrafe();
    }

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

    if (ctx.swordState === 'SPACING_RESET' || ctx.swordState === 'FLYOUT_EXIT') {
      return false;
    }

    // Delayed Sprint Hit: hold grounded sprint hit briefly (~75ms) to bait an enemy jump reset!
    if (ctx.delaySprintHit && ctx.now < this.delayedSprintHitUntil && reach < 2.65 && !ctx.targetRetreating) {
      this.logDebugHold('delayed_sprint_hit', ctx);
      return false;
    }

    // Golden Rule of Knockback: never grounded sprint-hit an airborne target right before they land; wait 1-2 ticks for rising/ground KB!
    if (ctx.goldenRuleHoldSprintHit && ctx.botOnGround && !ctx.isFallingForCrit) {
      this.logDebugHold('golden_rule_kb', ctx);
      return false;
    }

    const hurtClear = typeof ctx.hurtClear === 'boolean' ? ctx.hurtClear : this.getTargetHurtTimeRemaining() === 0;

    // ZERO Weak Hits: NEVER swing below FAST_SPRINT_THRESHOLD (0.91 > 0.90F MC full Sprint KB / Crit threshold)!
    if (ctx.cooldownProgress < FAST_SPRINT_THRESHOLD || !hurtClear) return false;

    // Tactical Fast Sprint Hit (>= 91% charge + full Sprint KB): steals trades, interrupts eating, catches escapers, finishes low HP!
    const allowTacticalFastSprint = Boolean(
      reach <= MAX_ATTACK_REACH &&
      (ctx.botOnGround || ctx.useFallingSprintHit) &&
      (ctx.useFastSprintInterrupt ||
        ctx.allowEarlyEscaperPickHit ||
        ctx.usePickHit ||
        ctx.useFollowupSweep ||
        ctx.useSidesweep ||
        ctx.useBacksweep ||
        ctx.useFallingSprintHit)
    );
    if (allowTacticalFastSprint) {
      if (ctx.allowEarlyEscaperPickHit) this.lastPickHitAt = ctx.now;
      return true;
    }

    const wantsTimedCrit =
      !ctx.useFallingSprintHit &&
      !ctx.stayGroundedForTrade &&
      (ctx.useAgroCritSpam ||
        ctx.mode === 'crit' ||
        ctx.mode === 'doubleCrit' ||
        ctx.useLungeDCrit ||
        ctx.useHopCrit ||
        ctx.usePCrit ||
        ctx.useUppercut);

    // Never swing mid-jump while rising or before Tick 8 falling crit threshold when executing a crit mode
    if (wantsTimedCrit || (ctx.isFallingForCrit && !this.isSprinting)) {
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
          ctx.fastSprintReady;
        if (!allowRunnerSnipe) {
          return false;
        }
      }
      if (ctx.inJumpResetArc && ctx.isFallingForCrit) {
        return ctx.critCooldownReady;
      }
      if (ctx.preferFullChargeBurst && !ctx.useAgroCritSpam && !ctx.useCritSpam && !ctx.targetActivelyRunning && !ctx.useCritChase && reach <= 2.55) {
        if (!ctx.burstCooldownReady) return false;
      } else if (!ctx.critCooldownReady) {
        return false;
      }
      return true;
    }

    // Immediate knockback-tick Deflection: full Sprint Hit (>= 0.91) as soon as cooldown clears > 0.90F!
    const allowAirDeflect = Boolean(
      ctx.deflectArmed &&
      !ctx.isFallingForCrit &&
      ctx.fastSprintReady &&
      reach <= MAX_ATTACK_REACH
    );
    if (allowAirDeflect) {
      return true;
    }

    // Fire an urgent 0.62-KB Sprint Counter-Hit when rising OR when opponent has cooldown ready;
    // hold air_wait_crit near apex/descent when enemy is safely on cooldown or we're already mid-combo!
    const safeFreeCritWait = Boolean(
      ctx.enemyOnCooldown ||
      !ctx.targetAimingAtMe ||
      this.consecutiveHitsLanded >= 1
    );
    const allowAirSprintCombo = Boolean(
      !ctx.botOnGround &&
      !wantsTimedCrit &&
      (!ctx.inJumpResetArc || !ctx.isFallingForCrit) &&
      (ctx.botVelY >= 0.02 || !safeFreeCritWait || ctx.inJumpResetArc) &&
      ctx.fastSprintReady &&
      reach <= MAX_ATTACK_REACH
    );

    if (!ctx.botOnGround && !ctx.useFallingSprintHit && !allowAirSprintCombo) {
      this.logDebugHold('air_wait_crit', ctx);
      return false;
    }

    const heldCategory = this.getWeaponStats(this.bot.heldItem?.name).category;
    const canFastSprintSword = Boolean(
      !wantsTimedCrit &&
      heldCategory === 'sword' &&
      ctx.preferFastAttack &&
      ctx.fastSprintReady &&
      ctx.botOnGround
    );
    const groundedReady = ctx.preferFullChargeBurst ? ctx.burstCooldownReady : ctx.cooldownReady;
    if (!groundedReady && !canFastSprintSword) return false;

    if (ctx.allowHitSelect && ctx.now < this.hitSelectUntil) return false;

    return true;
  }

  async tryAttack(ctx) {
    if (!this.inCombat || this.isAttacking || this.isBreakingShield || ctx.isBusy) return;
    if (!ctx.targetEntity || !ctx.botPos) return;
    if (!this.shouldSwingNow(ctx)) return;

    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;

    // Zero-Whiff Hitbox Alignment Guard:
    if (this.humanAim.enabled && this.aimInitialized) {
      const hitboxHalfAngle = Math.atan2(0.42, Math.max(0.6, reach));
      const hitboxCone = Math.max(0.28, hitboxHalfAngle + 0.12);
      if (this.aimErrorYaw > hitboxCone + 0.12 || this.aimErrorPitch > 0.45) {
        this.logDebugHold('aim_aligning', ctx);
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
        ctx.useHopCrit ||
        ctx.usePCrit ||
        ctx.useUppercut);

    const isCritStrike = !ctx.useFallingSprintHit && !ctx.deflectArmed && !ctx.botOnGround && ctx.isFallingForCrit && (wantsTimedCrit || !this.isSprinting);
    const isShieldDisableSwap =
      ctx.targetShielding && !ctx.shieldDisabled && this.hasTechnique('attributeSwap') && this.findAttributeSwapSlot(ctx) !== -1;

    // Strict Invariant 1 (Critical Hit): Sprint MUST have stopped >= 45ms ago (on an earlier tick)
    // and fallingTicks >= 3 / fallDistanceEst >= 0.30 so server registers 1.5x crit!
    if (isCritStrike) {
      if (
        this.isSprinting ||
        this.bot.controlState?.sprint ||
        ctx.now - this.sprintStoppedAt < 45
      ) {
        this.setSprintState(false);
        this.logDebugHold('crit_sprint_stop_guard', ctx);
        return;
      }
    } else if (!isShieldDisableSwap) {
      // Strict Invariant 2 (Sprint Hit): Every non-crit attack MUST have forward + sprint active >= 45ms!
      const allowAirSprintCounter = ctx.deflectArmed || !wantsTimedCrit;
      if (!ctx.botOnGround && !ctx.useFallingSprintHit && !allowAirSprintCounter) {
        return;
      }
      if (
        !this.isSprinting ||
        !this.bot.controlState?.sprint ||
        !this.bot.controlState?.forward ||
        this.bot.controlState?.back ||
        ctx.now - this.sprintStartedAt < 45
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

      this.lastAttackAt = Date.now();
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
      } finally {
        if (swappedSlot !== -1 && originalQuickBarSlot !== -1) {
          this.bot.setQuickBarSlot(originalQuickBarSlot);
          this.lastSwapResetAt = Date.now();
          swappedSlot = -1;
        }
      }
      if (attackRes && typeof attackRes.then === 'function') {
        await attackRes;
      }

      if (didShieldBreakSwap) {
        this.ai.markTargetShieldDisabled(5000);
        this.lastSwapResetAt = Date.now();
      }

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
      this.ai.recordTradeOutcome(true, ctx.actionTag, wasCritHit);

      if (wasCritHit) {
        this.critsSinceSprintHit += 1;
        this.dCritChainCount += 1;
        this.sprintHitsSinceCrit = 0;
        this.lastCritAt = this.lastHitLandedOnTarget;
        if (ctx.inJumpResetArc || ctx.swordState === 'TRADE_EXCHANGE') {
          this.tradeCritsLanded += 1;
        }
      } else {
        this.sprintHitsSinceCrit += 1;
        this.critsSinceSprintHit = 0;
        this.dCritChainCount = 0;
      }

      const hitLabel = didShieldBreakSwap
        ? 'SHIELD BREAK'
        : wasCritHit
          ? (ctx.inJumpResetArc ? 'PUNISH CRIT x1.5' : 'CRIT x1.5')
          : (ctx.useFastSprintInterrupt || ctx.usePickHit || ctx.allowEarlyEscaperPickHit ? 'FAST SPRINT HIT' : 'SPRINT HIT');
      const hpStr = typeof ctx.effectiveTargetHp === 'number' ? ctx.effectiveTargetHp.toFixed(1) : '?';
      this.debugLog(
        'HIT',
        `${hitLabel} | state=${ctx.swordState} tag=${ctx.actionTag} dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) cd=${Math.round(ctx.cooldownProgress * 100)}% sprMs=${ctx.sprintRampMs} fall=${ctx.fallDistanceEst.toFixed(2)} streak=${this.consecutiveHitsLanded} tc=${this.tradeCritsLanded} tgtHp=${hpStr}`
      );

      if (this.bot.targetSystem) {
        this.bot.targetSystem.recordHitDealt(this.targetUsername, wasCritHit ? 9 : 6);
      }

      if (wasCritHit && this.hasTechnique('doubleCrit') && (ctx.useAgroCritSpam || this.dCritChainCount < 3)) {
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

      if (
        this.hasTechnique('offhandShield') &&
        ctx.hasOffHandShield &&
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
    if (ctx.isBusy || !ctx.targetEntity || reach > 3.15) return;
    if (!ctx.targetShielding || ctx.shieldDisabled || this.bot.isUsingHeldItem) return;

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
      if (this.inCombat && this.target && this.bot.entity.position.distanceTo(this.target.position) <= 3.3) {
        await this.bot.lookAt(this.target.position.offset(0, 1.35, 0), true);
        await this.bot.waitForTicks(2);
        this.bot.attack(this.target);
        this.lastAttackAt = Date.now();
        this.ai.markTargetShieldDisabled(5000);
      }

      if (!this.bot.isEating) {
        await this.bot.waitForTicks(1);
        await this.bot.utils?.equipWeapon(true);
        this.lastSwapResetAt = Date.now();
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
    this.logDebugTick(ctx);
  }
}

function loadCombatPlugin(bot) {
  bot.combat = new Combat(bot);
}

module.exports = loadCombatPlugin;
module.exports.Combat = Combat;
module.exports.WEAPON_TABLE = WEAPON_TABLE;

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
const MAX_ATTACK_REACH = 2.98;
const FALLING_CRIT_VEL_Y = -0.18;      // Guarantees Tick 8+ (-0.2277) so server fallDistance >= 0.228 (> 0.2) before crit packet arrives
const COOLDOWN_THRESHOLD = 0.99;       // >= 99% (12-13 server ticks on 625ms sword) prevents timer-catchup weak hits
const CRIT_COOLDOWN_THRESHOLD = 0.99;  // >= 99% guarantees server attackStrengthScale === 1.0 for every crit
const BURST_COOLDOWN_THRESHOLD = 1.0;  // Full 100% quadratic charge (0.2 + 0.8 * c^2) for max burst crits
const FAST_ATTACK_THRESHOLD = 0.98;    // Fast sword sprint hits (>= 12 full ticks = 612.5ms+, zero weak hits)
const PICK_HIT_THRESHOLD = 0.99;
const WEAK_HIT_THRESHOLD = 0.99;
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

    // Sprint & hop momentum tracking
    this.isSprinting = false;
    this.sprintStartedAt = 0;
    this.sprintStoppedAt = 0;
    this.straightLineStartedAt = 0;
    this.hopMomentumUntil = 0;

    // Aggressive technique timers & flags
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
      'weakHit',
      'goldenRuleKB',
      'noSweepHits',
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
    console.log(`[${name}][DEBUG][${category}] ${message}`);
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
    this.isSprinting = false;
    this.sprintStartedAt = 0;
    this.sprintStoppedAt = 0;
    this.straightLineStartedAt = 0;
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
      this.dCritChainCount = 0;
      this.recentTradeBalance = Math.max(-5, this.recentTradeBalance - 1);
      this.doubleCritReady = false;
      this.pCritAvailable = true;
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
      const canJumpReset =
        this.hasTechnique('jumpReset') &&
        now - this.lastJumpResetAt >= 550 &&
        hurtDist >= 1.85 &&
        hurtReach <= 3.10 &&
        this.consecutiveHitsTaken <= 2 &&
        this.bot.entity?.onGround &&
        now >= this.threeBlockerUntil &&
        now >= this.sTapUntil &&
        now >= this.turnbackUntil &&
        !this.bot.isEating &&
        !this.bot.commonsense?.isDoingTask &&
        (this.consecutiveHitsTaken >= 2 || wasTrading || enemyAttackWasCrit || (this.isSprinting && hurtReach <= 2.95));

      if (canJumpReset) {
        // Immediate 1-tick Jump Reset + forward sprint queues jump before next physics tick to cancel KB cleanly!
        this.lastJumpResetAt = now;
        this.jumpResetActiveUntil = now + 260;
        this.jumpResetTicks = 1;
        this.bot.setControlState('back', false);
        this.bot.setControlState('forward', true);
        this.setSprintState(true);
        this.bot.setControlState('jump', true);
        this.hitSelectUntil = cooldownNow < 0.72 ? now + 85 : 0;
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
            this.hitSelectUntil = now + 130;
            if (this.hasTechnique('sTap') && reach < 2.05) {
              this.sTapUntil = Math.max(this.sTapUntil, now + 85);
            }
          }
        }
      }

      if (this.hasTechnique('crouchDodge') && (this.ai.opponentStyle === 'crit_spammer' || (this.bot.health ?? 20) <= 10)) {
        this.crouchDodgeUntil = now + 60;
      }
      return;
    }

    if (this.target && entity.id === this.target.id) {
      this.lastTargetHurtAt = now;
      this.consecutiveHitsTaken = 0;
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
    const fastAttackReady = cooldownProgress >= FAST_ATTACK_THRESHOLD && hurtClear;
    const pickHitReady = cooldownProgress >= PICK_HIT_THRESHOLD && hurtClear;
    const weakHitReady = cooldownProgress >= WEAK_HIT_THRESHOLD && hurtClear;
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
      fastAttackReady,
      pickHitReady,
      weakHitReady,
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
      this.delayedSprintHitUntil = 0;
    }

    if (tactics.useSHoldDeflect && this.hasTechnique('sHoldDeflect')) {
      this.sHoldDeflectUntil = now + 90;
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
        tactics.opponentWhiffedRecently ||
        tactics.enemyOnCooldown ||
        reachDist > 2.65)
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

    if (tactics.delaySprintHit && now > this.delayedSprintHitUntil && now - this.lastDelayedSprintArmAt > 650) {
      this.delayedSprintHitUntil = now + 70;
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
    const settleFactor = ctx.cooldownProgress >= 0.85 ? 0.35 : 1.0;

    const eyeHeight = this.bot.entity.eyeHeight ?? (this.bot.controlState?.sneak ? 1.27 : 1.62);

    // Lock aim smoothly onto center of Opponent's upper hitbox, clamping height into reachable
    // torso band on popped airborne combo targets so the swing raycast lands dead-on <= 2.98 AABB!
    let aimHeight = 1.36 + Math.sin(this.aimNoisePhase * 0.43) * 0.045 * settleFactor;
    if (!ctx.botOnGround && ctx.isFallingForCrit) aimHeight = 1.42;
    else if (ctx.targetRising) aimHeight += 0.12;
    if (ctx.useCrouchDodge || this.bot.controlState?.sneak || ctx.inJumpResetArc || this.jumpResetTicks > 0) {
      aimHeight -= 0.14;
    } else if ((ctx.reachDist ?? ctx.distance) < 1.85) {
      aimHeight -= 0.06;
    }
    const yOffset = ctx.targetPos.y - ctx.botPos.y;
    if (yOffset > 0.30) {
      const eyeRelativeY = clamp(eyeHeight - yOffset, 0.35, 1.38);
      aimHeight = clamp(Math.min(aimHeight, eyeRelativeY + 0.18), 0.35, 1.48);
    }

    const leadDamp = lateralAccel > 0.20 ? 0.35 : 1.0;
    const leadScale = (ctx.targetRetreating ? 0.80 : 0.52) * leadDamp;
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

    // Subtle organic mouse tremor / hand micro-drift (never large enough to miss center hitbox)
    const handSwayYaw =
      (Math.sin(this.aimNoisePhase * 0.79) * 0.014 + Math.cos(this.aimNoisePhase * 1.41) * 0.009) *
      settleFactor *
      (1 + missScale * 0.6);
    const handSwayPitch =
      (Math.cos(this.aimNoisePhase * 0.67) * 0.011 + Math.sin(this.aimNoisePhase * 1.23) * 0.007) *
      settleFactor *
      (1 + missScale * 0.6);

    // Only apply turnback yaw cut when NOT ready to swing so we never whiff a swing!
    const turnbackActive = ctx.now < this.turnbackUntil && !ctx.cooldownReady;
    const turnbackOffset = turnbackActive ? this.turnbackSide * 0.45 : 0;
    const targetYaw = normalizeAngle(idealYaw + turnbackOffset + handSwayYaw);
    const targetPitch = clamp(idealPitch + handSwayPitch, -1.45, 1.45);

    const errYaw = normalizeAngle(targetYaw - this.aimYaw);
    const errPitch = targetPitch - this.aimPitch;
    const absErr = Math.abs(errYaw);

    // Humanoid Fitts'-law flick profile: faster sweep on wide turns, smooth deceleration & settle near target
    let stiffnessYaw = 0.56;
    let dampingYaw = 0.28;
    let maxStepYaw = 0.52;

    if (absErr > 0.85) {
      stiffnessYaw = 0.46;
      dampingYaw = 0.34;
      maxStepYaw = 0.68;
    } else if (absErr > 0.24) {
      stiffnessYaw = 0.52;
      dampingYaw = 0.30;
      maxStepYaw = 0.58;
    } else if (ctx.cooldownProgress >= 0.88) {
      // Final pre-swing micro-lock like a player centering crosshair onto torso
      stiffnessYaw = 0.66;
      dampingYaw = 0.20;
      maxStepYaw = 0.42;
    }

    const stiffnessPitch = 0.48;
    const dampingPitch = 0.30;
    const maxStepPitch = 0.40;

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
      this.strafeUntil = ctx.now + 190;
      this.bot.setControlState('left', this.strafeDirection === 'left');
      this.bot.setControlState('right', this.strafeDirection === 'right');
      return;
    }

    // Brief cooldown between close-range micro-strafes so the bot stays primarily straight-line
    if (!ctx.flankerClose && ctx.mode !== 'shieldBreak' && ctx.now < this.strafePauseUntil) {
      this.bot.setControlState('left', false);
      this.bot.setControlState('right', false);
      return;
    }

    const burstMs = ctx.useSidesweep || ctx.useDCritBackStab ? 135 : 120;

    if (ctx.flankerClose) {
      if (ctx.now >= this.strafeUntil || !this.strafeDirection) {
        this.strafeDirection = this.strafeDirection === 'left' ? 'right' : 'left';
        this.strafeUntil = ctx.now + 240;
      }
    } else if (ctx.mode === 'shieldBreak') {
      if (!this.strafeDirection || ctx.now >= this.strafeUntil) {
        this.strafeDirection = this.strafeDirection || (this.botIndex % 2 === 0 ? 'left' : 'right');
        this.strafeUntil = ctx.now + 200;
      }
    } else if (!this.strafeDirection || ctx.now >= this.strafeUntil) {
      if (this.strafeUntil > 0 && ctx.now >= this.strafeUntil) {
        // Finished micro-strafe burst -> yield back to straight-line for 380ms
        this.strafeUntil = 0;
        this.strafePauseUntil = ctx.now + 380;
        this.bot.setControlState('left', false);
        this.bot.setControlState('right', false);
        return;
      }
      this.strafeDirection = (this.lastDeflectAt > 0 && this.strafeDirection === 'left') ? 'right' : (this.botIndex % 2 === 0 ? 'left' : 'right');
      this.strafeUntil = ctx.now + burstMs;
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
   * Crisp 1-2 tick KB Sprint Reset Selector tuned for Kylaz-style 3-block combos -> crit chains.
   */
  schedulePostHitTap(ctx) {
    if (
      ctx.useAgroCritSpam ||
      ctx.useCritChase ||
      ctx.useSprintCrit ||
      ctx.useSprintSweep ||
      ctx.useDCritBackStab ||
      ctx.useFallingSprintHit ||
      ctx.useNoKBCrit
    ) {
      return;
    }

    const ping = this.bot.players[this.targetUsername]?.ping || 0;
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;
    const pingOffset = ping < 50 ? 0 : ping < 100 ? 12 : ping < 200 ? 22 : 34;

    if (
      ctx.opponentStyle !== 'scritter' &&
      this.hasTechnique('sTap') &&
      (ctx.opponentJumpResetDetected ||
        reach < 1.95 ||
        (ctx.preferSTapReset && reach <= 2.70 && !ctx.targetRetreating) ||
        (this.consecutiveHitsLanded >= 1 && reach <= 2.35 && !ctx.targetRetreating))
    ) {
      const sDuration = ctx.swordState === 'COMBO_HOLD'
        ? (reach < 1.95 ? 75 : 65) + Math.min(20, pingOffset)
        : Math.min(130, (reach <= 1.75 ? 115 : 90) + pingOffset);
      this.sTapUntil = ctx.now + sDuration;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
      this.debugLog('RESET', `S-TAP ${sDuration}ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    if (ctx.sprintResetStyle === 'pausingWTap' && this.hasTechnique('pausingWTap') && reach <= 2.65) {
      const wDuration = Math.min(115, 78 + pingOffset);
      this.wTapUntil = ctx.now + wDuration;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.debugLog('RESET', `PAUSING W-TAP ${wDuration}ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
      return;
    }

    if (this.hasTechnique('wTap')) {
      // Crisp 1-2 tick sprint reset (58-75ms) keeps forward momentum & stays tight in 3-block reach!
      const wDuration = ctx.swordState === 'COMBO_HOLD'
        ? Math.min(95, 58 + Math.min(20, pingOffset))
        : Math.min(110, 68 + pingOffset);
      this.wTapUntil = ctx.now + wDuration;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.debugLog('RESET', `W-TAP ${wDuration}ms | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) state=${ctx.swordState}`);
    }
  }

  updateMovement(ctx) {
    if (!this.following || !this.inCombat || ctx.isEating || !ctx.botPos) {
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

    const readyForOptimalLunge =
      !ctx.isStrafing &&
      ctx.straightLineMs >= 110 &&
      ctx.sprintRampMs >= 110;

    const weaponCooldownMs = this.getHeldWeaponCooldown();
    const optimalCritJumpProgress = clamp((weaponCooldownMs - 420) / weaponCooldownMs, 0.34, 0.76);

    const wantsCritMode =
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
      ctx.groundedTicks >= 3;

    const canJumpCritNow =
      wantsCritMode &&
      groundedCritRecoveryOk &&
      (ctx.useAgroCritSpam || ctx.now >= this.offBeatCritUntil) &&
      (ctx.useAgroCritSpam ||
        ctx.safeToJumpCrit ||
        ctx.useLungeDCrit ||
        ctx.useNoKBCrit ||
        ctx.usePCrit ||
        ctx.useUppercut ||
        ctx.useDCritBackStab ||
        ctx.mode === 'crit' ||
        ctx.mode === 'doubleCrit' ||
        this.doubleCritReady);

    if (ctx.swordState === 'ENGAGE_NEUTRAL') {
      this.tradeCritsLanded = 0;
    }

    const reachDist = Number.isFinite(ctx.reachDist) ? ctx.reachDist : ctx.distance;

    // STATE 1 (SPACING_RESET) & STATE 4 (FLYOUT_EXIT): Hold S cleanly (+ optional SPACE right before incoming hit on FLYOUT_EXIT)
    if (ctx.swordState === 'SPACING_RESET' || ctx.swordState === 'FLYOUT_EXIT') {
      this.clearStrafe();
      const flyoutSpace =
        ctx.swordState === 'FLYOUT_EXIT' &&
        ctx.botOnGround &&
        reachDist <= 3.05 &&
        ctx.targetAimingAtMe &&
        ctx.enemyCooldownProgress >= 0.85 &&
        ctx.now - this.lastJumpResetAt >= 650;
      if (flyoutSpace) {
        this.lastJumpResetAt = ctx.now;
        this.bot.setControlState('jump', true);
      } else {
        this.bot.setControlState('jump', false);
      }
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
      this.straightLineStartedAt = 0;
      return;
    }

    if (this.jumpResetTicks > 0) {
      this.jumpResetTicks -= 1;
      this.bot.setControlState('jump', true);
    } else if (
      // STATE 3 (TRADE_EXCHANGE): Proactive Jump Reset when incoming hit predicted (Enemy cooldown >= 85%, reach <= 3.05, holding W)
      ctx.swordState === 'TRADE_EXCHANGE' &&
      ctx.botOnGround &&
      reachDist <= 3.05 &&
      ctx.targetAimingAtMe &&
      ctx.enemyCooldownProgress >= 0.85 &&
      ctx.now - this.lastJumpResetAt >= 650 &&
      !ctx.doingTask
    ) {
      this.lastJumpResetAt = ctx.now;
      this.jumpResetActiveUntil = ctx.now + 260;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(true);
      this.bot.setControlState('jump', true);
    } else if (
      ctx.useCritChase &&
      ctx.botOnGround &&
      ctx.cooldownProgress >= Math.min(0.32, optimalCritJumpProgress) &&
      reachDist <= 4.10
    ) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.useAgroCritSpam &&
      ctx.botOnGround &&
      ctx.cooldownProgress >= optimalCritJumpProgress &&
      reachDist <= 3.30
    ) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (
      // Condition C (ENGAGE_NEUTRAL Falling Knockback entry): Jump from ~4.4+ blocks so descending when entering 3.0 reach
      ctx.swordState === 'ENGAGE_NEUTRAL' &&
      ctx.useFallingCritEntry &&
      ctx.botOnGround &&
      readyForOptimalLunge &&
      ctx.distance >= 4.25 &&
      ctx.distance <= 5.6 &&
      !ctx.doingTask
    ) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.botOnGround &&
      this.doubleJumpAt > 0 &&
      ctx.now >= this.doubleJumpAt &&
      ctx.distance > 3.8 &&
      ctx.distance <= 5.5
    ) {
      this.doubleJumpAt = 0;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.useUppercut &&
      ctx.botOnGround &&
      ctx.targetRising &&
      reachDist <= 2.95 &&
      ctx.cooldownProgress >= Math.max(0.38, optimalCritJumpProgress)
    ) {
      this.bot.setControlState('jump', true);
    } else if (
      ctx.usePCrit &&
      ctx.botOnGround &&
      reachDist <= 2.85 &&
      ctx.cooldownProgress >= Math.max(0.38, optimalCritJumpProgress)
    ) {
      this.bot.setControlState('jump', true);
    } else if (
      canJumpCritNow &&
      ctx.botOnGround &&
      (ctx.cooldownProgress >= optimalCritJumpProgress || (this.doubleCritReady && ctx.cooldownProgress >= Math.max(0.32, optimalCritJumpProgress - 0.04))) &&
      reachDist <= (ctx.useLungeDCrit ? 3.25 : 2.98)
    ) {
      if (ctx.useHopCrit && !this.hopWaitingJump && reachDist > 2.20) {
        this.hopWaitingJump = true;
        this.hopPhaseUntil = ctx.now + 45;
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
      ctx.distance > 4.25 &&
      !ctx.doingTask
    ) {
      this.bot.setControlState('jump', true);
    } else {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', false);
    }

    const inTurnback = ctx.now < this.turnbackUntil;
    const inSHoldDeflect = ctx.now < this.sHoldDeflectUntil && reachDist <= 2.75;
    const inThreeBlocker = ctx.now < this.threeBlockerUntil && reachDist > MAX_ATTACK_REACH && reachDist <= 3.45;
    const inThreeBlockerStepBack = inThreeBlocker && reachDist <= 3.04;
    const isPassThroughDoubleCrit =
      ctx.useLungeDCrit ||
      ctx.useDCritBackStab ||
      (ctx.mode === 'doubleCrit' && reachDist <= 1.85);

    const readyForSprintStrike =
      !wantsCritMode &&
      (ctx.botOnGround || ctx.useFallingSprintHit) &&
      ctx.cooldownProgress >= 0.85 &&
      reachDist <= 3.08 &&
      !inThreeBlocker &&
      !inSHoldDeflect &&
      ctx.now >= this.delayedSprintHitUntil &&
      !(ctx.allowHitSelect && ctx.now < this.hitSelectUntil) &&
      !(ctx.holdForRisingKB && ctx.now < this.risingKBHoldUntil);

    const inSTap =
      !ctx.inJumpResetArc &&
      !readyForSprintStrike &&
      ctx.opponentStyle !== 'scritter' &&
      !isPassThroughDoubleCrit &&
      !ctx.useCritChase &&
      this.hasTechnique('sTap') &&
      (ctx.now < this.sTapUntil || (ctx.useSTapDeflect && reachDist <= 2.05) || (ctx.useBacksweep && reachDist <= 2.25)) &&
      ctx.distance < STAP_MAX_DISTANCE;

    const closeSpacingFloor = wantsCritMode ? 1.50 : 1.92;
    const inTooCloseSTap =
      !ctx.inJumpResetArc &&
      !readyForSprintStrike &&
      ctx.opponentStyle !== 'scritter' &&
      this.hasTechnique('sTap') &&
      reachDist < closeSpacingFloor &&
      !ctx.useNoKBCrit &&
      !ctx.useSidesweep &&
      !ctx.useCritChase &&
      !(ctx.useAgroCritSpam && ctx.targetCornered) &&
      !ctx.targetActivelyRunning &&
      !ctx.targetBackingInCombo &&
      !isPassThroughDoubleCrit &&
      (wantsCritMode || ctx.cooldownProgress < 0.62);

    const inWTap = !ctx.inJumpResetArc && !readyForSprintStrike && ctx.now < this.wTapUntil;
    const inDelayedSprintWait = ctx.now < this.delayedSprintHitUntil;
    const inHopPause = this.hopWaitingJump && ctx.now < this.hopPhaseUntil;

    // During Sprint-Jump Crit Chase / Falling Crit Entry, hold sprint in air until descending toward reach,
    // then drop W/sprint >= 45ms before LMB so 1.5x Punish/Falling Crits ALWAYS register!
    const dropSprintForCrit =
      !ctx.useFallingSprintHit &&
      !ctx.botOnGround &&
      (ctx.inJumpResetArc
        ? (ctx.botVelY < -0.04 || ctx.fallingTicks >= 1 || ctx.cooldownProgress >= 0.72)
        : ctx.useCritChase || ctx.useFallingCritEntry
          ? (reachDist <= 3.15 && (ctx.isFallingForCrit || this.fallingTicks >= 1 || ctx.botVelY < -0.04))
          : (ctx.isFallingForCrit || this.fallingTicks >= 1 || (wantsCritMode && ctx.botVelY < 0.08) || ctx.cooldownProgress >= 0.72));

    const inWReleaseCrit =
      this.hasTechnique('wReleaseCrit') &&
      !ctx.useNoKBCrit &&
      !ctx.usePCrit &&
      !ctx.useSprintCrit &&
      !ctx.useFallingSprintHit &&
      !ctx.useCritChase &&
      !ctx.targetActivelyRunning &&
      !ctx.targetLowHp &&
      !isPassThroughDoubleCrit &&
      (ctx.mode === 'crit' || ctx.mode === 'doubleCrit' || ctx.inJumpResetArc) &&
      !ctx.botOnGround &&
      (reachDist <= 2.05 || ctx.isFallingForCrit || (ctx.inJumpResetArc && ctx.botVelY < -0.04));

    // Tight 3-block combo spacing hold: NEVER stall right after landing KB (first 240ms) or when target moves away!
    const kbWindowFresh = ctx.now - this.lastHitLandedOnTarget < 240;
    const inMaxComboHold =
      !readyForSprintStrike &&
      !wantsCritMode &&
      !ctx.useSidesweep &&
      !isPassThroughDoubleCrit &&
      !kbWindowFresh &&
      !ctx.targetRetreating &&
      (ctx.useInsaneSpacing || ctx.useMaxComboSpacing || (ctx.mode === 'combo' && ctx.botOnGround)) &&
      ctx.cooldownProgress < 0.58 &&
      reachDist < 2.25 &&
      !ctx.targetBackingInCombo &&
      !ctx.targetActivelyRunning;

    if (ctx.distance >= STAP_TOO_FAR_DISTANCE) {
      this.sTapUntil = 0;
      this.sHoldDeflectUntil = 0;
      this.threeBlockerUntil = 0;
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask);
    } else if (inTurnback) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask);
    } else if (inSHoldDeflect || inSTap || inTooCloseSTap || inThreeBlockerStepBack) {
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
    } else if (inThreeBlocker || inHopPause || inWTap || inDelayedSprintWait || inWReleaseCrit || inMaxComboHold) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
    } else if (
      readyForSprintStrike ||
      ctx.useNoKBCrit ||
      ctx.useFallingSprintHit ||
      ctx.useSidesweep ||
      ctx.useLungeDCrit ||
      ctx.useDCritBackStab ||
      ctx.useStraightLine ||
      ctx.aggressiveRush ||
      isPassThroughDoubleCrit ||
      reachDist > (ctx.sweetSpotMax ?? 2.95)
    ) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask && !dropSprintForCrit);
    } else {
      const moveForward = reachDist > (ctx.sweetSpotMin ?? 2.55) || (!wantsCritMode && ctx.cooldownProgress >= 0.85);
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', moveForward);
      this.setSprintState(!ctx.doingTask && moveForward && !dropSprintForCrit);
    }

    const suppressStrafeForMomentum =
      !ctx.crowd?.isOutnumbered &&
      !ctx.flankerClose &&
      (ctx.useThreeBlocker ||
        inThreeBlocker ||
        ctx.actionTag === 'three_blocker' ||
        ctx.actionTag === 'crit_deflection' ||
        ctx.useLunge ||
        ctx.useDoubleJump ||
        ctx.useCritChase ||
        ctx.inJumpResetArc ||
        (ctx.useLungeDCrit && !ctx.useDCritBackStab) ||
        ctx.cooldownProgress >= 0.80 ||
        (ctx.swordState === 'COMBO_HOLD' && !ctx.useDCritBackStab && reachDist > 1.85) ||
        reachDist > 2.05);

    if (!suppressStrafeForMomentum && (ctx.useStrafe || inTurnback || (ctx.crowd?.isOutnumbered && ctx.crowd.escapeVector))) {
      this.updateStrafe(ctx);
    } else {
      this.clearStrafe();
    }

    // Keep straightLineStartedAt accurately synchronized with post-movement controls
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

    const hurtClear = typeof ctx.hurtClear === 'boolean' ? ctx.hurtClear : this.getTargetHurtTimeRemaining() === 0;

    // Intentional Early Pick Hit ONLY to catch an S-holder trying to escape our combo (<85% cooldown allowed, >= 0.72)
    const allowEscaperPickHit = Boolean(
      ctx.allowEarlyEscaperPickHit &&
      ctx.botOnGround &&
      reach <= MAX_ATTACK_REACH &&
      ctx.cooldownProgress >= 0.72 &&
      ctx.cooldownProgress < 0.85 &&
      hurtClear &&
      ctx.now - this.lastPickHitAt >= 1200
    );
    if (allowEscaperPickHit) {
      this.lastPickHitAt = ctx.now;
      this.debugLog('EVENT', `EARLY PICK HIT (<85%) vs S-holder | dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) cd=${Math.round(ctx.cooldownProgress * 100)}%`);
      return true;
    }

    // Global Cooldown Floor: NEVER click LMB below 85% cooldown on any normal/crit swing!
    if (ctx.cooldownProgress < 0.85) return false;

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

    // Off-beat delay after >=3 predictable crits: pause grounded before finishing setup (never during Agro Crit Spam)
    if (!ctx.useAgroCritSpam && ctx.now < this.offBeatCritUntil && ctx.botOnGround && reach <= 2.85) {
      this.logDebugHold('off_beat_crit', ctx);
      return false;
    }

    // Never swing mid-jump while rising or before Tick 8 falling crit threshold;
    // and never fall back to a grounded non-crit swing when intending a timed crit (except edge-reach runner snipe!)
    if (wantsTimedCrit || ctx.isFallingForCrit) {
      if (!ctx.botOnGround && !ctx.isFallingForCrit) {
        this.logDebugHold('wait_tick8_crit_fall', ctx);
        return false;
      }
      if (ctx.botOnGround) {
        const allowRunnerSnipe =
          (ctx.targetFacingAway || ctx.targetActivelyRunning) &&
          !this.bot.controlState?.jump &&
          reach >= 2.65 &&
          this.isSprinting &&
          this.bot.controlState?.sprint &&
          ctx.cooldownReady;
        if (!allowRunnerSnipe) {
          return false;
        }
      }
      // Punish Crit off Jump Reset: allow >= 90% cooldown when descending below 0 so trade punish lands cleanly!
      if (ctx.inJumpResetArc && ctx.isFallingForCrit) {
        return ctx.cooldownProgress >= 0.90 && hurtClear;
      }
      if (ctx.preferFullChargeBurst && !ctx.targetActivelyRunning && !ctx.useCritChase && reach <= 2.55) {
        if (!ctx.burstCooldownReady) return false;
      } else if (!ctx.critCooldownReady) {
        return false;
      }
      return true;
    }

    // If airborne from a jump/knockup, hold until isFallingForCrit so we crit instead of weak-hitting!
    if (!ctx.botOnGround && !ctx.useFallingSprintHit) {
      this.logDebugHold('air_wait_crit', ctx);
      return false;
    }

    // Split-second KB control ONLY right above the floor (<=55ms) so grounded combo followups don't drop mid-air juggles
    if (
      ctx.holdForRisingKB &&
      ctx.now < this.risingKBHoldUntil &&
      ctx.botOnGround &&
      !ctx.targetOnGround &&
      reach <= 2.75
    ) {
      this.logDebugHold('floor_rising_kb_sync', ctx);
      return false;
    }

    const heldCategory = this.getWeaponStats(this.bot.heldItem?.name).category;
    const canFastSwordAttack = Boolean(
      !wantsTimedCrit &&
      heldCategory === 'sword' &&
      ctx.preferFastAttack &&
      ctx.fastAttackReady &&
      ctx.botOnGround
    );
    const groundedReady = ctx.preferFullChargeBurst ? ctx.burstCooldownReady : ctx.cooldownReady;
    if (!groundedReady && !canFastSwordAttack) return false;

    if (ctx.allowHitSelect && ctx.now < this.hitSelectUntil) return false;

    if (ctx.now < this.delayedSprintHitUntil) return false;

    if (
      this.hasTechnique('goldenRuleKB') &&
      ctx.goldenRuleHoldSprintHit &&
      ctx.botOnGround &&
      reach < 2.15
    ) {
      return false;
    }

    if (this.hasTechnique('uppercut') && (ctx.targetLanding || ctx.targetRising) && reach <= MAX_ATTACK_REACH) {
      return true;
    }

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

    const isCritStrike = !ctx.useFallingSprintHit && !ctx.botOnGround && ctx.isFallingForCrit;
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
      if (!ctx.botOnGround && !ctx.useFallingSprintHit) {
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
          : (ctx.cooldownProgress < 0.85 ? 'PICK HIT' : 'SPRINT HIT');
      const hpStr = typeof ctx.effectiveTargetHp === 'number' ? ctx.effectiveTargetHp.toFixed(1) : '?';
      this.debugLog(
        'HIT',
        `${hitLabel} | state=${ctx.swordState} tag=${ctx.actionTag} dist=${ctx.distance.toFixed(2)}(r=${reach.toFixed(2)}) cd=${Math.round(ctx.cooldownProgress * 100)}% fall=${ctx.fallDistanceEst.toFixed(2)} streak=${this.consecutiveHitsLanded} tc=${this.tradeCritsLanded} tgtHp=${hpStr}`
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

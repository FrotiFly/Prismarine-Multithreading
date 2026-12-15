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
const HURT_TIMER_BUFFER_MS = 20;
const MAX_ATTACK_REACH = 3.0;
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

    // Movement / strafe state
    this.strafeDirection = null;
    this.strafeUntil = 0;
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
    this.strafeDirection = null;
    this.strafeUntil = 0;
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
        now >= this.sTapUntil &&
        now >= this.turnbackUntil &&
        !this.bot.isEating &&
        !this.bot.commonsense?.isDoingTask;

      if (shouldSmartJumpReset) {
        const jrChance =
          wasTrading || enemyAttackWasCrit || (cooldownNow >= 0.45 && hurtDist <= 3.0)
            ? 0.92
            : hurtDist <= 2.85
              ? 0.58
              : 0.28;
        if (Math.random() < jrChance) {
          this.jumpResetTicks = 2;
        }
      }

      if (!this.bot.entity?.onGround || this.jumpResetTicks > 0) {
        this.hitSelectUntil = this.jumpResetTicks > 0 && cooldownNow < 0.82 ? now + 95 : 0;
      } else if (
        this.hasTechnique('hitSelect') &&
        this.ai.opponentStyle !== 'scritter' &&
        this.target?.position &&
        this.bot.entity?.position
      ) {
        const dist = this.bot.entity.position.distanceTo(this.target.position);
        if (dist <= 3.25 && (wasTrading || now - this.lastAttackAt > 220)) {
          this.hitSelectUntil = now + 155;
          if (this.hasTechnique('sTap') && dist < 2.25) {
            this.sTapUntil = Math.max(this.sTapUntil, now + 90);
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
    const distance = botPos && targetPos ? botPos.distanceTo(targetPos) : Infinity;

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
    const sprintRampMs = this.isSprinting ? now - this.sprintStartedAt : 0;

    if (now > this.doubleCritUntil) this.doubleCritReady = false;
    if (now > this.reverseDeflectUntil) this.reverseDeflectWindow = false;

    const baseCtx = {
      now,
      botPos,
      botVelY,
      botOnGround,
      botInWater,
      isFallingForCrit,
      fallDistanceEst: this.fallDistanceEst,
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
      targetUsingNonShield,
      cooldownProgress,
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
      this.risingKBHoldUntil = now + 85;
      this.lastRisingKBHoldAt = now;
    } else if (targetOnGround) {
      this.risingKBHoldUntil = 0;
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
        this.threeBlockerUntil = now + 220;
      }
    }
    if (now < this.threeBlockerUntil && (tactics.opponentWhiffedRecently || tactics.enemyOnCooldown || distance > 3.65 || distance < 2.75)) {
      this.threeBlockerUntil = 0;
    }

    if (now < this.sHoldDeflectUntil && (tactics.opponentWhiffedRecently || tactics.enemyOnCooldown)) {
      this.sHoldDeflectUntil = 0;
    }

    if (tactics.useDoubleJump && this.hasTechnique('doubleJump') && botOnGround && !this.doubleJumpPending) {
      this.doubleJumpPending = true;
    }

    if (tactics.usePrussoHitSelect && this.hasTechnique('prussoHitSelect') && now - this.lastPrussoArmAt > 850) {
      this.prussoHitSelectUntil = now + 100;
      this.lastPrussoArmAt = now;
    }

    if (tactics.delaySprintHit && now > this.delayedSprintHitUntil && now - this.lastAttackAt > 500) {
      this.delayedSprintHitUntil = now + 75;
    }

    return {
      ...baseCtx,
      ...tactics,
    };
  }

  /**
   * High-Precision Zero-Whiff Spring-Damped Aim Controller.
   * Locks cleanly onto opponent center-mass hitbox with velocity lead and zero fake slips.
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

    this.aimNoisePhase += 0.22;

    // Tight center-mass hitbox aim (no drifting off hitbox edge!)
    let aimHeight = 1.32 + Math.sin(this.aimNoisePhase * 0.5) * 0.04;
    if (ctx.targetRising) aimHeight += 0.14;
    else if (ctx.useCrouchDodge || ctx.distance < 1.8) aimHeight -= 0.06;

    const leadDamp = lateralAccel > 0.20 ? 0.35 : 1.0;
    const leadScale = (ctx.targetRetreating ? 0.85 : 0.60) * leadDamp;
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

    if (!this.humanAim.enabled) {
      this.aimYaw = idealYaw;
      this.aimPitch = idealPitch;
      this.aimErrorYaw = 0;
      this.aimErrorPitch = 0;
      this.bot.lookAt(aimPoint, true);
      return;
    }

    // Only apply turnback yaw cut when NOT ready to swing so we never whiff a swing!
    const turnbackActive = ctx.now < this.turnbackUntil && !ctx.cooldownReady;
    const turnbackOffset = turnbackActive ? this.turnbackSide * 0.45 : 0;
    const targetYaw = normalizeAngle(idealYaw + turnbackOffset);
    const targetPitch = idealPitch;

    const errYaw = normalizeAngle(targetYaw - this.aimYaw);
    const errPitch = targetPitch - this.aimPitch;
    const absErr = Math.abs(errYaw);

    let stiffnessYaw = 0.86;
    let dampingYaw = 0.12;
    let maxStepYaw = 0.90;

    if (absErr > 0.85) {
      stiffnessYaw = 0.82;
      dampingYaw = 0.14;
      maxStepYaw = 1.25;
    } else if (absErr > 0.25) {
      stiffnessYaw = 0.85;
      dampingYaw = 0.12;
      maxStepYaw = 1.05;
    }

    const stiffnessPitch = 0.80;
    const dampingPitch = 0.14;
    const maxStepPitch = 0.78;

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
   * Strafe Resistance & Close-Range Angle-Stealing Controller.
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

    const dynamicInterval = Math.round(280 - (ctx.weights?.strafe || 0.5) * 90);

    if (ctx.flankerClose) {
      if (ctx.now >= this.strafeUntil || !this.strafeDirection) {
        this.strafeDirection = this.strafeDirection === 'left' ? 'right' : 'left';
        this.strafeUntil = ctx.now + dynamicInterval + 140;
      }
    } else if (ctx.mode === 'shieldBreak' || ctx.useDCritBackStab) {
      if (!this.strafeDirection || ctx.now >= this.strafeUntil) {
        this.strafeDirection = this.strafeDirection || (this.botIndex % 2 === 0 ? 'left' : 'right');
        this.strafeUntil = ctx.now + dynamicInterval + 80;
      }
    } else if (ctx.useSidesweep || ctx.useFollowupSweep) {
      if (!this.strafeDirection || ctx.now >= this.strafeUntil) {
        this.strafeDirection = this.strafeDirection === 'left' ? 'right' : 'left';
        this.strafeUntil = ctx.now + Math.max(150, dynamicInterval - 40);
      }
    } else if (this.hasTechnique('deflectStrafe') && ctx.now - this.lastDeflectAt > dynamicInterval) {
      this.strafeDirection = this.strafeDirection === 'left' ? 'right' : 'left';
      this.strafeUntil = ctx.now + dynamicInterval;
      this.lastDeflectAt = ctx.now;
    } else if (!this.strafeDirection || ctx.now >= this.strafeUntil) {
      this.strafeDirection = this.strafeDirection === 'left' ? 'right' : 'left';
      this.strafeUntil = ctx.now + dynamicInterval;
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
   * 40% KB Sprint Reset Selector tuned for rapid combo -> crit transitions.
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
    const dist = ctx.distance;
    const pingOffset = ping < 50 ? 0 : ping < 100 ? 15 : ping < 200 ? 28 : 42;

    if (
      ctx.opponentStyle !== 'scritter' &&
      this.hasTechnique('sTap') &&
      (ctx.opponentJumpResetDetected || dist <= 2.25 || (this.consecutiveHitsLanded >= 2 && dist <= 2.40))
    ) {
      const sDuration = Math.min(160, (dist <= 1.85 ? 135 : 110) + pingOffset);
      this.sTapUntil = ctx.now + sDuration;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      this.bot.setControlState('back', true);
      return;
    }

    if (ctx.sprintResetStyle === 'pausingWTap' && this.hasTechnique('pausingWTap') && dist <= 2.68) {
      this.wTapUntil = ctx.now + 110 + pingOffset;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
      return;
    }

    if (this.hasTechnique('wTap')) {
      this.wTapUntil = ctx.now + 78 + pingOffset;
      this.bot.setControlState('forward', false);
      this.setSprintState(false);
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
      ctx.sprintRampMs >= 120 ||
      ctx.now < this.hopMomentumUntil ||
      ctx.distance > 4.3;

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
    const canJumpCritNow =
      wantsCritMode &&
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

    if (this.jumpResetTicks > 0) {
      this.jumpResetTicks -= 1;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.useCritChase &&
      ctx.botOnGround &&
      ctx.cooldownProgress >= Math.min(0.32, optimalCritJumpProgress) &&
      ctx.distance <= 4.35
    ) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.useAgroCritSpam &&
      ctx.botOnGround &&
      ctx.cooldownProgress >= optimalCritJumpProgress &&
      ctx.distance <= 3.55
    ) {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.botOnGround &&
      this.doubleJumpAt > 0 &&
      ctx.now >= this.doubleJumpAt &&
      ctx.distance > 2.8 &&
      ctx.distance <= 5.5
    ) {
      this.doubleJumpAt = 0;
      this.bot.setControlState('jump', true);
    } else if (
      ctx.useUppercut &&
      ctx.botOnGround &&
      ctx.targetRising &&
      ctx.distance <= 3.05 &&
      ctx.cooldownProgress >= Math.max(0.38, optimalCritJumpProgress)
    ) {
      this.bot.setControlState('jump', true);
    } else if (
      ctx.usePCrit &&
      ctx.botOnGround &&
      ctx.distance <= 2.95 &&
      ctx.cooldownProgress >= Math.max(0.38, optimalCritJumpProgress)
    ) {
      this.bot.setControlState('jump', true);
    } else if (
      canJumpCritNow &&
      ctx.botOnGround &&
      (ctx.cooldownProgress >= optimalCritJumpProgress || (this.doubleCritReady && ctx.cooldownProgress >= Math.max(0.32, optimalCritJumpProgress - 0.04))) &&
      ctx.distance <= (ctx.useLungeDCrit ? 3.40 : 3.10)
    ) {
      if (ctx.useHopCrit && !this.hopWaitingJump && ctx.distance > 2.45) {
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
      ctx.distance <= 3.3 &&
      ctx.cooldownProgress >= 0.45
    ) {
      this.bot.setControlState('jump', true);
    } else if (
      (ctx.useLunge || ctx.useDoubleJump) &&
      ctx.botOnGround &&
      readyForOptimalLunge &&
      ctx.distance > 3.1 &&
      !ctx.doingTask
    ) {
      this.bot.setControlState('jump', true);
    } else {
      this.hopWaitingJump = false;
      this.bot.setControlState('jump', false);
    }

    const inTurnback = ctx.now < this.turnbackUntil;
    const inSHoldDeflect = ctx.now < this.sHoldDeflectUntil && ctx.distance <= 2.90;
    const inThreeBlocker = ctx.now < this.threeBlockerUntil && ctx.distance >= 2.80 && ctx.distance <= 3.65;
    const inThreeBlockerStepBack = inThreeBlocker && ctx.distance <= 3.12;
    const isPassThroughDoubleCrit =
      ctx.useLungeDCrit ||
      ctx.useDCritBackStab ||
      (ctx.mode === 'doubleCrit' && ctx.distance <= 1.95);

    const readyForSprintStrike =
      !wantsCritMode &&
      (ctx.botOnGround || ctx.useFallingSprintHit) &&
      ctx.cooldownProgress >= 0.82 &&
      ctx.distance <= 3.18 &&
      !inThreeBlocker &&
      !inSHoldDeflect &&
      ctx.now >= this.delayedSprintHitUntil &&
      !(ctx.allowHitSelect && ctx.now < this.hitSelectUntil) &&
      !(ctx.holdForRisingKB && ctx.now < this.risingKBHoldUntil);

    const inSTap =
      !readyForSprintStrike &&
      ctx.opponentStyle !== 'scritter' &&
      !isPassThroughDoubleCrit &&
      !ctx.useCritChase &&
      this.hasTechnique('sTap') &&
      (ctx.now < this.sTapUntil || (ctx.useSTapDeflect && ctx.distance <= 2.25) || (ctx.useBacksweep && ctx.distance <= 2.45)) &&
      ctx.distance < STAP_MAX_DISTANCE;

    const closeSpacingFloor = wantsCritMode ? 1.65 : 2.30;
    const inTooCloseSTap =
      !readyForSprintStrike &&
      ctx.opponentStyle !== 'scritter' &&
      this.hasTechnique('sTap') &&
      ctx.distance < closeSpacingFloor &&
      !ctx.useNoKBCrit &&
      !ctx.useSidesweep &&
      !ctx.useCritChase &&
      !(ctx.useAgroCritSpam && ctx.targetCornered) &&
      !ctx.targetActivelyRunning &&
      !ctx.targetBackingInCombo &&
      !isPassThroughDoubleCrit &&
      (wantsCritMode || ctx.cooldownProgress < 0.68);

    const inWTap = !readyForSprintStrike && ctx.now < this.wTapUntil;
    const inDelayedSprintWait = ctx.now < this.delayedSprintHitUntil;
    const inHopPause = this.hopWaitingJump && ctx.now < this.hopPhaseUntil;

    // During Sprint-Jump Crit Chase, keep sprint active in midair until starting descent in reach so we catch runners at full speed!
    // Otherwise drop sprint cleanly BEFORE fallingTicks >= 3 so 1.5x crits NEVER fail due to active sprint!
    const dropSprintForCrit =
      !ctx.useFallingSprintHit &&
      !ctx.botOnGround &&
      (ctx.useCritChase
        ? (ctx.distance <= 3.35 && (ctx.isFallingForCrit || this.fallingTicks >= 1 || ctx.botVelY < -0.04))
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
      (ctx.mode === 'crit' || ctx.mode === 'doubleCrit') &&
      !ctx.botOnGround &&
      (ctx.distance <= 2.20 || ctx.isFallingForCrit);

    // Insane Edge-of-Reach Combo Spacing (2.54 - 2.92):
    // Hold right at edge of reach early in cooldown (< 0.72), then snap full sprint into hit!
    const inMaxComboHold =
      !readyForSprintStrike &&
      !wantsCritMode &&
      !ctx.useSidesweep &&
      !isPassThroughDoubleCrit &&
      (ctx.useInsaneSpacing || ctx.useMaxComboSpacing || (ctx.mode === 'combo' && ctx.botOnGround)) &&
      ctx.cooldownProgress < 0.72 &&
      ctx.distance < ctx.sweetSpotMin &&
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
      ctx.distance > ctx.sweetSpotMax
    ) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', true);
      this.setSprintState(!ctx.doingTask && !dropSprintForCrit);
    } else {
      const moveForward = ctx.distance > ctx.sweetSpotMin || (!wantsCritMode && ctx.cooldownProgress >= 0.82);
      this.bot.setControlState('back', false);
      this.bot.setControlState('forward', moveForward);
      this.setSprintState(!ctx.doingTask && moveForward && !dropSprintForCrit);
    }

    if (ctx.useStrafe || inTurnback || inThreeBlocker || (ctx.crowd?.isOutnumbered && ctx.crowd.escapeVector)) {
      this.updateStrafe(ctx);
    } else {
      this.clearStrafe();
    }
  }

  shouldSwingNow(ctx) {
    if (ctx.distance > MAX_ATTACK_REACH) return false;
    if (ctx.now < this.threeBlockerUntil && ctx.distance >= 2.85) return false;
    if (ctx.now < this.sHoldDeflectUntil && ctx.distance > 2.25) return false;

    // Instant shield disable via hotbar Axe quick-swap doesn't need full charge
    if (ctx.targetShielding && !ctx.shieldDisabled && this.hasTechnique('attributeSwap')) {
      const axeSlot = this.findAttributeSwapSlot(ctx);
      if (axeSlot !== -1) return true;
    }

    // Prusso Hit-Select: let airborne opponent swing/fall below us first before slamming falling 1.5x crit
    if (ctx.now < this.prussoHitSelectUntil && !ctx.recentlyHit && ctx.botVelY > -0.24) {
      return false;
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

    // Off-beat delay after >=3 predictable crits: pause grounded before finishing setup (never during Agro Crit Spam)
    if (!ctx.useAgroCritSpam && ctx.now < this.offBeatCritUntil && ctx.botOnGround && ctx.distance <= 2.95) {
      return false;
    }

    // Never swing mid-jump while rising or before Tick 8 falling crit threshold;
    // and never fall back to a grounded non-crit swing when intending a timed crit (except edge-reach runner snipe!)
    if (wantsTimedCrit || ctx.isFallingForCrit) {
      if (!ctx.botOnGround && !ctx.isFallingForCrit) {
        return false;
      }
      if (ctx.botOnGround) {
        const allowRunnerSnipe =
          (ctx.useCritChase || ctx.targetActivelyRunning) &&
          ctx.distance >= 2.65 &&
          this.isSprinting &&
          this.bot.controlState?.sprint &&
          ctx.cooldownReady;
        if (!allowRunnerSnipe) {
          return false;
        }
      }
      if (ctx.preferFullChargeBurst && !ctx.targetActivelyRunning && !ctx.useCritChase && ctx.distance <= 2.70) {
        if (!ctx.burstCooldownReady) return false;
      } else if (!ctx.critCooldownReady) {
        return false;
      }
      return true;
    }

    // If airborne from a jump/knockup, hold until isFallingForCrit so we crit instead of weak-hitting!
    if (!ctx.botOnGround && !ctx.useFallingSprintHit) {
      return false;
    }

    // Pro KB control: wait split-second if target is falling onto floor for clean rising knockback!
    if (
      ctx.holdForRisingKB &&
      ctx.now < this.risingKBHoldUntil &&
      ctx.botOnGround &&
      !ctx.targetOnGround &&
      ctx.distance <= 2.80
    ) {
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
      ctx.distance < 2.85
    ) {
      return false;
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

    // Zero-Whiff Hitbox Alignment Guard:
    if (this.humanAim.enabled && this.aimInitialized) {
      const hitboxHalfAngle = Math.atan2(0.42, Math.max(0.8, ctx.distance));
      const hitboxCone = Math.max(0.28, hitboxHalfAngle + 0.12);
      if (this.aimErrorYaw > hitboxCone + 0.12 || this.aimErrorPitch > 0.45) {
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
      } else {
        this.sprintHitsSinceCrit += 1;
        this.critsSinceSprintHit = 0;
        this.dCritChainCount = 0;
      }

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
    if (ctx.isBusy || !ctx.targetEntity || ctx.distance > 3.4) return;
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
  }
}

function loadCombatPlugin(bot) {
  bot.combat = new Combat(bot);
}

module.exports = loadCombatPlugin;
module.exports.Combat = Combat;
module.exports.WEAPON_TABLE = WEAPON_TABLE;

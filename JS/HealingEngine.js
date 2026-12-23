/**
 * MANDATORY REFERENCE: `../sword gamesense.txt`
 * Before modifying combat-adjacent healing, punish, or disengage timing here,
 * always reference `sword gamesense.txt` to ensure alignment with Sword PvP gamesense.
 */

const { Vec3 } = require('vec3');
const { canConsumeGap, isAxeItemName, shouldTriggerBand4Pot } = require('./CombatInvariants.js');

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/**
 * Future-phase expansion hooks.
 * STRICT SCOPE: Ender Pearls and Mending/XP Repair are intentionally NOT implemented yet.
 */
class HealingContextHooks {
  tryPearlEscape(_ctx) {
    return false;
  }

  getArmorDurabilityRiskFactor() {
    return 1.0;
  }
}

class HealingEngine {
  /**
   * Unified Dynamic Healing Engine (HT1 Architecture v2)
   *
   * Decoupled evaluation every 50ms physics tick:
   *  - DangerScore: controls Band 1-4 item selection, disengage vs pressure, & pacing
   *  - LethalPopCheck: zero-tick Totem offhand controller (NO Totem buffer inflation)
   *
   * Explicit overrides:
   *  - No Ender Pearls / Mending (clean stub hooks only)
   *  - All turning / pitching routes through Combat.js's human smooth spring aim (no raw snaps)
   *  - No fake gaps or Rule II fake-gap cancels
   *  - Winning trades stay aggro instead of pulling out to eat (except true lethal emergencies)
   *  - Saturation refills are strictly gated so the bot relies on melee instead of eating after 2 hits
   *
   * @param {import('mineflayer').Bot} bot
   * @param {import('./Combat').Combat} combat
   */
  constructor(bot, combat) {
    this.bot = bot;
    this.combat = combat;
    this.hooks = new HealingContextHooks();

    // Rolling 1.5s (30 ticks) raw damage pressure tracker
    this.recentDamageEvents = [];
    this.lastObservedEffectiveHp = null;
    this.absorptionAmount = 0;
    this.playerAbsorptionMetaKey = this.resolveAbsorptionMetaKey();
    this.regenEffectId = this.resolveEffectId('regeneration', [9, 10]);
    this.strengthEffectId = this.resolveEffectId('strength', [4, 5]);
    this.detectedEnemyStrengthUntil = 0;

    // Shield & item cooldown trackers
    this.shieldCooldownUntil = 0;
    this.cobwebPlaceCooldownUntil = 0;
    this.lastSlotSwitchTick = -10;

    // Server packet confirmation state (Rule III)
    this.serverFinishedUseAt = 0;
    this.serverMetadataStopAt = 0;

    // Active Gap State Machine (Rules I, III, IV)
    this.phase = 'IDLE'; // IDLE | EATING_GAP | POTTING
    this.eatHand = 'mainhand'; // 'mainhand' | 'offhand'
    this.eatStartedAt = 0;
    this.eatStartTick = 0;
    this.eatStartAbsorption = 0;
    this.eatStartGapCount = 0;
    this.eatStartItemName = '';
    this.eatSlotIndex = -1;
    this.eatRestoreSlot = -1;
    this.eatInitiatedUsing = false;
    this.lastGapEndedAt = 0;
    this.lastSatGapAt = 0;
    this.postEatBufferUntil = 0;
    this.committedToGapUntil = 0;
    this.committedToGapStartedAt = 0;
    this.committedToGapFirstStartedAt = 0;
    this.postGapCooldownUntil = 0;
    this.gapRetryBackoffUntil = 0;
    this.lastEscapeYaw = null;
    this.eatEscapeYaw = null;
    this.kbWaitActive = false;
    this.kbBoostUntil = 0;
    this.effectObservedAt = new Map();
    this.loggedEffectsAfterGap = false;
    this.lastEnemyHeldPotName = '';
    this.lastEnemyPotThrowAt = 0;
    this.lastEnemyPotSwingSeenAt = 0;

    // Gap Punish (Rule I: enemy gaps < 2.6m -> 3 crits -> 1 falling sprint hit -> own gap if hurt)
    this.gapPunishUntil = 0;
    this.gapPunishStartedAt = 0;
    this.gapPunishLastSeenEatingAt = 0;
    this.gapPunishCrits = 0;
    this.gapPunishNeedsSprint = false;
    this.gapPunishReadyToEatUntil = 0;

    // Velocity-Vectored Splash Pot State Machine (Band 4 / Band 3 Cobwebbed)
    this.potPhase = 'IDLE'; // IDLE | TURN_JUMP | THROWING | RESTORE
    this.potStartedAt = 0;
    this.potThrowAt = 0;
    this.potRestoreAt = 0;
    this.potCooldownUntil = 0;
    this.potRestoreSlot = -1;
    this.potAwayYaw = 0;
    this.potAimPitch = -(70 * Math.PI / 180);
    this.potBodyBlocked = false;
    this.potDoubleQueued = false;
    this.potThrowsDone = 0;
    this.potFollowWithGap = false;
    this.lastPotSentAt = 0;
    this.lastThrownPotSlot = -1;

    // Smooth-aimed defensive cobweb placement state
    this.pendingCobweb = null;

    // Offhand lock to avoid overlapping equips
    this.offhandEquipInFlight = false;
    this.lastOffhandActionAt = 0;
    this.lastDebugBand = '';
    this.lastDebugBandAt = 0;

    // Public snapshot read by Combat / CombatAI / Dashboard
    this.metrics = {
      dangerScore: 0,
      tCrit: 1.0,
      band: 1,
      lethalPopCheck: false,
      effectiveSurvivalBuffer: 20,
      incomingBurstRisk: 0,
      recentPressure: 0,
      maxSingleHitBurst: 10,
      absorption: 0,
      armorToughnessFactor: 1.0,
      regenBonus: 0,
      effectiveShieldBuffer: 0,
      shieldDisabled: false,
      splashPotCount: 0,
      totemCount: 0,
      gapCount: 0,
      enemyHoldingAxe: false,
      isWinningTrade: false,
      action: 'melee',
      escapeYaw: null,
      eatRunningAway: false,
      wantPreDisengageHit: false,
      waitingForKbDisengage: false,
      kbBoostActive: false,
      wantsDisengage: false,
      forceFlyoutDisengage: false,
      allowCobwebPlace: false,
      blocksCombatAttack: false,
      blocksCombatMovement: false,
      blocksCombatAim: false,
      wantPostEatFastAttack: false,
      inGapPunish: false,
      gapPunishNeedsCrits: false,
      gapPunishNeedsSprintHit: false,
    };

    this.installPacketListeners();
  }

  resolveAbsorptionMetaKey() {
    const keys = this.bot?.registry?.entitiesByName?.player?.metadataKeys;
    if (Array.isArray(keys)) {
      const idx = keys.indexOf('player_absorption');
      if (idx !== -1) return idx;
      const altIdx = keys.findIndex((k) => typeof k === 'string' && k.includes('absorption'));
      if (altIdx !== -1) return altIdx;
    }
    return 17;
  }

  resolveEffectId(keyword, fallbackIds = []) {
    const byName = this.bot?.registry?.effectsByName;
    if (byName && typeof byName === 'object') {
      for (const [name, entry] of Object.entries(byName)) {
        if (name.toLowerCase() === keyword || name.toLowerCase().includes(keyword)) {
          if (typeof entry?.id === 'number') return entry.id;
        }
      }
    }
    const effects = this.bot?.registry?.effects;
    if (effects && typeof effects === 'object') {
      for (const entry of Object.values(effects)) {
        if (entry?.name && String(entry.name).toLowerCase().includes(keyword)) {
          if (typeof entry.id === 'number') return entry.id;
        }
      }
    }
    return fallbackIds[0] ?? null;
  }

  installPacketListeners() {
    const client = this.bot?._client;
    if (!client) return;

    client.on('entity_status', (packet) => {
      if (!this.bot.entity || packet.entityId !== this.bot.entity.id) return;
      const now = Date.now();
      // 9 = FINISHED_USING (server confirms item consumption: Gapple / food / potion)
      if (packet.entityStatus === 9) {
        this.serverFinishedUseAt = now;
      }
      // 30 = SHIELD_DISABLED (axe hit disabled our shield for 5s = 100 ticks)
      if (packet.entityStatus === 30) {
        this.shieldCooldownUntil = Math.max(this.shieldCooldownUntil, now + 5000);
      }
    });

    client.on('set_cooldown', (packet) => {
      const key = String(packet.cooldownGroup ?? this.bot.registry?.items?.[packet.itemID]?.name ?? '')
        .replace(/^minecraft:/, '')
        .toLowerCase();
      if (key === 'shield' || key.includes('shield')) {
        const ticks = Number(packet.cooldownTicks) || 0;
        if (ticks > 0) {
          this.shieldCooldownUntil = Math.max(this.shieldCooldownUntil, Date.now() + ticks * 50);
        } else {
          this.shieldCooldownUntil = 0;
        }
      }
    });

    client.on('entity_metadata', (packet) => {
      if (!this.bot.entity || packet.entityId !== this.bot.entity.id) return;
      const now = Date.now();
      for (const entry of packet.metadata || []) {
        if (entry.key === this.playerAbsorptionMetaKey && typeof entry.value === 'number') {
          const prevAbs = this.absorptionAmount;
          this.absorptionAmount = Math.max(0, entry.value);
          if (this.phase === 'EATING_GAP' && this.absorptionAmount > Math.max(this.eatStartAbsorption, prevAbs) + 0.05) {
            this.serverFinishedUseAt = now;
          }
        }
        if (entry.key === 8 && typeof entry.value === 'number') {
          const active = (entry.value & 1) !== 0;
          if (active) {
            this.eatInitiatedUsing = true;
          } else if (this.phase === 'EATING_GAP' && this.eatInitiatedUsing && now - this.eatStartedAt >= 1550) {
            this.serverMetadataStopAt = now;
          }
        }
      }
    });

    this.bot.on?.('health', () => {
      this.sampleBotHealthDelta(Date.now());
    });

    this.bot.on?.('death', () => {
      this.reset();
    });

    this.bot.on?.('respawn', () => {
      this.reset();
    });
  }

  reset() {
    if (this.isBotUsingItem()) {
      try {
        this.bot.deactivateItem?.();
      } catch (_) {}
    }
    this.recentDamageEvents = [];
    this.lastObservedEffectiveHp = null;
    this.absorptionAmount = 0;
    this.detectedEnemyStrengthUntil = 0;
    this.shieldCooldownUntil = 0;
    this.serverFinishedUseAt = 0;
    this.serverMetadataStopAt = 0;
    this.phase = 'IDLE';
    this.potPhase = 'IDLE';
    this.pendingCobweb = null;
    this.eatHand = 'mainhand';
    this.eatStartedAt = 0;
    this.eatStartTick = 0;
    this.eatStartItemName = '';
    this.eatInitiatedUsing = false;
    this.postEatBufferUntil = 0;
    this.committedToGapUntil = 0;
    this.committedToGapStartedAt = 0;
    this.committedToGapFirstStartedAt = 0;
    this.postGapCooldownUntil = 0;
    this.gapRetryBackoffUntil = 0;
    this.lastSatGapAt = 0;
    this.lastEscapeYaw = null;
    this.eatEscapeYaw = null;
    this.kbWaitActive = false;
    this.kbBoostUntil = 0;
    this.effectObservedAt?.clear?.();
    this.lastEnemyHeldPotName = '';
    this.lastEnemyPotThrowAt = 0;
    this.lastEnemyPotSwingSeenAt = 0;
    this.lastThrownPotSlot = -1;
    this.gapPunishUntil = 0;
    this.gapPunishStartedAt = 0;
    this.gapPunishLastSeenEatingAt = 0;
    this.gapPunishCrits = 0;
    this.gapPunishNeedsSprint = false;
    this.gapPunishReadyToEatUntil = 0;
    this.potBodyBlocked = false;
    this.potDoubleQueued = false;
    this.potFollowWithGap = false;
    this.potThrowsDone = 0;
    if (this.bot?.utils) {
      this.bot.utils.setEatingState?.(false);
      this.bot.utils.isPotting = false;
    }
  }

  hasAnyHealingItems(inv = null) {
    const counts = inv || this.getInventoryCounts();
    return (counts.gapCount || 0) > 0 || (counts.splashPotCount || 0) > 0;
  }

  notifyBotHurt(now = Date.now()) {
      if (!this.hasAnyHealingItems()) {
        this.kbWaitActive = false;
        this.kbBoostUntil = 0;
        this.committedToGapUntil = 0;
        this.committedToGapStartedAt = 0;
        this.committedToGapFirstStartedAt = 0;
        return;
      }
      if (this.kbWaitActive || (this.committedToGapUntil > now && this.phase === 'IDLE')) {
        this.kbWaitActive = false;
        this.kbBoostUntil = Math.max(this.kbBoostUntil, now + 480);
        const invCheck = this.getInventoryCounts();
        const hpNow = typeof this.bot.health === 'number' ? this.bot.health : 20;
        const gapGate = canConsumeGap({
          now,
          lastGapEndedAt: this.lastGapEndedAt,
          postGapCooldownUntil: this.postGapCooldownUntil,
          cancelBackoffUntil: this.gapRetryBackoffUntil,
          hp: hpNow,
          absorption: this.getBotAbsorption(),
          regenBonus: this.getRegenIIBonus(),
          hasSplashPots: (invCheck.splashPotCount || 0) > 0,
          emergency: hpNow <= 10.0,
        });
        const firstStart = this.committedToGapFirstStartedAt || now;
        const maxDisengageUntil = firstStart + 4200;
        if (this.getBestGapItem() && gapGate.ok && now < maxDisengageUntil) {
          this.committedToGapFirstStartedAt = firstStart;
          this.committedToGapStartedAt = now;
          this.committedToGapUntil = Math.min(maxDisengageUntil, Math.max(this.committedToGapUntil, now + 2600));
        } else {
          this.committedToGapUntil = 0;
          this.committedToGapStartedAt = 0;
          this.committedToGapFirstStartedAt = 0;
        }
      if (this.combat?.ai) {
        this.combat.ai.flyoutUntil = 0;
      }
      this.combat?.debugLog?.('HEAL', 'KB_BOOST_DISENGAGE_TRIGGERED');
    }
  }

  shouldSuppressJumpReset(now = Date.now()) {
    if (!this.hasAnyHealingItems()) {
      return false;
    }
    return Boolean(
      this.kbWaitActive ||
      now < this.kbBoostUntil ||
      now < this.committedToGapUntil ||
      this.phase === 'EATING_GAP' ||
      this.potPhase !== 'IDLE' ||
      this.metrics?.wantsDisengage
    );
  }

  /**
   * Routes all healing head rotation through Combat.js's spring-inertia aiming module.
   * Never performs raw instant snaps.
   */
  stepAim(targetYaw, targetPitch, opts = {}) {
    if (typeof this.combat?.stepSmoothAim === 'function') {
      return this.combat.stepSmoothAim(targetYaw, targetPitch, opts);
    }
    const curYaw = typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0;
    const curPitch = typeof this.bot.entity?.pitch === 'number' ? this.bot.entity.pitch : 0;
    return {
      yawErr: Math.abs(normalizeAngle(targetYaw - curYaw)),
      pitchErr: Math.abs(targetPitch - curPitch),
      aligned: true,
    };
  }

  selectHotbarSlot(quickIdx) {
    if (quickIdx < 0 || quickIdx > 8 || typeof this.bot?.setQuickBarSlot !== 'function') return false;
    if (this.bot.quickBarSlot !== quickIdx) {
      this.bot.setQuickBarSlot(quickIdx);
      const tick = this.combat?.tickCount ?? 0;
      this.lastSlotSwitchTick = tick;
      if (this.combat) {
        this.combat.lastSwapResetAt = Date.now();
        this.combat.lastCooldownResetTick = tick;
      }
    }
    return true;
  }

  isBotUsingItem() {
    return Boolean(
      this.bot?.utils?.isUsingItem?.() ||
      this.bot?.spectra?.state?.using ||
      this.bot?.usingHeldItem ||
      this.bot?.isUsingHeldItem
    );
  }

  getBotAbsorption() {
    const metaVal = this.bot?.entity?.metadata?.[this.playerAbsorptionMetaKey];
    if (typeof metaVal === 'number' && Number.isFinite(metaVal)) {
      this.absorptionAmount = Math.max(0, metaVal);
    }
    return this.absorptionAmount || 0;
  }

  sampleBotHealthDelta(now = Date.now()) {
    const hp = typeof this.bot?.health === 'number' ? this.bot.health : 20;
    const abs = this.getBotAbsorption();
    const curEff = hp + abs;

    if (this.lastObservedEffectiveHp === null) {
      this.lastObservedEffectiveHp = curEff;
      return;
    }

    const delta = this.lastObservedEffectiveHp - curEff;
    if (delta > 0.05 && delta < 30) {
      this.recentDamageEvents.push({ at: now, dmg: delta });
      // Detect likely Strength II only when damage coincides with a recent PvP hit (not fall/fire damage)
      const recentPvpHit = (this.combat?.lastHurtAt || 0) > 0 && now - this.combat.lastHurtAt <= 350;
      if (delta >= 6.5 && recentPvpHit) {
        this.detectedEnemyStrengthUntil = Math.max(this.detectedEnemyStrengthUntil, now + 30000);
      }
    }
    this.lastObservedEffectiveHp = curEff;
  }

  getRecentPressure(now = Date.now()) {
    this.recentDamageEvents = this.recentDamageEvents.filter((e) => now - e.at <= 1500);
    let total = 0;
    for (const e of this.recentDamageEvents) total += e.dmg;
    return total;
  }

  getArmorProfile() {
    const slots = this.bot?.inventory?.slots || [];
    let netheritePieces = 0;
    let diamondPieces = 0;
    for (const slotIdx of [5, 6, 7, 8]) {
      const name = slots[slotIdx]?.name || '';
      if (name.includes('netherite_')) netheritePieces += 1;
      else if (name.includes('diamond_')) diamondPieces += 1;
    }
    const isFullNetherite = netheritePieces >= 4;
    const durabilityRisk = this.hooks.getArmorDurabilityRiskFactor();
    const baseToughness = isFullNetherite
      ? 1.35
      : netheritePieces > 0
        ? 1.0 + (netheritePieces / 4) * 0.35
        : 1.0;
    const baseEnemyCrit = isFullNetherite
      ? 5.5
      : netheritePieces > 0
        ? 10.0 - (netheritePieces / 4) * 4.5
        : 10.0;

    return {
      netheritePieces,
      diamondPieces,
      isFullNetherite,
      armorToughnessFactor: baseToughness * durabilityRisk,
      baseEnemyCrit,
    };
  }

  findEntityEffect(entity, keyword, primaryId, fallbackIds = []) {
    const effects = entity?.effects;
    if (!effects || typeof effects !== 'object') return null;

    if (primaryId !== null && effects[primaryId]) {
      const reg = this.bot?.registry?.effects?.[primaryId];
      if (!reg || String(reg.name).toLowerCase().includes(keyword)) {
        return effects[primaryId];
      }
    }

    for (const entry of Object.values(effects)) {
      if (!entry) continue;
      const regName = this.bot?.registry?.effects?.[entry.id]?.name || entry.name || '';
      if (regName && String(regName).toLowerCase().includes(keyword)) {
        return entry;
      }
    }

    for (const id of fallbackIds) {
      if (effects[id]) {
        const reg = this.bot?.registry?.effects?.[id];
        if (!reg || String(reg.name).toLowerCase().includes(keyword)) {
          return effects[id];
        }
      }
    }
    return null;
  }

  getEffectRemainingTicks(entity, effect, now = Date.now()) {
    if (!effect) return 0;
    const rawDuration = Number(effect.duration ?? 0);
    if (rawDuration <= 0) return 0;
    const key = `${entity?.id ?? 'self'}:${effect.id ?? '?'}:${effect.amplifier ?? 0}:${rawDuration}`;
    let seenAt = this.effectObservedAt.get(key);
    if (!seenAt) {
      seenAt = now;
      this.effectObservedAt.set(key, seenAt);
      if (this.effectObservedAt.size > 32) {
        const firstKey = this.effectObservedAt.keys().next().value;
        this.effectObservedAt.delete(firstKey);
      }
    }
    return Math.max(0, rawDuration - (now - seenAt) / 50);
  }

  getRegenIIBonus(now = Date.now()) {
    const regenEffect = this.findEntityEffect(this.bot?.entity, 'regeneration', this.regenEffectId, [10, 9]);
    if (!regenEffect) return 0;
    const amplifier = Number(regenEffect.amplifier ?? 0);
    const remainingTicks = this.getEffectRemainingTicks(this.bot?.entity, regenEffect, now);
    // Regeneration II = amplifier >= 1, remaining duration > 3.0s (> 60 ticks)
    return amplifier >= 1 && remainingTicks > 60 ? 4.0 : 0.0;
  }

  hasEnemyStrengthII(ctx, now) {
    const strEffect = this.findEntityEffect(ctx.targetEntity, 'strength', this.strengthEffectId, [5, 4]);
    if (strEffect && Number(strEffect.amplifier ?? 0) >= 1 && this.getEffectRemainingTicks(ctx.targetEntity, strEffect, now) > 0) {
      return true;
    }
    return now < this.detectedEnemyStrengthUntil;
  }

  getEnemyHeldName(targetEntity) {
    return targetEntity?.equipment?.[0]?.name || targetEntity?.heldItem?.name || '';
  }

  getEnemyEatingOrPottingState(ctx) {
    const te = ctx.targetEntity;
    if (!te) return { isEating: false, isPotting: false };
    const now = ctx.now || Date.now();
    const handFlags = Number(te.metadata?.[8] ?? 0);
    const using = (handFlags & 0x01) !== 0;
    const activeOffhand = (handFlags & 0x02) !== 0;
    const mainName = te.equipment?.[0]?.name || te.heldItem?.name || '';
    const offName = te.equipment?.[1]?.name || '';
    const activeItemName = activeOffhand ? offName : mainName;

    const isGap = using && (activeItemName.includes('golden_apple') || activeItemName === 'potion');
    const isConsumable =
      using &&
      Boolean(activeItemName) &&
      (isGap ||
        activeItemName === 'apple' ||
        activeItemName.includes('cooked_') ||
        activeItemName.includes('steak') ||
        activeItemName.includes('porkchop') ||
        activeItemName.includes('mutton') ||
        activeItemName.includes('chicken') ||
        activeItemName.includes('bread') ||
        activeItemName.includes('carrot') ||
        activeItemName.includes('potato') ||
        activeItemName.includes('melon_slice') ||
        activeItemName.includes('berries') ||
        activeItemName === 'honey_bottle' ||
        activeItemName === 'milk_bucket' ||
        activeItemName.includes('stew') ||
        activeItemName.includes('soup') ||
        activeItemName === 'chorus_fruit' ||
        activeItemName === 'dried_kelp');

    // Only count splash potion as "potting" when actually thrown (not just held in hotbar)
    const holdingPotNow = mainName.includes('splash_potion') || offName.includes('splash_potion');
    const enemySwingAt = this.combat?.ai?.lastTargetSwingAt || 0;
    if (holdingPotNow && enemySwingAt > this.lastEnemyPotSwingSeenAt && now - enemySwingAt <= 350) {
      this.lastEnemyPotSwingSeenAt = enemySwingAt;
      this.lastEnemyPotThrowAt = now;
    }
    if (!holdingPotNow && this.lastEnemyHeldPotName && enemySwingAt > 0 && now - enemySwingAt <= 350) {
      this.lastEnemyPotThrowAt = now;
    }
    this.lastEnemyHeldPotName = holdingPotNow ? (mainName.includes('splash_potion') ? mainName : offName) : '';

    let potEntityNearEnemy = false;
    if (te.position && this.bot?.entities) {
      for (const ent of Object.values(this.bot.entities)) {
        if (!ent || !ent.position) continue;
        const eName = String(ent.name || '').toLowerCase();
        if (eName === 'potion' || eName === 'splash_potion' || eName === 'thrown_potion') {
          if (ent.position.distanceTo(te.position) <= 2.5) {
            potEntityNearEnemy = true;
            this.lastEnemyPotThrowAt = now;
            break;
          }
        }
      }
    }

    const isPotting = potEntityNearEnemy || (this.lastEnemyPotThrowAt > 0 && now - this.lastEnemyPotThrowAt <= 350);
    return {
      isEating: Boolean(isConsumable),
      isPotting: Boolean(isPotting),
    };
  }

  getInventoryCounts() {
    const items = this.bot?.inventory?.items?.() || [];
    const offHand = this.bot?.inventory?.slots?.[45] || null;

    let totemCount = offHand?.name?.includes('totem') ? (offHand.count || 1) : 0;
    let gapCount =
      offHand?.name === 'golden_apple' || offHand?.name === 'enchanted_golden_apple'
        ? (offHand.count || 1)
        : 0;
    const splashPots = this.bot?.utils?.getSplashHealingPotions?.() || [];

    for (const item of items) {
      if (!item?.name || item.slot === 45) continue;
      if (item.name.includes('totem')) {
        totemCount += item.count || 1;
      } else if (item.name === 'golden_apple' || item.name === 'enchanted_golden_apple') {
        gapCount += item.count || 1;
      }
    }

    return {
      totemCount,
      gapCount,
      splashPotCount: splashPots.length,
      splashPots,
    };
  }

  getBestSwordSlot() {
    const sword = this.bot?.utils?.getBestSword?.() || this.bot?.utils?.getBestWeapon?.(true);
    if (!sword) return -1;
    if (sword.slot >= 36 && sword.slot <= 44) return sword.slot - 36;
    return -1;
  }

  equipSwordFast() {
    const swordSlot = this.getBestSwordSlot();
    if (swordSlot !== -1) {
      this.selectHotbarSlot(swordSlot);
      return true;
    }
    this.bot?.utils?.equipWeapon?.(true)?.catch?.(() => {});
    return false;
  }

  getBestGapItem() {
    const offHand = this.bot?.inventory?.slots?.[45] || null;
    const items = this.bot?.inventory?.items?.() || [];
    const invGap =
      items.find((i) => i.name === 'enchanted_golden_apple') ||
      items.find((i) => i.name === 'golden_apple') ||
      null;

    if (offHand?.name === 'enchanted_golden_apple') return offHand;
    if (offHand?.name === 'golden_apple' && invGap?.name !== 'enchanted_golden_apple') return offHand;
    return invGap;
  }

  getTotalGapCountInSlot(slotIndex, expectedName = null) {
    if (slotIndex < 0) return null;
    const item = this.bot?.inventory?.slots?.[slotIndex];
    if (!item) return 0;
    if (expectedName && item.name !== expectedName) return null;
    if (!item.name?.includes('golden_apple')) return null;
    return item.count || 1;
  }

  triggerOffhandEquip(itemNameTarget) {
    const now = Date.now();
    if (this.offhandEquipInFlight || now - this.lastOffhandActionAt < 75) return;
    const offHand = this.bot?.inventory?.slots?.[45];

    if (itemNameTarget === 'totem') {
      if (offHand?.name?.includes('totem')) return;
      const totem = this.bot.inventory?.items?.().find((i) => i.slot !== 45 && i.name?.includes('totem'));
      if (!totem) return;
      this.offhandEquipInFlight = true;
      this.lastOffhandActionAt = now;
      Promise.resolve(this.bot.equip(totem, 'off-hand'))
        .catch(() => {})
        .finally(() => {
          this.offhandEquipInFlight = false;
        });
    } else if (itemNameTarget === 'shield') {
      if (offHand?.name === 'shield') return;
      const shield = this.bot.inventory?.items?.().find((i) => i.slot !== 45 && i.name === 'shield');
      if (!shield) return;
      this.offhandEquipInFlight = true;
      this.lastOffhandActionAt = now;
      Promise.resolve(this.bot.equip(shield, 'off-hand'))
        .catch(() => {})
        .finally(() => {
          this.offhandEquipInFlight = false;
        });
    }
  }

  evaluateWinningTrade(ctx, hp, absorption, recentPressure, dist, enemyState) {
    const hitsTaken = this.combat?.consecutiveHitsTaken || 0;
    if (hitsTaken >= 2 || recentPressure >= 11.0) return false;

    const hitsLanded = this.combat?.consecutiveHitsLanded || 0;
    const tradeBal = this.combat?.recentTradeBalance || 0;
    const tgtHp = typeof ctx.effectiveTargetHp === 'number' ? ctx.effectiveTargetHp : 20;
    const hpLead = hp + absorption - tgtHp;

    const strongCombo = hitsLanded >= 2 || Boolean(ctx.holdingCombo);
    const activeLead = hitsLanded >= 1 && (tradeBal >= 1 || hpLead >= 1.5 || Boolean(ctx.targetAirborne));
    const finishable = Boolean(ctx.targetLowHp) && dist <= 4.2 && hp > tgtHp - 2.0;
    const clearAdvantage =
      Boolean(ctx.winningTrade) && hitsTaken === 0 && (hpLead >= 2.0 || tradeBal >= 2) && recentPressure < 7.0;
    const punishingVulnerable =
      (enemyState.isEating && dist < 2.6) || (Boolean(ctx.targetFacingAway) && dist < 3.4 && hitsLanded >= 1);

    return Boolean(strongCombo || activeLead || finishable || clearAdvantage || punishingVulnerable);
  }

  /**
   * Begin Server-Confirmed Zero-Tick Fast-Gapping (Rule III).
   * Supports both offhand (slot 45, zero mainhand swap) and mainhand/hotbar gapples.
   */
  beginFastGapple(ctx, opts = {}) {
    if (this.phase === 'EATING_GAP') return true;
    const gap = this.getBestGapItem();
    if (!gap) return false;

    const now = ctx?.now || Date.now();
    const wasDisengaging = this.committedToGapUntil > 0;
    this.committedToGapUntil = 0;
    this.committedToGapStartedAt = 0;
    this.committedToGapFirstStartedAt = 0;
    this.kbWaitActive = false;
    this.kbBoostUntil = 0;
    this.pendingCobweb = null;

    if (opts.stayFacingTarget) {
      this.eatEscapeYaw = null;
    } else if (typeof opts.escapeYaw === 'number' && Number.isFinite(opts.escapeYaw)) {
      this.eatEscapeYaw = opts.escapeYaw;
    } else if (opts.keepEscapeYaw || wasDisengaging) {
      this.eatEscapeYaw =
        typeof this.lastEscapeYaw === 'number' && Number.isFinite(this.lastEscapeYaw)
          ? this.lastEscapeYaw
          : (ctx?.botPos && ctx?.targetPos ? this.computeBestEscapeYaw(ctx) : null);
    } else if (ctx?.botPos && ctx?.targetPos) {
      // Always compute an escape yaw so eating turns away and runs forward instead of slowly walking backward
      this.eatEscapeYaw = this.computeBestEscapeYaw(ctx);
    } else {
      this.eatEscapeYaw = null;
    }

    this.eatStartAbsorption = this.getBotAbsorption();
    this.eatStartedAt = now;
    this.eatStartTick = this.combat?.tickCount ?? 0;
    this.eatStartItemName = gap.name || 'golden_apple';
    this.eatInitiatedUsing = false;
    this.serverFinishedUseAt = 0;
    this.serverMetadataStopAt = 0;

    if (gap.slot === 45 || this.bot?.inventory?.slots?.[45] === gap) {
      this.eatHand = 'offhand';
      this.eatSlotIndex = 45;
      this.eatStartGapCount = gap.count || 1;
      this.phase = 'EATING_GAP';
      this.bot.utils?.setEatingState?.(true);
      this.bot.activateItem(true);
      this.combat?.debugLog?.('HEAL', `GAP_START (offhand, danger=${this.metrics.dangerScore.toFixed(2)})`);
      return true;
    }

    this.eatHand = 'mainhand';
    this.eatRestoreSlot = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : 0;

    if (gap.slot >= 36 && gap.slot <= 44 && typeof this.bot.setQuickBarSlot === 'function') {
      const quickIdx = gap.slot - 36;
      const switched = this.bot.quickBarSlot !== quickIdx;
      this.selectHotbarSlot(quickIdx);
      this.eatSlotIndex = gap.slot;
      this.eatStartGapCount = gap.count || 1;
      this.phase = 'EATING_GAP';
      this.bot.utils?.setEatingState?.(true);
      if (!switched) {
        this.bot.activateItem(false);
      }
      this.combat?.debugLog?.('HEAL', `GAP_START (hotbar slot=${quickIdx}, danger=${this.metrics.dangerScore.toFixed(2)})`);
      return true;
    }

    // Main inventory fallback: equip to hand, then activate
    this.phase = 'EATING_GAP';
    this.eatSlotIndex = -1;
    this.eatStartGapCount = gap.count || 1;
    this.bot.utils?.setEatingState?.(true);

    Promise.resolve(this.bot.equip(gap, 'hand'))
      .then(() => {
        if (this.phase === 'EATING_GAP') {
          const heldSlot = typeof this.bot.quickBarSlot === 'number' ? 36 + this.bot.quickBarSlot : -1;
          this.eatSlotIndex = heldSlot;
          this.eatStartGapCount = this.getTotalGapCountInSlot(heldSlot, this.eatStartItemName) ?? 0;
          this.bot.activateItem(false);
        }
      })
      .catch(() => {
        if (this.phase === 'EATING_GAP') {
          this.cancelGap('equip_failed');
        }
      });

    return true;
  }

  cancelGap(reason = 'aborted') {
    const wasOffhand = this.eatHand === 'offhand';
    if (this.phase === 'EATING_GAP') {
      try {
        if (this.isBotUsingItem()) {
          this.bot.deactivateItem();
        }
      } catch (_) {}
      this.combat?.debugLog?.('HEAL', `GAP_CANCEL (${reason}, elapsed=${Date.now() - this.eatStartedAt}ms)`);
    }
    this.phase = 'IDLE';
    this.eatHand = 'mainhand';
    this.eatStartItemName = '';
    this.committedToGapUntil = 0;
    this.committedToGapStartedAt = 0;
    this.committedToGapFirstStartedAt = 0;
    this.eatEscapeYaw = null;
    this.lastEscapeYaw = null;
    this.kbWaitActive = false;
    this.kbBoostUntil = 0;
    if (reason !== 'no_healing_left') {
      this.gapRetryBackoffUntil = Math.max(this.gapRetryBackoffUntil, Date.now() + 3000);
    }
    this.bot.utils?.setEatingState?.(false);
    if (!wasOffhand) {
      this.equipSwordFast();
    }
  }

  completeGapZeroTick(now = Date.now()) {
    const wasOffhand = this.eatHand === 'offhand';
    this.combat?.debugLog?.('HEAL', `GAP_COMPLETE_ZERO_TICK (${wasOffhand ? 'offhand' : 'mainhand'}, elapsed=${now - this.eatStartedAt}ms)`);
    if (!this.loggedEffectsAfterGap && this.bot?.entity?.effects) {
      this.loggedEffectsAfterGap = true;
      const effSummary = Object.entries(this.bot.entity.effects)
        .map(([k, v]) => `${k}:amp=${v?.amplifier ?? '?'},dur=${v?.duration ?? '?'}`)
        .join(' ');
      this.combat?.debugLog?.('HEAL_DEBUG', `POST_GAP_EFFECTS regenId=${this.regenEffectId} strId=${this.strengthEffectId} [${effSummary}]`);
    }
    try {
      if (this.isBotUsingItem()) {
        this.bot.deactivateItem();
      }
    } catch (_) {}
    this.phase = 'IDLE';
    this.eatHand = 'mainhand';
    this.eatStartItemName = '';
    this.committedToGapUntil = 0;
    this.committedToGapStartedAt = 0;
    this.committedToGapFirstStartedAt = 0;
    this.eatEscapeYaw = null;
    this.lastEscapeYaw = null;
    this.kbWaitActive = false;
    this.kbBoostUntil = 0;
    this.lastGapEndedAt = now;
    this.postGapCooldownUntil = now + 12000;
    this.bot.utils?.setEatingState?.(false);
    if (!wasOffhand) {
      this.equipSwordFast();
    }

    // Buffer W + Sprint + Attack on THIS SAME physics tick (Rule III)
    this.postEatBufferUntil = now + 180;
    this.bot.setControlState?.('back', false);
    this.bot.setControlState?.('forward', true);
    this.combat?.setSprintState?.(true);
  }

  /**
   * Band 4 Velocity-Vectored Splash Pot (non-blocking tick-synced state machine).
   * Uses Combat.js smooth spring aim to turn 180° away / pitch down instead of instant snaps.
   */
  startVectoredSplashPot(ctx, { bodyBlocked = false, doublePot = false, followWithGap = false } = {}) {
    const now = ctx?.now || Date.now();
    if (this.potPhase !== 'IDLE') return true;
    if (now < this.potCooldownUntil) return false;

    const pots = this.bot?.utils?.getSplashHealingPotions?.() || [];
    if (pots.length === 0) return false;

    const pot = pots[0];
    this.pendingCobweb = null;
    this.kbWaitActive = false;
    this.kbBoostUntil = 0;
    this.potRestoreSlot = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : 0;
    this.potStartedAt = now;
    this.potBodyBlocked = Boolean(bodyBlocked);
    this.potDoubleQueued = Boolean(doublePot && pots.length >= 2);
    this.potThrowsDone = 0;
    this.lastThrownPotSlot = -1;
    this.potFollowWithGap = Boolean(followWithGap);

    if (this.potBodyBlocked) {
      // Case 2: HP <= 4.0 and enemy < 2.2m (or cobwebbed) -> smoothly flick straight down (~90 deg)
      const curYaw = this.combat?.aimInitialized
        ? this.combat.aimYaw
        : (typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0);
      this.potAwayYaw = curYaw;
      this.potAimPitch = -1.56;
      this.potThrowAt = now + 45;
      this.potPhase = 'TURN_JUMP';
    } else {
      // Case 1: Smooth 180 deg turn away + aim pitch ~70 deg down ahead of sprint vector (65-75 deg)
      this.potAwayYaw = this.computeBestEscapeYaw(ctx);
      this.lastEscapeYaw = this.potAwayYaw;
      this.potAimPitch = -(70 * Math.PI / 180);
      this.potThrowAt = now + 50;
      this.potPhase = 'TURN_JUMP';
    }

    this.phase = 'POTTING';
    if (this.bot.utils) this.bot.utils.isPotting = true;

    if (pot.slot >= 36 && pot.slot <= 44) {
      this.selectHotbarSlot(pot.slot - 36);
    } else {
      Promise.resolve(this.bot.equip(pot, 'hand')).catch(() => {
        this.finishPotSequence(now);
      });
    }

    this.combat?.debugLog?.(
      'HEAL',
      `POT_START (${this.potBodyBlocked ? 'DOWN_90' : 'VECTORED_AWAY_70'}, pots=${pots.length}, danger=${this.metrics.dangerScore.toFixed(2)})`
    );

    // Begin smooth turn immediately on the start tick
    this.stepPotAimAndMovement(ctx);
    return true;
  }

  stepPotAimAndMovement(ctx) {
    if (this.potBodyBlocked) {
      return this.stepAim(this.potAwayYaw, this.potAimPitch, {
        urgency: 'critical',
        maxPitch: 1.565,
        yawTol: 0.45,
        pitchTol: 0.16,
      });
    }

    const aim = this.stepAim(this.potAwayYaw, this.potAimPitch, {
      urgency: 'high',
      maxPitch: 1.54,
      yawTol: 0.24,
      pitchTol: 0.18,
    });

    this.bot.setControlState?.('left', false);
    this.bot.setControlState?.('right', false);
    this.bot.setControlState?.('sneak', false);

    if (aim.yawErr <= 1.25) {
      // Aligned away from enemy -> sprint-jump forward into the splash trajectory
      this.bot.setControlState?.('back', false);
      this.bot.setControlState?.('forward', true);
      this.combat?.setSprintState?.(true);
      this.bot.setControlState?.('jump', Boolean(ctx.botOnGround || ctx.botInWater));
    } else {
      // Still rotating away -> backpedal instead of sprinting into the enemy mid-turn
      this.bot.setControlState?.('forward', false);
      this.combat?.setSprintState?.(false);
      this.bot.setControlState?.('back', !ctx.backWallBlocked);
      this.bot.setControlState?.('jump', Boolean(ctx.botInWater));
    }

    return aim;
  }

  computeBestEscapeYaw(ctx) {
    const botPos = ctx?.botPos;
    const tgtPos = ctx?.targetPos;
    if (!botPos || !tgtPos) {
      return typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0;
    }
    const baseAwayYaw = Math.atan2(-(botPos.x - tgtPos.x), -(botPos.z - tgtPos.z));
    if (!this.combat?.probeDirection) return baseAwayYaw;

    let bestYaw = baseAwayYaw;
    let bestScore = -Infinity;
    for (const offset of [0, 0.55, -0.55, 1.05, -1.05]) {
      const testYaw = normalizeAngle(baseAwayYaw + offset);
      const dx = -Math.sin(testYaw);
      const dz = -Math.cos(testYaw);
      const p = this.combat.probeDirection(botPos, dx, dz, [0.9, 1.8]);
      let score = !p.blocked ? 10 : (p.canStepJump && !p.wallBlocked ? 5 : -10);
      score -= Math.abs(offset) * 2;
      if (score > bestScore) {
        bestScore = score;
        bestYaw = testYaw;
      }
    }
    return bestYaw;
  }

  stepPotStateMachine(ctx, dangerScore = 0, tCrit = 1.0) {
    if (this.potPhase === 'IDLE') return false;
    const now = ctx.now || Date.now();
    const curTick = this.combat?.tickCount ?? 0;

    // Safety timeout
    if (now - this.potStartedAt > 1250) {
      this.finishPotSequence(now);
      return false;
    }

    const aim = this.stepPotAimAndMovement(ctx);

    if (this.potPhase === 'TURN_JUMP') {
      const alignTimeoutMs = this.potBodyBlocked ? 220 : 380;
      const aimReady = aim.aligned || now - this.potStartedAt >= alignTimeoutMs;
      if (now >= this.potThrowAt && aimReady) {
        this.potPhase = 'THROWING';
      } else {
        return true;
      }
    }

    if (this.potPhase === 'THROWING') {
      const allPots = this.bot?.utils?.getSplashHealingPotions?.() || [];
      const pots = this.lastThrownPotSlot >= 0
        ? allPots.filter((p) => p.slot !== this.lastThrownPotSlot)
        : allPots;
      const heldSlot = typeof this.bot.quickBarSlot === 'number' ? 36 + this.bot.quickBarSlot : -1;
      const heldName = this.bot.heldItem?.name || '';
      const heldAlreadyThrown = this.lastThrownPotSlot >= 0 && heldSlot === this.lastThrownPotSlot;
      if (!heldName.includes('splash_potion') || heldAlreadyThrown) {
        if (pots.length === 0) {
          this.finishPotSequence(now);
          return false;
        }
        const pot = pots[0];
        if (pot.slot >= 36 && pot.slot <= 44) {
          this.selectHotbarSlot(pot.slot - 36);
          return true; // Wait 1 tick for spectra-physics held_item_slot flush
        }
        return true;
      }

      // Wait 1 tick after a slot change so spectra-physics flushes held_item_slot before use_item
      if (curTick <= this.lastSlotSwitchTick) {
        return true;
      }

      if (now - this.lastPotSentAt >= 110) {
        this.lastPotSentAt = now;
        this.lastThrownPotSlot = heldSlot;
        this.bot.activateItem(false);
        this.bot.deactivateItem();
        this.potThrowsDone += 1;
        const hp = typeof this.bot.health === 'number' ? this.bot.health : 20;
        this.combat?.debugLog?.('HEAL', `POT_THROWN #${this.potThrowsDone} (hp=${hp.toFixed(1)})`);

        const stillCritical = hp <= 7.5;
        const shouldThrowSecond = !this.potFollowWithGap && (this.potDoubleQueued || stillCritical);
        const remainingOtherPots = allPots.filter((p) => p.slot !== this.lastThrownPotSlot);
        if (shouldThrowSecond && this.potThrowsDone < 2 && remainingOtherPots.length >= 1) {
          const botPing = this.combat?.getBotPing?.() || 0;
          this.potPhase = 'TURN_JUMP';
          this.potThrowAt = now + Math.max(150, botPing + 60);
          return true;
        }
        this.potPhase = 'RESTORE';
        this.potRestoreAt = now + 60;
      }
      return true;
    }

    if (this.potPhase === 'RESTORE') {
      if (now >= this.potRestoreAt) {
        this.finishPotSequence(now);
        return false;
      }
      return true;
    }

    return true;
  }

  finishPotSequence(now = Date.now()) {
    const shouldFollowGap = this.potFollowWithGap;
    const wasBodyBlocked = this.potBodyBlocked;
    const awayYaw = this.potAwayYaw;
    this.potPhase = 'IDLE';
    this.potBodyBlocked = false;
    this.potDoubleQueued = false;
    this.potFollowWithGap = false;
    this.lastThrownPotSlot = -1;
    this.potCooldownUntil = now + 260;
    if (this.bot.utils) this.bot.utils.isPotting = false;
    if (this.phase === 'POTTING') this.phase = 'IDLE';
    this.equipSwordFast();
    // Do NOT reset combat.aimInitialized here — let Combat.updateAim smoothly spring-track back to opponent

    if (shouldFollowGap && this.getBestGapItem()) {
      this.beginFastGapple(
        { now },
        !wasBodyBlocked ? { keepEscapeYaw: true, escapeYaw: awayYaw } : {}
      );
    }
  }

  recordBotCombatHit(wasCrit, now = Date.now()) {
    if (now < this.gapPunishUntil) {
      if (wasCrit) {
        this.gapPunishCrits += 1;
      } else if (this.gapPunishCrits >= 3 && this.gapPunishNeedsSprint) {
        this.gapPunishNeedsSprint = false;
        this.gapPunishUntil = 0;
        this.gapPunishReadyToEatUntil = now + 1800;
      }
    }
  }

  rollbackBotCombatHit(wasCrit, now = Date.now()) {
    if (wasCrit && this.gapPunishCrits > 0 && now < this.gapPunishUntil + 600) {
      this.gapPunishCrits = Math.max(0, this.gapPunishCrits - 1);
    }
  }

  tryPlaceDefensiveCobweb(ctx) {
    const now = ctx.now || Date.now();
    if (this.pendingCobweb) return true;
    if (now < this.cobwebPlaceCooldownUntil || !ctx.botPos || !ctx.targetPos) return false;
    if (ctx.distance < 2.2 || ctx.distance > 4.2 || ctx.botInCobweb || ctx.targetInCobweb) return false;
    if (typeof this.bot.spectra?.place !== 'function') return false;

    const webItem = this.bot?.inventory?.items?.().find((i) => i.name === 'cobweb' && i.slot >= 36 && i.slot <= 44);
    if (!webItem) return false;

    const mid = ctx.botPos.plus(ctx.targetPos).scaled(0.5);
    const groundPos = mid.floored().offset(0, -1, 0);
    const groundBlock = this.bot.blockAt?.(groundPos);
    const targetAirBlock = this.bot.blockAt?.(mid.floored());
    if (!groundBlock || groundBlock.boundingBox !== 'block' || !targetAirBlock || targetAirBlock.name !== 'air') {
      return false;
    }

    this.pendingCobweb = {
      groundPos: groundBlock.position.clone ? groundBlock.position.clone() : groundBlock.position,
      aimPoint: new Vec3(groundBlock.position.x + 0.5, groundBlock.position.y + 1.0, groundBlock.position.z + 0.5),
      startedAt: now,
    };
    return this.stepPendingCobweb(ctx);
  }

  stepPendingCobweb(ctx) {
    const job = this.pendingCobweb;
    if (!job) return false;
    const now = ctx.now || Date.now();

    if (now - job.startedAt > 280 || ctx.botInCobweb || ctx.distance > 4.6 || !ctx.botPos) {
      this.pendingCobweb = null;
      return false;
    }

    const webItem = this.bot?.inventory?.items?.().find((i) => i.name === 'cobweb' && i.slot >= 36 && i.slot <= 44);
    if (!webItem) {
      this.pendingCobweb = null;
      return false;
    }

    const aim = typeof this.combat?.aimAtPointSmooth === 'function'
      ? this.combat.aimAtPointSmooth(job.aimPoint, { urgency: 'high', yawTol: 0.30, pitchTol: 0.25 })
      : { aligned: true };

    if (!aim.aligned && now - job.startedAt < 220) {
      return true;
    }

    this.pendingCobweb = null;
    this.cobwebPlaceCooldownUntil = now + 2200;
    const prevSlot = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : 0;
    try {
      this.selectHotbarSlot(webItem.slot - 36);
      Promise.resolve(this.bot.spectra.place(job.groundPos, new Vec3(0, 1, 0), { item: webItem }))
        .catch(() => {})
        .finally(() => {
          try {
            this.selectHotbarSlot(prevSlot);
          } catch (_) {}
        });
      return true;
    } catch (_) {
      try {
        this.selectHotbarSlot(prevSlot);
      } catch (_) {}
      return false;
    }
  }

  shouldUsePreDisengageHit(ctx, now, reach, escapeYaw, enemyRetreating) {
    if (ctx.botInCobweb || enemyRetreating || reach > 2.95) return false;
    if ((ctx.cooldownProgress ?? 0) < 0.72) return false;
    if (now - (this.combat?.lastAttackAt || 0) < 420) return false;
    const curYaw = this.combat?.aimInitialized
      ? this.combat.aimYaw
      : (typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0);
    // If already turned mostly away toward escapeYaw, keep running instead of turning back
    return Math.abs(normalizeAngle(escapeYaw - curYaw)) > 1.25;
  }

  /**
   * Main per-tick evaluation & actuation (50ms physicsTick).
   */
  evaluateAndAct(ctx) {
    const now = ctx.now || Date.now();
    this.sampleBotHealthDelta(now);

    const hp = typeof this.bot.health === 'number' ? this.bot.health : 20;
    const absorption = this.getBotAbsorption();
    const armor = this.getArmorProfile();
    const regenBonus = this.getRegenIIBonus();
    const inv = this.getInventoryCounts();

    const enemyHeldName = this.getEnemyHeldName(ctx.targetEntity);
    const enemyHoldingAxe = isAxeItemName(enemyHeldName);
    const shieldOnCooldown = now < this.shieldCooldownUntil;

    const offHandItem = this.bot.inventory?.slots?.[45] || null;
    const heldItem = this.bot.heldItem || null;
    const holdingShield = Boolean(offHandItem?.name === 'shield' || heldItem?.name === 'shield');
    const effectiveShieldBuffer = holdingShield && !shieldOnCooldown && !enemyHoldingAxe ? 4.0 : 0.0;

    // A. Effective Survival Buffer (NO Totem Inflation!)
    const effectiveSurvivalBuffer = Math.max(
      0.5,
      (hp + absorption) * armor.armorToughnessFactor + regenBonus + effectiveShieldBuffer
    );

    // B. Incoming Burst Risk
    const strengthMod = this.hasEnemyStrengthII(ctx, now) ? 1.5 : 1.0;
    const botInCobweb = Boolean(ctx.botInCobweb);
    let vulnerabilityMod = 1.0;
    if (botInCobweb) vulnerabilityMod *= 1.6;
    if (shieldOnCooldown) vulnerabilityMod *= 1.3;
    const recentPressure = this.getRecentPressure(now);
    // Airborne / Rising (cannot jump-reset): only penalize when recently hit or rising under active damage pressure
    if (!ctx.botOnGround && (Boolean(ctx.recentlyHit) || ((ctx.botVelY ?? 0) >= 0.05 && recentPressure >= 4.0))) {
      vulnerabilityMod *= 1.25;
    }
    const dist = Number.isFinite(ctx.distance) ? ctx.distance : 99;
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : dist;
    const enemyState = this.getEnemyEatingOrPottingState(ctx);
    const enemyApproaching = this.combat?.ai?.isTargetApproaching?.(ctx.botPos, ctx.targetEntity, ctx.targetVel) ?? false;
    const hitRecentlyMs = now - (this.combat?.lastHitLandedOnTarget || 0);
    const notJustKnockback = Boolean(ctx.targetFacingAway || hitRecentlyMs >= 650 || (ctx.targetOnGround && hitRecentlyMs > 320));
    const rawEnemyRetreating =
      Boolean(ctx.targetRetreating) ||
      (this.combat?.ai?.isTargetRetreating?.(ctx.botPos, ctx.targetEntity, ctx.targetVel) ?? false);
    const enemyRetreating = Boolean(rawEnemyRetreating && notJustKnockback);

    let proximityFactor = 1.0;
    if (dist < 2.4 && enemyApproaching) {
      proximityFactor = 1.5;
    } else if (dist > 4.5 && (enemyRetreating || enemyState.isEating || enemyState.isPotting)) {
      proximityFactor = 0.4;
    }

    const incomingBurstRisk =
      (armor.baseEnemyCrit * strengthMod * vulnerabilityMod + recentPressure) * proximityFactor;

    // C. Final Danger Score & Dynamic Economy Threshold T_crit
    const dangerScore = incomingBurstRisk / effectiveSurvivalBuffer;
    let tCrit = 1.0;
    if (inv.totemCount <= 1 && inv.splashPotCount >= 2) {
      tCrit = 0.88;
    } else if (inv.splashPotCount === 0 && inv.totemCount >= 3) {
      tCrit = 1.20;
    }

    // D. Independent LethalPopCheck (Zero-Tick Totem Offhand Controller)
    const maxSingleHitBurst = armor.baseEnemyCrit * strengthMod * vulnerabilityMod * 1.15;
    const singleHitLethal = (hp + absorption) * armor.armorToughnessFactor <= maxSingleHitBurst && dist <= 4.5;
    const lethalPopCheck = Boolean(
      singleHitLethal ||
        dangerScore >= tCrit ||
        (botInCobweb && dist < 3.5 && hp <= 12.0)
    );

    if (lethalPopCheck && inv.totemCount > 0 && !(this.phase === 'EATING_GAP' && this.eatHand === 'offhand')) {
      this.triggerOffhandEquip('totem');
    } else if (dangerScore < 0.60 && !lethalPopCheck) {
      if (
        this.bot.utils?.hasShield?.() &&
        offHandItem?.name !== 'shield' &&
        !offHandItem?.name?.includes('golden_apple') &&
        this.phase !== 'EATING_GAP' &&
        this.potPhase === 'IDLE' &&
        !ctx.isBusy
      ) {
        this.triggerOffhandEquip('shield');
      }
    }

    const band = dangerScore < 0.35 ? 1 : dangerScore < 0.70 ? 2 : dangerScore < tCrit ? 3 : 4;
    const isWinningTrade = this.evaluateWinningTrade(ctx, hp, absorption, recentPressure, dist, enemyState);
    const enemySwingAge = this.combat?.ai?.lastTargetSwingAt > 0 ? now - this.combat.ai.lastTargetSwingAt : Infinity;
    const enemyCd = this.combat?.ai?.opponentEstimatedCooldown || 625;
    const enemyWeaponReady = (this.combat?.ai?.lastTargetSwingAt || 0) === 0 || enemySwingAge >= enemyCd * 0.80;

    if (`${band}` !== this.lastDebugBand && now - this.lastDebugBandAt > 300) {
      this.lastDebugBand = `${band}`;
      this.lastDebugBandAt = now;
      this.combat?.debugLog?.(
        'HEAL_BAND',
        `B${band} danger=${dangerScore.toFixed(2)}/${tCrit.toFixed(2)} hp=${hp.toFixed(1)}+${absorption.toFixed(1)} buf=${effectiveSurvivalBuffer.toFixed(1)} risk=${incomingBurstRisk.toFixed(1)} lethalPop=${lethalPopCheck ? 1 : 0} win=${isWinningTrade ? 1 : 0} dist=${dist.toFixed(2)}`
      );
    }

    const base = {
      now,
      dangerScore,
      tCrit,
      band,
      lethalPopCheck,
      effectiveSurvivalBuffer,
      incomingBurstRisk,
      recentPressure,
      maxSingleHitBurst,
      absorption,
      armorToughnessFactor: armor.armorToughnessFactor,
      regenBonus,
      effectiveShieldBuffer,
      shieldDisabled: shieldOnCooldown,
      inv,
      enemyHoldingAxe,
      isWinningTrade,
    };

    const emit = (overrides = {}) => {
      this.kbWaitActive = Boolean(overrides.waitingForKbDisengage);
      return this.publishMetrics({ ...base, ...overrides });
    };

    // Disable healing system completely when no healing items (gaps or splash pots) remain:
    // never disengage, wait for KB, suppress jump resets, or block melee attacks/movement.
    if (!this.hasAnyHealingItems(inv)) {
      if (this.phase === 'EATING_GAP') {
        const eatElapsedMs = now - this.eatStartedAt;
        const curAbs = this.getBotAbsorption();
        const curSlotCount = this.eatSlotIndex >= 0
          ? this.getTotalGapCountInSlot(this.eatSlotIndex, this.eatStartItemName)
          : null;
        const justConsumedLastGap =
          (this.serverFinishedUseAt >= this.eatStartedAt && eatElapsedMs >= 1100) ||
          (this.serverMetadataStopAt >= this.eatStartedAt && eatElapsedMs >= 1550) ||
          (curAbs > this.eatStartAbsorption + 0.05 && eatElapsedMs >= 1100) ||
          (curSlotCount !== null && this.eatStartGapCount > 0 && curSlotCount < this.eatStartGapCount && eatElapsedMs >= 1150);
        if (justConsumedLastGap) {
          this.completeGapZeroTick(now);
        } else {
          this.cancelGap('no_healing_left');
        }
      }
      if (this.potPhase !== 'IDLE') {
        this.finishPotSequence(now);
      }
      this.pendingCobweb = null;
      this.kbWaitActive = false;
      this.kbBoostUntil = 0;
      this.committedToGapUntil = 0;
      this.committedToGapStartedAt = 0;
      this.lastEscapeYaw = null;
      this.eatEscapeYaw = null;
      this.gapPunishUntil = 0;
      this.gapPunishStartedAt = 0;
      this.gapPunishLastSeenEatingAt = 0;
      this.gapPunishCrits = 0;
      this.gapPunishNeedsSprint = false;
      this.gapPunishReadyToEatUntil = 0;
      return emit({
        action: 'melee',
        escapeYaw: null,
        eatRunningAway: false,
        wantPreDisengageHit: false,
        waitingForKbDisengage: false,
        kbBoostActive: false,
        wantsDisengage: false,
        forceFlyoutDisengage: false,
        allowCobwebPlace: false,
        blocksCombatAttack: false,
        blocksCombatMovement: false,
        blocksCombatAim: false,
      });
    }
    const emitPotting = () =>
      emit({
        action: 'potting',
        blocksCombatAttack: true,
        blocksCombatMovement: true,
        blocksCombatAim: true,
      });
    const emitEating = (wantsDisengage = true) => {
      let escapeYaw = null;
      let eatRunningAway = false;
      if (wantsDisengage && !botInCobweb && typeof this.eatEscapeYaw === 'number' && Number.isFinite(this.eatEscapeYaw)) {
        if (ctx.botPos && ctx.targetPos && this.combat?.probeDirection) {
          const dx = -Math.sin(this.eatEscapeYaw);
          const dz = -Math.cos(this.eatEscapeYaw);
          const probe = this.combat.probeDirection(ctx.botPos, dx, dz, [0.9, 1.8]);
          if (probe.wallBlocked || (probe.blocked && !probe.canStepJump)) {
            this.eatEscapeYaw = this.computeBestEscapeYaw(ctx);
          }
        }
        escapeYaw = this.eatEscapeYaw;
        eatRunningAway = true;
      }
      return emit({
        action: 'eating_gap',
        escapeYaw,
        eatRunningAway,
        wantsDisengage,
        blocksCombatAttack: true,
      });
    };
    const emitDisengage = (action, allowWeb = false, { commitGap = false, tryWeb = false } = {}) => {
      const escapeYaw = botInCobweb ? null : this.computeBestEscapeYaw(ctx);
      if (escapeYaw !== null) this.lastEscapeYaw = escapeYaw;

      const curYaw = this.combat?.aimInitialized
        ? this.combat.aimYaw
        : (typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0);
      const alreadyTurnedAway = escapeYaw !== null && Math.abs(normalizeAngle(escapeYaw - curYaw)) <= 1.25;

      const newestDmgAt =
        this.recentDamageEvents.length > 0 ? this.recentDamageEvents[this.recentDamageEvents.length - 1].at : 0;
      const lastHitTakenAt = Math.max(this.combat?.lastHurtAt || 0, newestDmgAt);
      const justTookHit = lastHitTakenAt > 0 && now - lastHitTakenAt <= 140;

      if (this.kbWaitActive && justTookHit) {
        this.kbBoostUntil = Math.max(this.kbBoostUntil, now + 480);
      } else if (justTookHit && !alreadyTurnedAway && !botInCobweb) {
        this.kbBoostUntil = Math.max(this.kbBoostUntil, now + 420);
      }

      const kbBoostActive = now < this.kbBoostUntil;
      const alreadyCommitted = now < this.committedToGapUntil;
      const enemyActivelyAttacking = Boolean(
        !botInCobweb &&
          !enemyRetreating &&
          !enemyState.isEating &&
          !enemyState.isPotting &&
          !ctx.targetFacingAway &&
          reach <= 3.35 &&
          (ctx.targetAimingAtMe ?? true) &&
          (enemyWeaponReady || (ctx.enemyCooldownProgress ?? 1) >= 0.55 || enemyApproaching)
      );
      const canSafelyTankOneHit = !singleHitLethal && band < 4 && hp > 9.0 && reach < 2.8 && (!inv.totemCount || hp > 10.5);

      // Only briefly wait for a KB boost hit in Band 3 when close & safe; in Band 4 or low HP, turn 180° and run immediately!
      const waitingForKbDisengage = Boolean(
        !kbBoostActive &&
          !alreadyCommitted &&
          !alreadyTurnedAway &&
          enemyActivelyAttacking &&
          canSafelyTankOneHit &&
          !allowWeb &&
          !this.pendingCobweb
      );

      if (waitingForKbDisengage) {
        return emit({
          action: 'melee_wait_kb',
          escapeYaw: null,
          wantPreDisengageHit: false,
          waitingForKbDisengage: true,
          kbBoostActive: false,
          wantsDisengage: false,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAim: false,
        });
      }

      const commitAllowed = commitGap && inv.gapCount > 0 && !botInCobweb && !alreadyCommitted && canConsumeGap({
        now,
        lastGapEndedAt: this.lastGapEndedAt,
        postGapCooldownUntil: this.postGapCooldownUntil,
        cancelBackoffUntil: this.gapRetryBackoffUntil,
        hp,
        absorption,
        regenBonus,
        hasSplashPots: inv.splashPotCount > 0,
        emergency: band >= 4 || hp <= 10.0,
      }).ok;
      if (commitAllowed) {
        this.committedToGapFirstStartedAt = this.committedToGapFirstStartedAt || now;
        this.committedToGapStartedAt = now;
        this.committedToGapUntil = Math.min(this.committedToGapFirstStartedAt + 4200, now + 2600);
      }

      const effectiveAllowWeb = allowWeb || (tryWeb && !kbBoostActive && this.tryPlaceDefensiveCobweb(ctx));
      const wantPreDisengageHit =
        !kbBoostActive &&
        escapeYaw !== null &&
        this.shouldUsePreDisengageHit(ctx, now, reach, escapeYaw, enemyRetreating);
      const justStartedDisengage = this.committedToGapStartedAt > 0 && now - this.committedToGapStartedAt < 420;
      const forceFlyoutDisengage = Boolean(
        !kbBoostActive &&
          !botInCobweb &&
          reach <= 3.05 &&
          justStartedDisengage &&
          (wantPreDisengageHit || ctx.recentlyHit)
      );
      return emit({
        action: kbBoostActive ? 'kb_boost_disengage' : action,
        escapeYaw,
        wantPreDisengageHit,
        waitingForKbDisengage: false,
        kbBoostActive,
        wantsDisengage: !botInCobweb,
        forceFlyoutDisengage,
        allowCobwebPlace: Boolean(effectiveAllowWeb),
        blocksCombatAim: Boolean(this.pendingCobweb),
      });
    };

    // Step 0: Continue active Splash Pot state machine if running
    if (this.potPhase !== 'IDLE') {
      if (this.stepPotStateMachine(ctx, dangerScore, tCrit)) {
        return emitPotting();
      }
    }

    // Step 0B: Continue smooth-aimed defensive cobweb if queued (yield immediately to Band 4 potting)
    if (this.pendingCobweb) {
      if (band === 4 && inv.splashPotCount > 0 && hp <= 8.0) {
        this.pendingCobweb = null;
      } else if (this.stepPendingCobweb(ctx)) {
        return emitDisengage(band >= 4 ? 'band4_kb_stall_disengage' : 'band3_create_window', true);
      }
    }



    // Step 1: Active Gapple State Machine (Rules III & IV — NO Rule II fake-gap cancel)
    if (this.phase === 'EATING_GAP') {
      const eatElapsedMs = now - this.eatStartedAt;
      const eatTicks = (this.combat?.tickCount ?? 0) - this.eatStartTick;
      const curAbs = this.getBotAbsorption();
      const curSlotCount = this.eatSlotIndex >= 0
        ? this.getTotalGapCountInSlot(this.eatSlotIndex, this.eatStartItemName)
        : null;
      const stackDecremented =
        curSlotCount !== null &&
        this.eatStartGapCount > 0 &&
        curSlotCount < this.eatStartGapCount &&
        eatElapsedMs >= 1150;
      const spectraStoppedUsing =
        this.eatInitiatedUsing && !this.bot?.spectra?.state?.using && eatElapsedMs >= 1550;

      // Rule III: Server-Confirmed Zero-Tick Fast-Gapping
      const serverConfirmed =
        (this.serverFinishedUseAt >= this.eatStartedAt && eatElapsedMs >= 1100) ||
        (this.serverMetadataStopAt >= this.eatStartedAt && eatElapsedMs >= 1550) ||
        (curAbs > this.eatStartAbsorption + 0.05 && eatElapsedMs >= 1100) ||
        stackDecremented ||
        spectraStoppedUsing;

      if (serverConfirmed) {
        this.completeGapZeroTick(now);
        return emit({ action: 'post_eat_fast_attack' });
      }

      // Rule IV: Gap Hysteresis — only abort on genuine lethal Band 4 / single-hit lethal breach inside melee range
      const emergencyBreach =
        eatTicks >= 1 &&
        enemyWeaponReady &&
        ((dist < 2.15 && (singleHitLethal || hp <= 6.5)) ||
          (dist < 2.4 && dangerScore >= tCrit + 0.15 && hp <= 10.5));

      if (emergencyBreach) {
        this.cancelGap('emergency_breach_band4');
        if (inv.totemCount > 0) this.triggerOffhandEquip('totem');
        if (
          inv.splashPotCount > 0 &&
          this.startVectoredSplashPot(ctx, {
            bodyBlocked: hp <= 4.0 && dist < 2.2,
            doublePot: shouldTriggerBand4Pot({ hp, dangerScore, tCrit, singleHitLethal, botInCobweb }).doublePot && inv.splashPotCount >= 2,
          })
        ) {
          return emitPotting();
        }
      } else if (eatElapsedMs > 2350) {
        this.cancelGap('eat_timeout');
      } else {
        // Hold USE_ITEM until server confirms consumption (retry after slot sync if needed)
        const curTick = this.combat?.tickCount ?? 0;
        if (!this.isBotUsingItem() && curTick > this.lastSlotSwitchTick && (eatElapsedMs === 0 || eatElapsedMs >= 45)) {
          if (this.eatHand === 'offhand') {
            this.bot.activateItem(true);
          } else if (this.eatSlotIndex >= 36 && this.eatSlotIndex <= 44) {
            this.selectHotbarSlot(this.eatSlotIndex - 36);
            if (curTick > this.lastSlotSwitchTick) {
              this.bot.activateItem(false);
            }
          }
        }
        return emitEating(true);
      }
    }

    // Step 1B: Committed Gap Disengage Latch (prevents turning back early when regen ticks HP up)
    if (now < this.committedToGapUntil && inv.gapCount > 0 && !botInCobweb) {
      if (hp > 13.0 && isWinningTrade && !lethalPopCheck) {
        this.committedToGapUntil = 0;
        this.committedToGapStartedAt = 0;
        this.committedToGapFirstStartedAt = 0;
        this.lastEscapeYaw = null;
        this.kbWaitActive = false;
        this.kbBoostUntil = 0;
      } else {
        if (hp <= 6.0 && dist < 2.2 && inv.splashPotCount > 0) {
          this.committedToGapUntil = 0;
          this.committedToGapStartedAt = 0;
          this.committedToGapFirstStartedAt = 0;
          if (
            this.startVectoredSplashPot(ctx, {
              bodyBlocked: true,
              doublePot: inv.splashPotCount >= 2,
            })
          ) {
            return emitPotting();
          }
        }

        const remainingMs = this.committedToGapUntil - now;
        const boxedInFallback = (Boolean(ctx.backWallBlocked) || remainingMs < 650) && dist >= 4.0;
        if (dist >= 5.5 || enemyRetreating || enemyState.isEating || boxedInFallback) {
          if (this.beginFastGapple(ctx, { keepEscapeYaw: true })) {
            return emitEating(true);
          }
        }

        return emitDisengage(band >= 4 ? 'band4_disengage_to_5m' : 'band3_create_window', false);
      }
    } else if (now >= this.committedToGapUntil) {
      this.committedToGapUntil = 0;
      this.committedToGapStartedAt = 0;
      this.committedToGapFirstStartedAt = 0;
      this.lastEscapeYaw = null;
      if (now >= this.kbBoostUntil) {
        this.kbBoostUntil = 0;
      }
    }

    // Rule I: Symmetric Opponent Check — enemy gapping close (< 2.6m) -> 3 crits -> 1 falling sprint hit
    if (enemyState.isEating && !enemyState.isPotting && dist < 2.6 && !botInCobweb) {
      this.gapPunishLastSeenEatingAt = now;
      if (now >= this.gapPunishUntil && now >= this.gapPunishReadyToEatUntil) {
        this.gapPunishStartedAt = now;
        this.gapPunishUntil = now + 2600;
        this.gapPunishCrits = 0;
        this.gapPunishNeedsSprint = true;
      }
    } else if (now < this.gapPunishUntil) {
      const enemyAttackedSinceGap =
        this.gapPunishStartedAt > 0 &&
        ((this.combat?.lastHurtAt || 0) >= this.gapPunishStartedAt ||
          (this.combat?.ai?.lastTargetSwingAt || 0) >= this.gapPunishStartedAt);
      const stoppedEatingTooLong =
        !enemyState.isEating &&
        this.gapPunishLastSeenEatingAt > 0 &&
        now - this.gapPunishLastSeenEatingAt > 180;
      if (enemyAttackedSinceGap || stoppedEatingTooLong || dist > 3.6 || botInCobweb) {
        this.gapPunishUntil = 0;
        this.gapPunishStartedAt = 0;
        this.gapPunishLastSeenEatingAt = 0;
        this.gapPunishCrits = 0;
        this.gapPunishNeedsSprint = false;
      }
    } else if (!enemyState.isEating) {
      this.gapPunishStartedAt = 0;
      this.gapPunishLastSeenEatingAt = 0;
      this.gapPunishCrits = 0;
      this.gapPunishNeedsSprint = false;
    }

    if (now < this.gapPunishUntil && dist < 3.6) {
      return emit({
        action: this.gapPunishCrits < 3 ? 'gap_punish_crits' : 'gap_punish_sprint_hit',
      });
    }

    const gapGate = (opts = {}) => canConsumeGap({
      now,
      lastGapEndedAt: this.lastGapEndedAt,
      postGapCooldownUntil: this.postGapCooldownUntil,
      cancelBackoffUntil: this.gapRetryBackoffUntil,
      hp,
      absorption,
      regenBonus,
      hasSplashPots: inv.splashPotCount > 0,
      ...opts,
    });
    const canGapNormal = gapGate().ok;
    const canGapEmergency = gapGate({ emergency: true }).ok;
    const canGapSat = gapGate({ reason: 'saturation' }).ok;

    // Post-punish own gap only if genuinely hurt, cooled down, and enemy is not an immediate finish
    if (
      now < this.gapPunishReadyToEatUntil &&
      inv.gapCount > 0 &&
      !botInCobweb &&
      dist >= 3.2 &&
      hp <= 10.5 &&
      !ctx.targetLowHp &&
      canGapNormal
    ) {
      if (this.beginFastGapple(ctx)) {
        this.gapPunishReadyToEatUntil = 0;
        return emitEating(true);
      }
    }

    // === BAND 1: LOW DANGER (DangerScore < 0.35) ===
    // 100% Melee & Pressure. Healing completely locked.
    if (band === 1) {
      return emit({ action: 'melee' });
    }

    // === BAND 2: MEDIUM DANGER / OPPORTUNISTIC SUSTAIN (0.35 <= DangerScore < 0.70) ===
    // Rely on melee during trades; never disengage just for regen/saturation or shield-breaks.
    if (band === 2) {
      // 1. Symmetric Mirror Gap (enemy eating/potting at safe dist >= 4.0m, bot genuinely hurt, cooled down)
      if (
        (enemyState.isEating || enemyState.isPotting) &&
        dist >= 4.0 &&
        hp <= 11.5 &&
        inv.gapCount > 0 &&
        !botInCobweb &&
        canGapNormal &&
        (!isWinningTrade || hp <= 8.5)
      ) {
        if (this.beginFastGapple(ctx)) {
          return emitEating(true);
        }
      }

      // 2. Trap Window Gap (enemy webbed ONLY — breaking shield is a crit/combo punish, never a gap!)
      if (
        Boolean(ctx.targetInCobweb) &&
        dist >= 2.2 &&
        dist <= 3.0 &&
        inv.gapCount > 0 &&
        !botInCobweb &&
        hp <= 10.5 &&
        canGapNormal &&
        (!isWinningTrade || hp <= 8.0)
      ) {
        if (this.beginFastGapple(ctx, { stayFacingTarget: true })) {
          return emitEating(false);
        }
      }

      // 3. Strictly gated Saturation Refill (long 20s cooldown, genuinely hungry, well outside melee)
      const food = this.bot.food ?? 20;
      const sat = this.bot.foodSaturation ?? 5;
      const genuinelyHungry = food <= 12 || (sat <= 0.05 && food <= 15 && hp <= 13.0);
      const outOfRecentExchange = now - (this.combat?.lastHurtAt || 0) >= 2400 || dist >= 6.5;
      const safeSatSpacing = dist >= 6.0 || (dist >= 5.0 && enemyRetreating);
      if (
        genuinelyHungry &&
        !isWinningTrade &&
        !botInCobweb &&
        inv.gapCount > 0 &&
        canGapSat &&
        now - this.lastSatGapAt >= 20000 &&
        outOfRecentExchange &&
        safeSatSpacing
      ) {
        if (this.beginFastGapple(ctx)) {
          this.lastSatGapAt = now;
          return emitEating(true);
        }
      }

      return emit({ action: 'melee' });
    }

    // === BAND 3: HIGH DANGER (0.70 <= DangerScore < T_crit) ===
    if (band === 3) {
      // Branch B — Cobwebbed Override: NEVER attempt a 5.0m disengage while webbed
      if (botInCobweb) {
        if (this.hooks.tryPearlEscape(ctx)) {
          return emit({ action: 'pearl_hook' });
        }
        const webPotHp = isWinningTrade ? 10.0 : 12.5;
        if (
          inv.splashPotCount > 0 &&
          hp <= webPotHp &&
          this.startVectoredSplashPot(ctx, {
            bodyBlocked: true,
            doublePot: hp <= 6.5 && inv.splashPotCount >= 2,
          })
        ) {
          return emitPotting();
        }
        return emit({ action: 'melee' });
      }

      // Winning trade in Band 3 -> stay aggro and press advantage unless dropping low or lethalPopCheck triggered
      if (isWinningTrade && hp > 8.5 && !lethalPopCheck) {
        return emit({ action: 'melee' });
      }

      // Symmetric Mirror Check
      if (
        (enemyState.isEating || enemyState.isPotting) &&
        dist >= 4.0 &&
        hp <= 11.5 &&
        inv.gapCount > 0 &&
        canGapNormal &&
        (!isWinningTrade || hp <= 8.5)
      ) {
        if (this.beginFastGapple(ctx)) {
          return emitEating(true);
        }
      }

      // Branch A — Normal Ground: Run away to gain distance (>= 5.5m or enemy retreating) -> Consume Gapple
      if (hp <= 9.0 && inv.gapCount > 0 && (!isWinningTrade || hp <= 6.5) && canGapNormal) {
        if (dist >= 5.5 || enemyRetreating || enemyState.isEating) {
          if (this.beginFastGapple(ctx)) {
            return emitEating(true);
          }
        }
        return emitDisengage('band3_create_window', false, { commitGap: true, tryWeb: true });
      }

      if (
        inv.splashPotCount > 0 &&
        hp <= 9.5 &&
        this.startVectoredSplashPot(ctx, {
          bodyBlocked: hp <= 4.0 && dist < 2.2,
          doublePot: false,
        })
      ) {
        return emitPotting();
      }

      // If hurt with no pots and gap on cooldown, still run away to create breathing room while Regen ticks
      if (hp <= 8.0 && inv.splashPotCount === 0 && !isWinningTrade && dist < 5.0) {
        return emitDisengage('band3_create_window', false, { commitGap: false, tryWeb: true });
      }

      return emit({ action: 'melee' });
    }

    // === BAND 4: CRITICAL / LETHAL RANGE (DangerScore >= T_crit) ===
    // Step 1: Zero-tick Totem already enforced above via LethalPopCheck.
    // Finish an immediate low-HP kill if winning and not in single-hit lethal pop danger.
    if (isWinningTrade && hp > 6.5 && ctx.targetLowHp && dist < 3.0 && !singleHitLethal) {
      return emit({ action: 'melee' });
    }

    const band4Pot = shouldTriggerBand4Pot({ hp, dangerScore, tCrit, singleHitLethal, botInCobweb });
    if (!band4Pot.urgentHeal) {
      return emit({ action: 'melee' });
    }

    // Cobwebbed in Band 4
    if (botInCobweb) {
      if (this.hooks.tryPearlEscape(ctx)) {
        return emit({ action: 'pearl_hook' });
      }
      if (
        inv.splashPotCount > 0 &&
        this.startVectoredSplashPot(ctx, {
          bodyBlocked: true,
          doublePot: inv.splashPotCount >= 2 && band4Pot.doublePot,
        })
      ) {
        return emitPotting();
      }
      return emit({ action: 'melee' });
    }

    if (dist < 3.5) {
      // GAPPLES ARE BANNED inside < 3.5m!
      if (inv.splashPotCount > 0) {
        const isCase2BodyBlocked = hp <= 4.0 && dist < 2.2;
        const shouldDoublePot = inv.splashPotCount >= 2 && band4Pot.doublePot;
        if (
          this.startVectoredSplashPot(ctx, {
            bodyBlocked: isCase2BodyBlocked,
            doublePot: shouldDoublePot,
          })
        ) {
          return emitPotting();
        }
      }

      // 0 Splash Pots remaining -> Pearl stub, then cobweb / KB stall disengage only if gap allowed
      if (this.hooks.tryPearlEscape(ctx)) {
        return emit({ action: 'pearl_hook' });
      }

      if (inv.gapCount > 0 && canGapEmergency) {
        return emitDisengage('band4_kb_stall_disengage', false, { commitGap: true, tryWeb: true });
      }
      if (hp <= 8.5 && !isWinningTrade) {
        return emitDisengage('band4_disengage_to_5m', false, { commitGap: false, tryWeb: true });
      }
      return emit({ action: 'melee' });
    }

    // dist >= 3.5m in Band 4
    if (
      hp <= 8.0 &&
      inv.splashPotCount > 0 &&
      this.startVectoredSplashPot(ctx, {
        bodyBlocked: false,
        doublePot: false,
        followWithGap: inv.gapCount > 0 && canGapEmergency,
      })
    ) {
      return emitPotting();
    }

    if (inv.gapCount > 0 && canGapEmergency) {
      if (dist >= 5.5 || enemyRetreating || enemyState.isEating) {
        if (this.beginFastGapple(ctx)) {
          return emitEating(true);
        }
      }
      return emitDisengage('band4_disengage_to_5m', false, { commitGap: true });
    }

    if (hp <= 8.5 && !isWinningTrade && dist < 5.5) {
      return emitDisengage('band4_disengage_to_5m', false, { commitGap: false });
    }

    return emit({ action: 'melee' });
  }

  publishMetrics(data) {
    const now = data.now || Date.now();
    const inv = data.inv || {};
    this.metrics = {
      dangerScore: Number((data.dangerScore || 0).toFixed(3)),
      tCrit: Number((data.tCrit || 1.0).toFixed(2)),
      band: data.band || 1,
      lethalPopCheck: Boolean(data.lethalPopCheck),
      effectiveSurvivalBuffer: Number((data.effectiveSurvivalBuffer || 20).toFixed(2)),
      incomingBurstRisk: Number((data.incomingBurstRisk || 0).toFixed(2)),
      recentPressure: Number((data.recentPressure || 0).toFixed(2)),
      maxSingleHitBurst: Number((data.maxSingleHitBurst || 10).toFixed(2)),
      absorption: Number((data.absorption || 0).toFixed(1)),
      armorToughnessFactor: Number((data.armorToughnessFactor || 1.0).toFixed(2)),
      regenBonus: Number((data.regenBonus || 0).toFixed(1)),
      effectiveShieldBuffer: Number((data.effectiveShieldBuffer || 0).toFixed(1)),
      shieldDisabled: Boolean(data.shieldDisabled),
      splashPotCount: inv.splashPotCount || 0,
      totemCount: inv.totemCount || 0,
      gapCount: inv.gapCount || 0,
      enemyHoldingAxe: Boolean(data.enemyHoldingAxe),
      isWinningTrade: Boolean(data.isWinningTrade),
      action: data.action || 'melee',
      escapeYaw: typeof data.escapeYaw === 'number' ? data.escapeYaw : null,
      eatRunningAway: Boolean(data.eatRunningAway),
      wantPreDisengageHit: Boolean(data.wantPreDisengageHit),
      waitingForKbDisengage: Boolean(data.waitingForKbDisengage),
      kbBoostActive: Boolean(data.kbBoostActive),
      wantsDisengage: Boolean(data.wantsDisengage),
      forceFlyoutDisengage: Boolean(data.forceFlyoutDisengage),
      allowCobwebPlace: Boolean(data.allowCobwebPlace),
      blocksCombatAttack: Boolean(data.blocksCombatAttack),
      blocksCombatMovement: Boolean(data.blocksCombatMovement),
      blocksCombatAim: Boolean(data.blocksCombatAim),
      wantPostEatFastAttack: now < this.postEatBufferUntil,
      inGapPunish: now < this.gapPunishUntil,
      gapPunishNeedsCrits: now < this.gapPunishUntil && this.gapPunishCrits < 3,
      gapPunishNeedsSprintHit: now < this.gapPunishUntil && this.gapPunishCrits >= 3 && this.gapPunishNeedsSprint,
    };
    return this.metrics;
  }
}

module.exports = {
  HealingEngine,
  HealingContextHooks,
};

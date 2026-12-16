/**
 * MANDATORY REFERENCE: `../sword gamesense.txt`
 * Before modifying combat-adjacent healing, punish, or disengage timing here,
 * always reference `sword gamesense.txt` to ensure alignment with Sword PvP gamesense.
 */

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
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
   *  - LethalPopCheck: zero-tick Totem offhand controller (no Totem buffer inflation)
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
    this.detectedEnemyStrengthUntil = 0;

    // Shield & item cooldown trackers
    this.shieldCooldownUntil = 0;
    this.cobwebPlaceCooldownUntil = 0;

    // Server packet confirmation state (Rule III)
    this.serverFinishedUseAt = 0;
    this.serverMetadataStopAt = 0;

    // Active Gap State Machine (Rules I, II, III, IV)
    this.phase = 'IDLE'; // IDLE | DISENGAGING_GAP | EATING_GAP | POTTING | GAP_PUNISH
    this.eatHand = 'mainhand'; // 'mainhand' | 'offhand'
    this.eatStartedAt = 0;
    this.eatStartTick = 0;
    this.eatStartAbsorption = 0;
    this.eatStartGapCount = 0;
    this.eatSlotIndex = -1;
    this.eatRestoreSlot = -1;
    this.eatInitiatedUsing = false;
    this.lastGapEndedAt = 0;
    this.postEatSwordSwapAt = 0;
    this.postEatBufferUntil = 0;
    this.committedToGapUntil = 0;
    this.postGapCooldownUntil = 0;

    // Gap Punish (Rule I: enemy gaps < 2.6m -> 3 crits -> 1 falling sprint hit -> own gap)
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
    this.potAimPitch = -1.22;
    this.potDoubleQueued = false;
    this.potThrowsDone = 0;
    this.potFollowWithGap = false;
    this.lastPotSentAt = 0;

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
      action: 'melee',
      wantsDisengage: false,
      forceFlyoutDisengage: false,
      allowCobwebPlace: false,
      blocksCombatAttack: false,
      blocksCombatMovement: false,
      blocksCombatAim: false,
      wantPostEatFastAttack: false,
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
          } else if (this.phase === 'EATING_GAP' && this.eatInitiatedUsing && now - this.eatStartedAt >= 1350) {
            this.serverMetadataStopAt = now;
          }
        }
      }
    });

    this.bot.on('health', () => {
      this.sampleBotHealthDelta(Date.now());
    });

    this.bot.on('death', () => {
      this.reset();
    });

    this.bot.on('respawn', () => {
      this.reset();
    });
  }

  reset() {
    this.recentDamageEvents = [];
    this.lastObservedEffectiveHp = null;
    this.absorptionAmount = 0;
    this.detectedEnemyStrengthUntil = 0;
    this.shieldCooldownUntil = 0;
    this.serverFinishedUseAt = 0;
    this.serverMetadataStopAt = 0;
    this.phase = 'IDLE';
    this.potPhase = 'IDLE';
    this.eatHand = 'mainhand';
    this.eatStartedAt = 0;
    this.eatStartTick = 0;
    this.eatInitiatedUsing = false;
    this.postEatBufferUntil = 0;
    this.committedToGapUntil = 0;
    this.postGapCooldownUntil = 0;
    this.gapPunishUntil = 0;
    this.gapPunishStartedAt = 0;
    this.gapPunishLastSeenEatingAt = 0;
    this.gapPunishCrits = 0;
    this.gapPunishNeedsSprint = false;
    this.gapPunishReadyToEatUntil = 0;
    this.potDoubleQueued = false;
    this.potFollowWithGap = false;
    this.potThrowsDone = 0;
    if (this.bot?.utils) {
      this.bot.utils.setEatingState(false);
      this.bot.utils.isPotting = false;
    }
  }

  isBotUsingItem() {
    return Boolean(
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
      // Detect likely Strength II if a single melee blow hits hard
      if (delta >= 6.5) {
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

  getRegenIIBonus() {
    const effects = this.bot?.entity?.effects;
    if (!effects) return 0;

    // 1.20.2+ Regeneration ID is 9, legacy is 10
    const regenEffect =
      effects[9] ||
      effects[10] ||
      Object.values(effects).find((e) => {
        const reg = this.bot?.registry?.effects?.[e?.id];
        return reg && String(reg.name).toLowerCase().includes('regeneration');
      });

    if (!regenEffect) return 0;
    const amplifier = Number(regenEffect.amplifier ?? 0);
    const durationTicks = Number(regenEffect.duration ?? 0);
    // Regeneration II = amplifier >= 1, remaining duration > 3.0s (> 60 ticks)
    if (amplifier >= 1 && durationTicks > 60) {
      return 4.0;
    }
    return 0;
  }

  hasActiveStrengthOrPotKit(ctx) {
    // Only count observed Strength damage spikes from the opponent (never inflate enemy burst just because we carry pots)
    return Boolean(ctx.now < this.detectedEnemyStrengthUntil);
  }

  getEnemyHeldName(targetEntity) {
    return (
      targetEntity?.equipment?.[0]?.name ||
      targetEntity?.heldItem?.name ||
      ''
    );
  }

  getEnemyEatingOrPottingState(ctx) {
    const te = ctx.targetEntity;
    if (!te) return { isEating: false, isPotting: false };
    const handFlags = Number(te.metadata?.[8] ?? 0);
    const using = (handFlags & 0x01) !== 0;
    const activeOffhand = (handFlags & 0x02) !== 0;
    const activeItemName = activeOffhand
      ? te.equipment?.[1]?.name || ''
      : te.equipment?.[0]?.name || te.heldItem?.name || '';

    const isGap = using && (activeItemName.includes('golden_apple') || activeItemName.includes('potion'));
    const isConsumable = using && Boolean(activeItemName) && (
      isGap ||
      activeItemName.includes('apple') ||
      activeItemName.includes('cooked_') ||
      activeItemName.includes('steak') ||
      activeItemName.includes('porkchop') ||
      activeItemName.includes('mutton') ||
      activeItemName.includes('chicken') ||
      activeItemName.includes('bread') ||
      activeItemName.includes('carrot') ||
      activeItemName.includes('potato') ||
      activeItemName.includes('melon') ||
      activeItemName.includes('berries') ||
      activeItemName.includes('bottle') ||
      activeItemName.includes('bucket') ||
      activeItemName.includes('stew') ||
      activeItemName.includes('soup') ||
      activeItemName.includes('chorus_fruit') ||
      activeItemName.includes('kelp')
    );
    const isPotting = activeItemName.includes('splash_potion');
    return {
      isEating: Boolean(isConsumable),
      isPotting: Boolean(isPotting),
    };
  }

  getInventoryCounts() {
    const items = this.bot?.inventory?.items?.() || [];
    const offHand = this.bot?.inventory?.slots?.[45] || null;

    let totemCount = offHand?.name?.includes('totem') ? 1 : 0;
    let gapCount = offHand?.name?.includes('golden_apple') ? (offHand.count || 1) : 0;
    const splashPots = this.bot?.utils?.getSplashHealingPotions?.() || [];

    for (const item of items) {
      if (!item?.name) continue;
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
    if (swordSlot !== -1 && typeof this.bot.setQuickBarSlot === 'function') {
      if (this.bot.quickBarSlot !== swordSlot) {
        this.bot.setQuickBarSlot(swordSlot);
      }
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

  getTotalGapCountInSlot(slotIndex) {
    if (slotIndex < 0) return 0;
    const item = this.bot?.inventory?.slots?.[slotIndex];
    if (!item?.name?.includes('golden_apple')) return 0;
    return item.count || 1;
  }

  triggerOffhandEquip(itemNameTarget) {
    const now = Date.now();
    if (this.offhandEquipInFlight || now - this.lastOffhandActionAt < 75) return;
    const offHand = this.bot?.inventory?.slots?.[45];

    if (itemNameTarget === 'totem') {
      if (offHand?.name?.includes('totem')) return;
      const totem = this.bot.inventory?.items?.().find((i) => i.name?.includes('totem'));
      if (!totem) return;
      this.offhandEquipInFlight = true;
      this.lastOffhandActionAt = now;
      this.bot.equip(totem, 'off-hand').catch(() => {}).finally(() => {
        this.offhandEquipInFlight = false;
      });
    } else if (itemNameTarget === 'shield') {
      if (offHand?.name === 'shield') return;
      const shield = this.bot.inventory?.items?.().find((i) => i.name === 'shield');
      if (!shield) return;
      this.offhandEquipInFlight = true;
      this.lastOffhandActionAt = now;
      this.bot.equip(shield, 'off-hand').catch(() => {}).finally(() => {
        this.offhandEquipInFlight = false;
      });
    }
  }

  /**
   * Begin Server-Confirmed Zero-Tick Fast-Gapping (Rule III).
   * Supports both offhand (slot 45, zero mainhand swap) and mainhand/hotbar gapples.
   */
  beginFastGapple(ctx) {
    if (this.phase === 'EATING_GAP') return true;
    const gap = this.getBestGapItem();
    if (!gap) return false;

    const now = ctx?.now || Date.now();
    this.committedToGapUntil = 0;

    // Offhand Gap (slot 45): eat directly via activateItem(true) without swapping sword out of mainhand!
    if (gap.slot === 45 || this.bot?.inventory?.slots?.[45] === gap) {
      this.eatHand = 'offhand';
      this.eatSlotIndex = 45;
      this.eatStartGapCount = gap.count || 1;
      this.eatStartAbsorption = this.getBotAbsorption();
      this.eatStartedAt = now;
      this.eatStartTick = this.combat.tickCount;
      this.eatInitiatedUsing = false;
      this.serverFinishedUseAt = 0;
      this.serverMetadataStopAt = 0;
      this.phase = 'EATING_GAP';
      this.bot.utils?.setEatingState?.(true);
      this.bot.activateItem(true);
      this.combat.debugLog('HEAL', `GAP_START (offhand, danger=${this.metrics.dangerScore.toFixed(2)})`);
      return true;
    }

    this.eatHand = 'mainhand';
    this.eatRestoreSlot = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : 0;

    if (gap.slot >= 36 && gap.slot <= 44 && typeof this.bot.setQuickBarSlot === 'function') {
      const quickIdx = gap.slot - 36;
      if (this.bot.quickBarSlot !== quickIdx) {
        this.bot.setQuickBarSlot(quickIdx);
      }
      this.eatSlotIndex = gap.slot;
      this.eatStartGapCount = gap.count || 1;
      this.eatStartAbsorption = this.getBotAbsorption();
      this.eatStartedAt = now;
      this.eatStartTick = this.combat.tickCount;
      this.eatInitiatedUsing = false;
      this.serverFinishedUseAt = 0;
      this.serverMetadataStopAt = 0;
      this.phase = 'EATING_GAP';
      this.bot.utils?.setEatingState?.(true);
      this.bot.activateItem(false);
      this.combat.debugLog('HEAL', `GAP_START (hotbar slot=${quickIdx}, danger=${this.metrics.dangerScore.toFixed(2)})`);
      return true;
    }

    // Main inventory fallback: equip to hand, then next tick activate
    this.phase = 'EATING_GAP';
    this.eatStartedAt = now;
    this.eatStartTick = this.combat.tickCount;
    this.eatStartAbsorption = this.getBotAbsorption();
    this.eatSlotIndex = -1;
    this.eatStartGapCount = gap.count || 1;
    this.eatInitiatedUsing = false;
    this.serverFinishedUseAt = 0;
    this.serverMetadataStopAt = 0;
    this.bot.utils?.setEatingState?.(true);

    this.bot.equip(gap, 'hand')
      .then(() => {
        if (this.phase === 'EATING_GAP') {
          const heldSlot = typeof this.bot.quickBarSlot === 'number' ? 36 + this.bot.quickBarSlot : -1;
          this.eatSlotIndex = heldSlot;
          this.eatStartGapCount = this.getTotalGapCountInSlot(heldSlot);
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
      this.combat.debugLog('HEAL', `GAP_CANCEL (${reason}, elapsed=${Date.now() - this.eatStartedAt}ms)`);
    }
    this.phase = 'IDLE';
    this.eatHand = 'mainhand';
    this.committedToGapUntil = 0;
    this.bot.utils?.setEatingState?.(false);
    if (!wasOffhand) {
      this.equipSwordFast();
    }
  }

  completeGapZeroTick() {
    const wasOffhand = this.eatHand === 'offhand';
    this.combat.debugLog('HEAL', `GAP_COMPLETE_ZERO_TICK (${wasOffhand ? 'offhand' : 'mainhand'}, elapsed=${Date.now() - this.eatStartedAt}ms)`);
    try {
      if (this.isBotUsingItem()) {
        this.bot.deactivateItem();
      }
    } catch (_) {}
    this.phase = 'IDLE';
    this.eatHand = 'mainhand';
    this.committedToGapUntil = 0;
    this.lastGapEndedAt = Date.now();
    this.postGapCooldownUntil = this.lastGapEndedAt + 900;
    this.bot.utils?.setEatingState?.(false);
    if (!wasOffhand) {
      this.equipSwordFast();
    }

    // Buffer W + Sprint + Attack on THIS SAME physics tick (Rule III)
    this.postEatBufferUntil = Date.now() + 180;
    this.bot.setControlState('back', false);
    this.bot.setControlState('forward', true);
    this.combat.setSprintState(true);
  }

  /**
   * Band 4 Velocity-Vectored Splash Pot (non-blocking tick-synced state machine).
   */
  startVectoredSplashPot(ctx, { bodyBlocked = false, doublePot = false, followWithGap = false } = {}) {
    const now = ctx.now;
    if (this.potPhase !== 'IDLE' || now < this.potCooldownUntil) return true;

    const pots = this.bot?.utils?.getSplashHealingPotions?.() || [];
    if (pots.length === 0) return false;

    const pot = pots[0];
    this.potRestoreSlot = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : 0;
    this.potStartedAt = now;
    this.potDoubleQueued = Boolean(doublePot && pots.length >= 2);
    this.potThrowsDone = 0;
    this.potFollowWithGap = Boolean(followWithGap);

    if (bodyBlocked) {
      // Case 2: HP <= 4.0 and enemy < 2.2m -> throw straight down (Minecraft pitch 90 deg = -PI/2) immediately!
      const curYaw = typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0;
      this.potAwayYaw = curYaw;
      this.potAimPitch = -Math.PI / 2;
      this.potThrowAt = now; // throw immediately after equip
      this.potPhase = 'THROWING';
    } else {
      // Case 1: Sprint-Jump away (180 deg yaw turn) + aim pitch ~65-75 deg down ahead of sprint vector
      const awayYaw = this.computeBestEscapeYaw(ctx);
      this.potAwayYaw = awayYaw;
      this.potAimPitch = -(70 * Math.PI / 180);
      this.potThrowAt = now + 50; // 1 tick for sprint-jump + 180 turn to register in SpectraPhysics
      this.potPhase = 'TURN_JUMP';
    }

    this.phase = 'POTTING';
    if (this.bot.utils) this.bot.utils.isPotting = true;

    if (pot.slot >= 36 && pot.slot <= 44 && typeof this.bot.setQuickBarSlot === 'function') {
      this.bot.setQuickBarSlot(pot.slot - 36);
    } else {
      this.bot.equip(pot, 'hand').catch(() => {
        this.finishPotSequence();
      });
    }

    this.combat.debugLog(
      'HEAL',
      `POT_START (${bodyBlocked ? 'DOWN_90' : 'VECTORED_AWAY_70'}, pots=${pots.length}, danger=${this.metrics.dangerScore.toFixed(2)})`
    );
    return true;
  }

  computeBestEscapeYaw(ctx) {
    const botPos = ctx.botPos;
    const tgtPos = ctx.targetPos;
    if (!botPos || !tgtPos) {
      return typeof this.bot.entity?.yaw === 'number' ? this.bot.entity.yaw : 0;
    }
    const baseAwayYaw = Math.atan2(-(botPos.x - tgtPos.x), -(botPos.z - tgtPos.z));
    // Check straight away vs +/- 35 deg to avoid backing straight into a wall
    if (!this.combat.probeDirection) return baseAwayYaw;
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

  stepPotStateMachine(ctx) {
    if (this.potPhase === 'IDLE') return false;
    const now = ctx.now;

    // Safety timeout
    if (now - this.potStartedAt > 1100) {
      this.finishPotSequence();
      return false;
    }

    const bodyBlocked = this.potAimPitch < -1.5;

    // Movement & Aim while potting
    if (!bodyBlocked) {
      this.bot.setControlState('back', false);
      this.bot.setControlState('left', false);
      this.bot.setControlState('right', false);
      this.bot.setControlState('sneak', false);
      this.bot.setControlState('forward', true);
      this.combat.setSprintState(true);
      this.bot.setControlState('jump', Boolean(ctx.botOnGround || ctx.botInWater));
      this.bot.look(this.potAwayYaw, this.potAimPitch, true);
    } else {
      this.bot.look(this.potAwayYaw, -Math.PI / 2, true);
    }

    if (this.potPhase === 'TURN_JUMP') {
      if (now >= this.potThrowAt) {
        this.potPhase = 'THROWING';
      } else {
        return true;
      }
    }

    if (this.potPhase === 'THROWING') {
      const pots = this.bot?.utils?.getSplashHealingPotions?.() || [];
      const heldName = this.bot.heldItem?.name || '';
      if (!heldName.includes('splash_potion')) {
        if (pots.length === 0) {
          this.finishPotSequence();
          return false;
        }
        const pot = pots[0];
        if (pot.slot >= 36 && pot.slot <= 44 && typeof this.bot.setQuickBarSlot === 'function') {
          this.bot.setQuickBarSlot(pot.slot - 36);
          // Wait 1 tick for SpectraPhysics held_item_slot sync before firing use_item
          if (now - this.potStartedAt < 45) return true;
        } else {
          return true;
        }
      }

      if (now - this.lastPotSentAt >= 110) {
        this.lastPotSentAt = now;
        this.bot.activateItem(false);
        this.bot.deactivateItem();
        this.potThrowsDone += 1;
        this.combat.debugLog('HEAL', `POT_THROWN #${this.potThrowsDone} (hp=${(this.bot.health ?? 20).toFixed(1)})`);

        if (this.potDoubleQueued && this.potThrowsDone < 2 && pots.length >= 2) {
          this.potPhase = 'TURN_JUMP';
          this.potThrowAt = now + 150; // Wait 3 ticks so sprint-jump carries forward into 2nd pot throw
          return true;
        }
        this.potPhase = 'RESTORE';
        this.potRestoreAt = now + 60;
      }
      return true;
    }

    if (this.potPhase === 'RESTORE') {
      if (now >= this.potRestoreAt) {
        this.finishPotSequence();
        return false;
      }
      return true;
    }

    return true;
  }

  finishPotSequence() {
    const shouldFollowGap = this.potFollowWithGap;
    this.potPhase = 'IDLE';
    this.potDoubleQueued = false;
    this.potFollowWithGap = false;
    this.potCooldownUntil = Date.now() + 260;
    if (this.bot.utils) this.bot.utils.isPotting = false;
    if (this.phase === 'POTTING') this.phase = 'IDLE';
    this.equipSwordFast();
    this.combat.aimInitialized = false; // Snap yaw cleanly back toward opponent next tick

    if (shouldFollowGap && this.getBestGapItem()) {
      this.beginFastGapple({ now: Date.now() });
    }
  }

  recordBotCombatHit(wasCrit) {
    if (Date.now() < this.gapPunishUntil) {
      if (wasCrit) {
        this.gapPunishCrits += 1;
      } else if (this.gapPunishCrits >= 3 && this.gapPunishNeedsSprint) {
        this.gapPunishNeedsSprint = false;
        this.gapPunishUntil = 0;
        this.gapPunishReadyToEatUntil = Date.now() + 1800;
      }
    }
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
    const enemyHoldingAxe = Boolean(enemyHeldName.includes('axe') && !enemyHeldName.includes('pickaxe'));
    const shieldOnCooldown = now < this.shieldCooldownUntil;

    const offHandItem = this.bot.inventory?.slots?.[45] || null;
    const heldItem = this.bot.heldItem || null;
    const holdingShield = Boolean(offHandItem?.name === 'shield' || heldItem?.name === 'shield');
    const effectiveShieldBuffer = (holdingShield && !shieldOnCooldown && !enemyHoldingAxe) ? 4.0 : 0.0;

    // A. Effective Survival Buffer (NO Totem Inflation!)
    const effectiveSurvivalBuffer = Math.max(
      1.0,
      (hp + absorption) * armor.armorToughnessFactor + regenBonus + effectiveShieldBuffer
    );

    // B. Incoming Burst Risk
    const strengthMod = this.hasActiveStrengthOrPotKit(ctx) ? 1.5 : 1.0;
    const botInCobweb = Boolean(ctx.botInCobweb);
    let vulnerabilityMod = 1.0;
    if (botInCobweb) vulnerabilityMod *= 1.6;
    if (shieldOnCooldown) vulnerabilityMod *= 1.3;
    if (!ctx.botOnGround) vulnerabilityMod *= 1.25;

    const recentPressure = this.getRecentPressure(now);
    const dist = Number.isFinite(ctx.distance) ? ctx.distance : 99;
    const reach = Number.isFinite(ctx.reachDist) ? ctx.reachDist : dist;
    const enemyState = this.getEnemyEatingOrPottingState(ctx);
    const enemyApproaching = this.combat.ai?.isTargetApproaching?.(ctx.botPos, ctx.targetEntity, ctx.targetVel) ?? false;
    const enemyRetreating = this.combat.ai?.isTargetRetreating?.(ctx.botPos, ctx.targetEntity, ctx.targetVel) ?? false;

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
    const maxSingleHitBurst = (armor.baseEnemyCrit * strengthMod * vulnerabilityMod) * 1.15;
    const lethalPopCheck = Boolean(
      ((hp + absorption) * armor.armorToughnessFactor <= maxSingleHitBurst && dist <= 4.5) ||
      dangerScore >= tCrit ||
      (botInCobweb && dist < 3.5 && hp <= 12.0)
    );

    if (lethalPopCheck && inv.totemCount > 0) {
      this.triggerOffhandEquip('totem');
    } else if (dangerScore < 0.60 && !lethalPopCheck) {
      // Only swap Shield back to offhand when DangerScore < 0.60 and not intentionally holding/eating an offhand gapple
      if (
        this.bot.utils?.hasShield?.() &&
        offHandItem?.name !== 'shield' &&
        !offHandItem?.name?.includes('golden_apple') &&
        this.phase !== 'EATING_GAP'
      ) {
        this.triggerOffhandEquip('shield');
      }
    }

    const band = dangerScore < 0.35 ? 1 : dangerScore < 0.70 ? 2 : dangerScore < tCrit ? 3 : 4;
    if (`${band}` !== this.lastDebugBand && now - this.lastDebugBandAt > 300) {
      this.lastDebugBand = `${band}`;
      this.lastDebugBandAt = now;
      this.combat.debugLog(
        'HEAL_BAND',
        `B${band} danger=${dangerScore.toFixed(2)}/${tCrit.toFixed(2)} hp=${hp.toFixed(1)}+${absorption.toFixed(1)} buf=${effectiveSurvivalBuffer.toFixed(1)} risk=${incomingBurstRisk.toFixed(1)} lethalPop=${lethalPopCheck ? 1 : 0} dist=${dist.toFixed(2)}`
      );
    }

    // Step 0: Continue active Splash Pot state machine if running
    if (this.potPhase !== 'IDLE') {
      const busy = this.stepPotStateMachine(ctx);
      if (busy) {
        return this.publishMetrics({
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
          action: 'potting',
          wantsDisengage: false,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAttack: true,
          blocksCombatMovement: true,
          blocksCombatAim: true,
        });
      }
    }

    // Compute enemy weapon readiness for Universal Rule IV
    const enemySwingAge = this.combat.ai?.lastTargetSwingAt > 0 ? now - this.combat.ai.lastTargetSwingAt : Infinity;
    const enemyCd = this.combat.ai?.opponentEstimatedCooldown || 625;
    const enemyWeaponReady = this.combat.ai?.lastTargetSwingAt === 0 || enemySwingAge >= enemyCd * 0.80;

    // Step 1: Active Gapple State Machine (Rules III, IV)
    if (this.phase === 'EATING_GAP') {
      const eatElapsedMs = now - this.eatStartedAt;
      const eatTicks = this.combat.tickCount - this.eatStartTick;
      const curAbs = this.getBotAbsorption();
      const curSlotCount = this.eatSlotIndex >= 0 ? this.getTotalGapCountInSlot(this.eatSlotIndex) : 0;
      const stackDecremented =
        this.eatSlotIndex >= 0 && this.eatStartGapCount > 0 && curSlotCount < this.eatStartGapCount && eatElapsedMs >= 1150;
      const spectraStoppedUsing =
        this.eatInitiatedUsing && !this.bot?.spectra?.state?.using && eatElapsedMs >= 1450;

      // Rule III: Server-Confirmed Zero-Tick Fast-Gapping
      const serverConfirmed =
        (this.serverFinishedUseAt >= this.eatStartedAt && eatElapsedMs >= 1100) ||
        (this.serverMetadataStopAt >= this.eatStartedAt && eatElapsedMs >= 1350) ||
        (curAbs > this.eatStartAbsorption + 0.05 && eatElapsedMs >= 1100) ||
        stackDecremented ||
        spectraStoppedUsing;

      if (serverConfirmed) {
        this.completeGapZeroTick();
        return this.publishMetrics({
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
          action: 'post_eat_fast_attack',
          wantsDisengage: false,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAttack: false,
          blocksCombatMovement: false,
          blocksCombatAim: false,
        });
      }

      // Rule IV: Gap Hysteresis (Anti-Cancel Lock after > 12 ticks / 600ms)
      const inHysteresisLock = eatTicks > 12 || eatElapsedMs > 600;
      const emergencyBreach =
        dist < 2.4 && enemyWeaponReady && (dangerScore >= tCrit || lethalPopCheck);

      if (emergencyBreach) {
        this.cancelGap('emergency_breach_band4');
        if (inv.totemCount > 0) this.triggerOffhandEquip('totem');
        if (inv.splashPotCount > 0) {
          this.startVectoredSplashPot(ctx, {
            bodyBlocked: hp <= 4.0 && dist < 2.2,
            doublePot: dangerScore >= tCrit && inv.splashPotCount >= 2,
          });
          return this.publishMetrics({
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
            action: 'potting',
            wantsDisengage: false,
            forceFlyoutDisengage: false,
            allowCobwebPlace: false,
            blocksCombatAttack: true,
            blocksCombatMovement: true,
            blocksCombatAim: true,
          });
        }
      } else if (!inHysteresisLock && dist < 2.35 && band === 1) {
        this.cancelGap('early_low_danger_breach');
      } else if (eatElapsedMs > 2350) {
        this.cancelGap('eat_timeout');
      } else {
        // Continue holding USE_ITEM while kiting cleanly (supports both offhand & mainhand)
        if (!this.isBotUsingItem() && eatElapsedMs > 120) {
          if (this.eatHand === 'offhand') {
            this.bot.activateItem(true);
          } else if (this.eatSlotIndex >= 36 && this.eatSlotIndex <= 44) {
            this.bot.activateItem(false);
          }
        }
        return this.publishMetrics({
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
          action: 'eating_gap',
          wantsDisengage: true,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAttack: true,
          blocksCombatMovement: false, // Combat.js handles mobile gap kiting when ctx.isEating is true
          blocksCombatAim: false,
        });
      }
    }

    // Step 1B: Committed Gap Disengage Latch — once we commit to running to eat a gap,
    // NEVER cancel the run and turn back just because regen ticked HP up or distance lowered DangerScore!
    if (now < this.committedToGapUntil && inv.gapCount > 0 && !botInCobweb) {
      if (hp <= 6.0 && dist < 2.2 && inv.splashPotCount > 0) {
        this.committedToGapUntil = 0;
        this.startVectoredSplashPot(ctx, {
          bodyBlocked: true,
          doublePot: inv.splashPotCount >= 2,
        });
        return this.publishMetrics({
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
          action: 'potting',
          wantsDisengage: false,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAttack: true,
          blocksCombatMovement: true,
          blocksCombatAim: true,
        });
      }

      if (dist >= 3.5 || enemyRetreating || enemyState.isEating) {
        if (this.beginFastGapple(ctx)) {
          return this.publishMetrics({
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
            action: 'eating_gap',
            wantsDisengage: true,
            forceFlyoutDisengage: false,
            allowCobwebPlace: false,
            blocksCombatAttack: true,
            blocksCombatMovement: false,
            blocksCombatAim: false,
          });
        }
      }

      return this.publishMetrics({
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
        action: 'band4_disengage_to_5m',
        wantsDisengage: true,
        forceFlyoutDisengage: reach <= 3.05,
        allowCobwebPlace: false,
        blocksCombatAttack: false,
        blocksCombatMovement: false,
        blocksCombatAim: false,
      });
    } else if (now >= this.committedToGapUntil) {
      this.committedToGapUntil = 0;
    }

    // Rule I: Check Opponent Gapping Close (< 2.6m) -> Cancel healing desire and run Gap Punish
    if (enemyState.isEating && dist < 2.6 && !botInCobweb) {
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
        ((this.combat.lastHurtAt || 0) >= this.gapPunishStartedAt ||
          (this.combat.ai?.lastTargetSwingAt || 0) >= this.gapPunishStartedAt);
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
      return this.publishMetrics({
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
        action: this.gapPunishCrits < 3 ? 'gap_punish_crits' : 'gap_punish_sprint_hit',
        wantsDisengage: false,
        forceFlyoutDisengage: false,
        allowCobwebPlace: false,
        blocksCombatAttack: false,
        blocksCombatMovement: false,
        blocksCombatAim: false,
      });
    }

    if (now < this.gapPunishReadyToEatUntil && inv.gapCount > 0 && !botInCobweb && dist >= 2.8) {
      if (this.beginFastGapple(ctx)) {
        this.gapPunishReadyToEatUntil = 0;
        return this.publishMetrics({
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
          action: 'eating_gap',
          wantsDisengage: true,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAttack: true,
          blocksCombatMovement: false,
          blocksCombatAim: false,
        });
      }
    }

    // === BAND 1: LOW DANGER (DangerScore < 0.35) ===
    // 100% Melee & Pressure. Healing completely locked.
    if (band === 1) {
      return this.publishMetrics({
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
        action: 'melee',
        wantsDisengage: false,
        forceFlyoutDisengage: false,
        allowCobwebPlace: false,
        blocksCombatAttack: false,
        blocksCombatMovement: false,
        blocksCombatAim: false,
      });
    }

    // === BAND 2: MEDIUM DANGER / OPPORTUNISTIC GAP ONLY (0.35 <= DangerScore < 0.70) ===
    // Never S-away or disengage from trades here — Combat/CombatAI handles 100% of melee!
    if (band === 2) {
      // 1. Symmetric Mirror Gap ONLY when actually hurt (hp <= 15.0) & outside immediate swing pocket (dist >= 3.4m)
      if ((enemyState.isEating || enemyState.isPotting) && hp <= 15.0 && dist >= 3.4 && inv.gapCount > 0 && !botInCobweb) {
        if (this.beginFastGapple(ctx)) {
          return this.publishMetrics({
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
            action: 'eating_gap',
            wantsDisengage: true,
            forceFlyoutDisengage: false,
            allowCobwebPlace: false,
            blocksCombatAttack: true,
            blocksCombatMovement: false,
            blocksCombatAim: false,
          });
        }
      }

      // 2. Trap Window Gap (enemy webbed/stunned & bot actually needs heal hp <= 15.0)
      const enemyTrapped = Boolean(ctx.targetInCobweb || ctx.shieldDisabled);
      if (enemyTrapped && dist >= 2.4 && dist <= 3.1 && inv.gapCount > 0 && !botInCobweb && hp <= 15.0) {
        if (this.beginFastGapple(ctx)) {
          return this.publishMetrics({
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
            action: 'eating_gap',
            wantsDisengage: false,
            forceFlyoutDisengage: false,
            allowCobwebPlace: false,
            blocksCombatAttack: true,
            blocksCombatMovement: false,
            blocksCombatAim: false,
          });
        }
      }

      // 3. Natural out-of-combat Saturation Refill ONLY if already >= 4.8m apart (NEVER disengage from melee!)
      const needsSaturation = (this.bot.food ?? 20) < 16 || (this.bot.foodSaturation ?? 5) <= 0.05;
      if (needsSaturation && inv.gapCount > 0 && !botInCobweb && (dist >= 4.8 || (dist >= 4.0 && enemyRetreating))) {
        if (this.beginFastGapple(ctx)) {
          return this.publishMetrics({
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
            action: 'eating_gap',
            wantsDisengage: true,
            forceFlyoutDisengage: false,
            allowCobwebPlace: false,
            blocksCombatAttack: true,
            blocksCombatMovement: false,
            blocksCombatAim: false,
          });
        }
      }

      return this.publishMetrics({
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
        action: 'melee',
        wantsDisengage: false,
        forceFlyoutDisengage: false,
        allowCobwebPlace: false,
        blocksCombatAttack: false,
        blocksCombatMovement: false,
        blocksCombatAim: false,
      });
    }

    // === BAND 3: HIGH DANGER (0.70 <= DangerScore < T_crit) ===
    if (band === 3) {
      // Branch B — Cobwebbed Override: only pot if actually low in web
      if (botInCobweb) {
        if (this.hooks.tryPearlEscape(ctx)) {
          return this.publishMetrics({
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
            action: 'pearl_hook',
            wantsDisengage: false,
            forceFlyoutDisengage: false,
            allowCobwebPlace: false,
            blocksCombatAttack: false,
            blocksCombatMovement: false,
            blocksCombatAim: false,
          });
        }
        if (inv.splashPotCount > 0 && hp <= 11.0) {
          this.startVectoredSplashPot(ctx, {
            bodyBlocked: true,
            doublePot: hp <= 6.5 && inv.splashPotCount >= 2,
          });
          return this.publishMetrics({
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
            action: 'potting',
            wantsDisengage: false,
            forceFlyoutDisengage: false,
            allowCobwebPlace: false,
            blocksCombatAttack: true,
            blocksCombatMovement: true,
            blocksCombatAim: true,
          });
        }
        return this.publishMetrics({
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
          action: 'melee',
          wantsDisengage: false,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAttack: false,
          blocksCombatMovement: false,
          blocksCombatAim: false,
        });
      }

      // Symmetric Mirror Check: enemy gapping far away (>= 3.4m) while bot is hurt (hp <= 14.5)
      if ((enemyState.isEating || enemyState.isPotting) && dist >= 3.4 && hp <= 14.5 && inv.gapCount > 0) {
        if (this.beginFastGapple(ctx)) {
          return this.publishMetrics({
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
            action: 'eating_gap',
            wantsDisengage: true,
            forceFlyoutDisengage: false,
            allowCobwebPlace: false,
            blocksCombatAttack: true,
            blocksCombatMovement: false,
            blocksCombatAim: false,
          });
        }
      }

      // Only trigger heal disengage in Band 3 if HP is actually low (<= 11.5); otherwise stay 100% in agro melee!
      if (hp <= 11.5 && inv.gapCount > 0 && (now >= this.postGapCooldownUntil || hp <= 7.0)) {
        this.committedToGapUntil = now + 2600;
        if (dist >= 3.5 || enemyRetreating || enemyState.isEating) {
          if (this.beginFastGapple(ctx)) {
            return this.publishMetrics({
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
              action: 'eating_gap',
              wantsDisengage: true,
              forceFlyoutDisengage: false,
              allowCobwebPlace: false,
              blocksCombatAttack: true,
              blocksCombatMovement: false,
              blocksCombatAim: false,
            });
          }
        }

        const allowWeb = this.tryPlaceDefensiveCobweb(ctx);
        return this.publishMetrics({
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
          action: 'band3_create_window',
          wantsDisengage: true,
          forceFlyoutDisengage: reach <= 3.05,
          allowCobwebPlace: allowWeb,
          blocksCombatAttack: false,
          blocksCombatMovement: false,
          blocksCombatAim: false,
        });
      }

      if (inv.splashPotCount > 0 && hp <= 10.5) {
        this.startVectoredSplashPot(ctx, {
          bodyBlocked: hp <= 4.0 && dist < 2.2,
          doublePot: false,
        });
        return this.publishMetrics({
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
          action: 'potting',
          wantsDisengage: false,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAttack: true,
          blocksCombatMovement: true,
          blocksCombatAim: true,
        });
      }

      // Healthy / mid-trade Band 3: zero interference — let Combat + CombatAI play full agro!
      return this.publishMetrics({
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
        action: 'melee',
        wantsDisengage: false,
        forceFlyoutDisengage: false,
        allowCobwebPlace: false,
        blocksCombatAttack: false,
        blocksCombatMovement: false,
        blocksCombatAim: false,
      });
    }

    // === BAND 4: CRITICAL / LETHAL RANGE (DangerScore >= T_crit) ===
    // Step 1: Zero-tick Totem already enforced above via LethalPopCheck
    // Step 2: Only pot/disengage when actually low HP (<= 11.5) or extreme lethal spike (danger >= tCrit + 0.30)
    const urgentBand4Heal = hp <= 11.5 || dangerScore >= tCrit + 0.30;
    if (!urgentBand4Heal) {
      return this.publishMetrics({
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
        action: 'melee',
        wantsDisengage: false,
        forceFlyoutDisengage: false,
        allowCobwebPlace: false,
        blocksCombatAttack: false,
        blocksCombatMovement: false,
        blocksCombatAim: false,
      });
    }

    if (dist < 3.5) {
      // GAPPLES ARE BANNED inside < 3.5m!
      if (inv.splashPotCount > 0) {
        const isCase2BodyBlocked = hp <= 4.0 && dist < 2.2;
        const shouldDoublePot = inv.splashPotCount >= 2 && (hp <= 7.5 || dangerScore >= tCrit + 0.25);
        this.startVectoredSplashPot(ctx, {
          bodyBlocked: isCase2BodyBlocked,
          doublePot: shouldDoublePot,
        });
        return this.publishMetrics({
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
          action: 'potting',
          wantsDisengage: false,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAttack: true,
          blocksCombatMovement: true,
          blocksCombatAim: true,
        });
      }

      // 0 Splash Pots remaining
      if (this.hooks.tryPearlEscape(ctx)) {
        return this.publishMetrics({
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
          action: 'pearl_hook',
          wantsDisengage: false,
          forceFlyoutDisengage: false,
          allowCobwebPlace: false,
          blocksCombatAttack: false,
          blocksCombatMovement: false,
          blocksCombatAim: false,
        });
      }

      // Fallback: defensive cobweb / KB sprint hit + flyout disengage to gap (latch commitment!)
      if (inv.gapCount > 0 && !botInCobweb) {
        this.committedToGapUntil = now + 2600;
      }
      const allowWeb = this.tryPlaceDefensiveCobweb(ctx);
      return this.publishMetrics({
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
        action: 'band4_kb_stall_disengage',
        wantsDisengage: !botInCobweb,
        forceFlyoutDisengage: !botInCobweb && reach <= 3.05,
        allowCobwebPlace: allowWeb,
        blocksCombatAttack: false,
        blocksCombatMovement: false,
        blocksCombatAim: false,
      });
    }

    // dist >= 3.5m in Band 4
    if (hp <= 8.0 && inv.splashPotCount > 0) {
      this.startVectoredSplashPot(ctx, {
        bodyBlocked: false,
        doublePot: false,
        followWithGap: inv.gapCount > 0,
      });
      return this.publishMetrics({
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
        action: 'potting',
        wantsDisengage: false,
        forceFlyoutDisengage: false,
        allowCobwebPlace: false,
        blocksCombatAttack: true,
        blocksCombatMovement: true,
        blocksCombatAim: true,
      });
    }

    // dist >= 3.5m & spacing safe -> latch commitment & consume Gapple IMMEDIATELY
    if (inv.gapCount > 0 && !botInCobweb && (now >= this.postGapCooldownUntil || hp <= 7.0)) {
      this.committedToGapUntil = now + 2600;
      if (dist >= 3.5 || enemyRetreating || enemyState.isEating) {
        if (this.beginFastGapple(ctx)) {
          return this.publishMetrics({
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
            action: 'eating_gap',
            wantsDisengage: true,
            forceFlyoutDisengage: false,
            allowCobwebPlace: false,
            blocksCombatAttack: true,
            blocksCombatMovement: false,
            blocksCombatAim: false,
          });
        }
      }
      return this.publishMetrics({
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
        action: 'band4_disengage_to_5m',
        wantsDisengage: true,
        forceFlyoutDisengage: false,
        allowCobwebPlace: false,
        blocksCombatAttack: false,
        blocksCombatMovement: false,
        blocksCombatAim: false,
      });
    }

    return this.publishMetrics({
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
      action: 'melee',
      wantsDisengage: false,
      forceFlyoutDisengage: false,
      allowCobwebPlace: false,
      blocksCombatAttack: false,
      blocksCombatMovement: false,
      blocksCombatAim: false,
    });
  }

  tryPlaceDefensiveCobweb(ctx) {
    const now = ctx.now || Date.now();
    if (now < this.cobwebPlaceCooldownUntil || !ctx.botPos || !ctx.targetPos) return false;
    if (ctx.distance < 2.2 || ctx.distance > 4.2 || ctx.botInCobweb || ctx.targetInCobweb) return false;
    const webItem = this.bot?.inventory?.items?.().find((i) => i.name === 'cobweb');
    if (!webItem || webItem.slot < 36 || webItem.slot > 44) return false;

    const mid = ctx.botPos.plus(ctx.targetPos).scaled(0.5);
    const groundPos = mid.floored().offset(0, -1, 0);
    const groundBlock = this.bot.blockAt?.(groundPos);
    const targetAirBlock = this.bot.blockAt?.(mid.floored());
    if (!groundBlock || groundBlock.boundingBox !== 'block' || !targetAirBlock || targetAirBlock.name !== 'air') {
      return false;
    }

    this.cobwebPlaceCooldownUntil = now + 2200;
    const prevSlot = typeof this.bot.quickBarSlot === 'number' ? this.bot.quickBarSlot : 0;
    try {
      this.bot.setQuickBarSlot(webItem.slot - 36);
      const { Vec3 } = require('vec3');
      if (typeof this.bot.spectra?.place === 'function') {
        Promise.resolve(this.bot.spectra.place(groundBlock.position, new Vec3(0, 1, 0), { item: webItem }))
          .catch(() => {})
          .finally(() => {
            try { this.bot.setQuickBarSlot(prevSlot); } catch (_) {}
          });
        return true;
      }
      this.bot.setQuickBarSlot(prevSlot);
    } catch (_) {
      try { this.bot.setQuickBarSlot(prevSlot); } catch (_) {}
    }
    return false;
  }

  publishMetrics(data) {
    const now = Date.now();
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
      action: data.action || 'melee',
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

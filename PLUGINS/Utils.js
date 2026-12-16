const sleep = (ms = 2000) => new Promise((resolve) => setTimeout(resolve, ms));

const WEAPON_TIER_ORDER = [
  'netherite',
  'diamond',
  'iron',
  'copper',
  'stone',
  'golden',
  'wooden',
];

// BuiltInRegistries.POTION default order (1.20.5 - 1.21.11)
const VANILLA_POTION_NAMES = [
  'water', 'mundane', 'thick', 'awkward',
  'night_vision', 'long_night_vision',
  'invisibility', 'long_invisibility',
  'leaping', 'long_leaping', 'strong_leaping',
  'fire_resistance', 'long_fire_resistance',
  'swiftness', 'long_swiftness', 'strong_swiftness',
  'slowness', 'long_slowness', 'strong_slowness',
  'turtle_master', 'long_turtle_master', 'strong_turtle_master',
  'water_breathing', 'long_water_breathing',
  'healing', 'strong_healing',
  'harming', 'strong_harming',
  'poison', 'long_poison', 'strong_poison',
  'regeneration', 'long_regeneration', 'strong_regeneration',
  'strength', 'long_strength', 'strong_strength',
  'weakness', 'long_weakness',
  'luck',
  'slow_falling', 'long_slow_falling',
  'wind_charged', 'weaving', 'oozing', 'infested',
];

// Effect IDs in MobEffects registry (0-based 1.20.2+, 1-based pre-1.20.2)
const KEYWORD_EFFECT_MATCHERS = {
  healing: { names: ['instant_health', 'healing'], zeroBasedId: 5, legacyId: 6 },
  regeneration: { names: ['regeneration'], zeroBasedId: 9, legacyId: 10 },
  fire: { names: ['fire_resistance'], zeroBasedId: 11, legacyId: 12 },
  fire_resistance: { names: ['fire_resistance'], zeroBasedId: 11, legacyId: 12 },
  swiftness: { names: ['speed', 'swiftness'], zeroBasedId: 0, legacyId: 1 },
  speed: { names: ['speed', 'swiftness'], zeroBasedId: 0, legacyId: 1 },
  strength: { names: ['strength'], zeroBasedId: 4, legacyId: 5 },
};

function getWeaponScore(itemName, preferSword = true) {
  if (!itemName) return -1;
  const isSword = itemName.includes('sword');
  const isAxe = itemName.includes('axe') && !itemName.includes('pickaxe');
  const isMace = itemName === 'mace';
  if (!isSword && !isAxe && !isMace) return -1;

  if (isMace) return 90;
  const tierIdx = WEAPON_TIER_ORDER.findIndex((tier) => itemName.includes(tier));
  const tierScore = tierIdx === -1 ? 0 : (WEAPON_TIER_ORDER.length - tierIdx) * 10;
  const typeBonus = preferSword ? (isSword ? 100 : 10) : (isAxe ? 100 : 10);
  return typeBonus + tierScore;
}

class Utils {
  /**
   * @param {import('mineflayer').Bot} bot
   */
  constructor(bot) {
    this.bot = bot;
    this.isEating = false;
    this.isPotting = false;
    this.bot.isEating = false;
    this.potionRegistryNames = null;
    this.lastServerConsumeAt = 0;

    if (bot?._client) {
      bot._client.on('registry_data', (packet) => {
        if (!/potion$/.test(String(packet?.id ?? ''))) return;
        if (Array.isArray(packet.entries) && packet.entries.length > 0) {
          this.potionRegistryNames = packet.entries.map((e) =>
            String(e?.key ?? e?.id ?? '').replace(/^minecraft:/, '').toLowerCase()
          );
        }
      });
      bot._client.on('entity_status', (packet) => {
        if (this.bot.entity && packet.entityId === this.bot.entity.id && packet.entityStatus === 9) {
          this.lastServerConsumeAt = Date.now();
        }
      });
    }
  }

  setEatingState(eating) {
    this.isEating = eating;
    this.bot.isEating = eating;
  }

  isUsingItem() {
    return Boolean(
      this.bot.spectra?.state?.using ||
      this.bot.usingHeldItem ||
      this.bot.isUsingHeldItem
    );
  }

  getBestWeapon(preferSword = true) {
    const items = this.bot.inventory.items();
    let best = null;
    let bestScore = -1;

    for (const item of items) {
      const score = getWeaponScore(item.name, preferSword);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  }

  getBestSword() {
    const items = this.bot.inventory.items();
    let best = null;
    let bestScore = -1;

    for (const item of items) {
      if (!item.name.includes('sword')) continue;
      const score = getWeaponScore(item.name, true);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  }

  getBestAxe() {
    const items = this.bot.inventory.items();
    let best = null;
    let bestScore = -1;

    for (const item of items) {
      if (!item.name.includes('axe') || item.name.includes('pickaxe')) continue;
      const score = getWeaponScore(item.name, false);
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }
    return best;
  }

  itemMatchesPotionKeyword(item, keyword) {
    if (!item?.name) return false;
    const isPotItem = item.name === 'potion' || item.name === 'splash_potion' || item.name === 'lingering_potion';
    if (!isPotItem) return false;

    const kw = String(keyword || '').toLowerCase();

    // 1. Legacy pre-1.20.5 NBT
    const nbtPotion = item.nbt?.value?.Potion?.value;
    if (typeof nbtPotion === 'string' && nbtPotion.toLowerCase().includes(kw)) {
      return true;
    }

    // 2. Modern 1.20.5 - 1.21.11 Data Components (potion_contents)
    const comp =
      item.componentMap?.get?.('potion_contents') ||
      item.components?.find?.((c) => c?.type === 'potion_contents');

    if (comp?.data) {
      const pid = comp.data.potionId ?? comp.data.potion;
      if (typeof pid === 'string' && pid.toLowerCase().includes(kw)) {
        return true;
      }
      if (typeof pid === 'number') {
        const regName = this.potionRegistryNames?.[pid] || VANILLA_POTION_NAMES[pid] || '';
        if (regName.includes(kw)) return true;
      }

      const cname = comp.data.customName;
      if (typeof cname === 'string' && cname.toLowerCase().includes(kw)) {
        return true;
      }

      const customEffects = comp.data.customEffects;
      if (Array.isArray(customEffects)) {
        const matcher = KEYWORD_EFFECT_MATCHERS[kw];
        for (const eff of customEffects) {
          const eid = eff?.id;
          if (typeof eid === 'string' && matcher?.names?.some((n) => eid.toLowerCase().includes(n))) {
            return true;
          }
          if (typeof eid === 'number' && matcher && (eid === matcher.zeroBasedId || eid === matcher.legacyId)) {
            return true;
          }
        }
      }
    }

    // 3. Fallback display/custom name inspection
    const disp = String(item.customName || item.displayName || '').toLowerCase();
    if (disp.includes(kw)) return true;

    return false;
  }

  getSplashHealingPotions() {
    return this.bot.inventory
      .items()
      .filter((item) => item.name === 'splash_potion' && this.itemMatchesPotionKeyword(item, 'healing'));
  }

  findPotion(keyword, splashOnly = false) {
    const items = this.bot.inventory.items();
    return items.find((item) => {
      if (splashOnly && item.name !== 'splash_potion') return false;
      return this.itemMatchesPotionKeyword(item, keyword);
    });
  }

  hasHealingPot() {
    return this.getSplashHealingPotions().length > 0 || Boolean(this.findPotion('healing'));
  }

  hasGap() {
    const offHand = this.bot.inventory.slots[45];
    if (offHand?.name === 'golden_apple' || offHand?.name === 'enchanted_golden_apple') return true;
    return Boolean(
      this.bot.inventory
        .items()
        .find((item) => item.name === 'golden_apple' || item.name === 'enchanted_golden_apple')
    );
  }

  hasTotem() {
    const offHand = this.bot.inventory.slots[45];
    if (offHand?.name?.includes('totem')) return true;
    return Boolean(this.bot.inventory.items().find((item) => item.name.includes('totem')));
  }

  hasShield() {
    const offHand = this.bot.inventory.slots[45];
    if (offHand?.name === 'shield') return true;
    return Boolean(this.bot.inventory.items().find((item) => item.name === 'shield'));
  }

  getKitProfile() {
    const sword = this.getBestSword();
    const axe = this.getBestAxe();
    const hasTotem = this.hasTotem();
    const hasShield = this.hasShield();
    const hasPots = this.getSplashHealingPotions().length > 0;
    const hasGaps = this.hasGap();

    return {
      primaryType: sword ? 'sword' : axe ? 'axe' : 'unarmed',
      hasSword: Boolean(sword),
      hasAxe: Boolean(axe),
      hasTotem,
      hasShield,
      hasPots,
      hasGaps,
      sword,
      axe,
    };
  }

  async equipWeapon(preferSword = true) {
    if (this.isUsingItem() && !this.bot.heldItem?.name?.includes('shield')) return;

    const best = this.getBestWeapon(preferSword);
    if (!best) return;

    if (this.bot.heldItem?.name === best.name && this.bot.heldItem?.slot === best.slot) {
      return;
    }

    if (best.slot >= 36 && best.slot <= 44 && typeof this.bot.setQuickBarSlot === 'function') {
      this.bot.setQuickBarSlot(best.slot - 36);
      return;
    }

    await this.bot.equip(best, 'hand');
  }

  async equipTotem() {
    const offHandItem = this.bot.inventory.slots[45];
    if (offHandItem?.name?.includes('totem')) return;

    const totem = this.bot.inventory.items().find((item) => item.name.includes('totem'));
    if (totem) {
      await this.bot.equip(totem, 'off-hand');
    }
  }

  async equipShield() {
    const offHandItem = this.bot.inventory.slots[45];
    if (offHandItem?.name === 'shield') return;

    const shield = this.bot.inventory.items().find((item) => item.name === 'shield');
    if (shield) {
      await this.bot.equip(shield, 'off-hand');
    }
  }

  async eatGap() {
    if (this.isUsingItem() || this.isEating) return;

    const offHand = this.bot.inventory.slots[45];
    const invGap =
      this.bot.inventory.items().find((item) => item.name === 'enchanted_golden_apple') ||
      this.bot.inventory.items().find((item) => item.name === 'golden_apple');

    let gap = invGap;
    let useOffhand = false;
    if (offHand?.name === 'enchanted_golden_apple') {
      gap = offHand;
      useOffhand = true;
    } else if (offHand?.name === 'golden_apple' && invGap?.name !== 'enchanted_golden_apple') {
      gap = offHand;
      useOffhand = true;
    }

    if (!gap) return;

    const startHp = this.bot.health ?? 20;
    const startFood = this.bot.food ?? 20;
    const startCount = gap.count || 1;
    const startedAt = Date.now();
    this.setEatingState(true);
    try {
      if (!useOffhand) {
        await this.bot.equip(gap, 'hand');
      }
      this.bot.activateItem(useOffhand);
      while (Date.now() - startedAt < 2200) {
        await sleep(50);
        const activeGap = useOffhand ? this.bot.inventory.slots[45] : this.bot.heldItem;
        if (!activeGap?.name?.includes('golden_apple')) break;
        const confirmedByPacket = this.lastServerConsumeAt >= startedAt && Date.now() - startedAt >= 1100;
        const confirmedByStack = (activeGap.count || 1) < startCount && Date.now() - startedAt >= 1150;
        const confirmedByStats =
          Date.now() - startedAt >= 1580 &&
          ((this.bot.health ?? 20) > startHp || (this.bot.food ?? 20) > startFood);
        if (confirmedByPacket || confirmedByStack || confirmedByStats) {
          break;
        }
      }
      this.bot.deactivateItem();
    } catch (err) {
      console.error(`[${this.bot.username}] Failed to eat golden apple:`, err?.message || err);
    } finally {
      this.setEatingState(false);
    }

    if (!useOffhand) {
      await this.equipWeapon(true);
    }
  }

  async throwPot(pot, delayMs = 70) {
    if (!pot || !this.bot.entity?.position) return;

    const downPos = this.bot.entity.position.offset(0, -1, 0);
    await this.bot.lookAt(downPos, true);

    await sleep(delayMs);
    await this.bot.equip(pot, 'hand');
    await sleep(55);
    this.bot.activateItem(false);
    this.bot.deactivateItem();
  }

  async throwHealingPot(options = {}) {
    const { silent = false } = options;
    if (this.isPotting || this.isEating) return false;

    const healingPotion = this.getSplashHealingPotions()[0] || this.findPotion('healing');
    if (!healingPotion) {
      if (!silent) {
        this.bot.chat('no healing potions returning..');
      }
      return false;
    }

    this.isPotting = true;
    try {
      await this.throwPot(healingPotion, 70);
      await this.equipWeapon(true);
      return true;
    } catch (err) {
      console.error(`[${this.bot.username}] Failed to throw healing potion:`, err?.message || err);
      return false;
    } finally {
      this.isPotting = false;
    }
  }

  async readyUp() {
    const potions = [
      this.findPotion('fire'),
      this.findPotion('swiftness'),
      this.findPotion('strength'),
    ].filter(Boolean);

    if (potions.length === 0) {
      this.bot.chat('No potions found.');
      return;
    }

    this.isPotting = true;
    try {
      for (const pot of potions) {
        await this.throwPot(pot, 85);
      }
      await this.equipWeapon(true);
    } catch (err) {
      console.error(`[${this.bot.username}] Failed during readyUp:`, err?.message || err);
    } finally {
      this.isPotting = false;
    }
  }

  generateRandom(maxLimit = 100) {
    return Math.floor(Math.random() * maxLimit);
  }
}

function loadUtils(bot) {
  bot.utils = new Utils(bot);
}

module.exports = loadUtils;
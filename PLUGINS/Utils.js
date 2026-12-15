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
  }

  setEatingState(eating) {
    this.isEating = eating;
    this.bot.isEating = eating;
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

  hasHealingPot() {
    return Boolean(this.findPotion('healing'));
  }

  hasGap() {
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
    const hasPots = this.hasHealingPot();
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
    if (this.bot.isUsingHeldItem) return;

    const best = this.getBestWeapon(preferSword);
    if (!best) return;

    if (this.bot.heldItem?.name === best.name && this.bot.heldItem?.slot === best.slot) {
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
    if (this.bot.isUsingHeldItem || this.isEating) return;

    const gap = this.bot.inventory
      .items()
      .find((item) => item.name === 'enchanted_golden_apple') ||
      this.bot.inventory.items().find((item) => item.name === 'golden_apple');

    if (!gap) return;

    const startHp = this.bot.health ?? 20;
    const startFood = this.bot.food ?? 20;
    this.setEatingState(true);
    try {
      await this.bot.equip(gap, 'hand');
      this.bot.activateItem(false);
      const startedAt = Date.now();
      while (Date.now() - startedAt < 1700) {
        await sleep(50);
        const held = this.bot.heldItem?.name || '';
        if (!held.includes('golden_apple')) break;
        if (
          Date.now() - startedAt >= 1580 &&
          ((this.bot.health ?? 20) > startHp || (this.bot.food ?? 20) > startFood)
        ) {
          break;
        }
      }
      this.bot.deactivateItem();
    } catch (err) {
      console.error(`[${this.bot.username}] Failed to eat golden apple:`, err?.message || err);
    } finally {
      this.setEatingState(false);
    }

    await this.equipWeapon(true);
  }

  async throwPot(pot, delayMs = 70) {
    if (!pot || !this.bot.entity?.position) return;

    const downPos = this.bot.entity.position.offset(0, -1, 0);
    await this.bot.lookAt(downPos, true);

    await sleep(delayMs);
    await this.bot.equip(pot, 'hand');
    await sleep(40);
    this.bot.activateItem();
    this.bot.deactivateItem();
  }

  findPotion(keyword) {
    return this.bot.inventory.items().find((item) => {
      const potionVal = item.nbt?.value?.Potion?.value;
      return typeof potionVal === 'string' && potionVal.includes(keyword);
    });
  }

  async throwHealingPot(options = {}) {
    const { silent = false } = options;
    if (this.isPotting || this.isEating) return false;

    const healingPotion = this.findPotion('healing');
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
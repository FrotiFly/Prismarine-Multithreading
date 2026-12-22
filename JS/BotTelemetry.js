const fs = require('fs');
const path = require('path');

const DEFAULT_MAX_DURABILITY = {
  // Swords
  wooden_sword: 59,
  golden_sword: 32,
  stone_sword: 131,
  copper_sword: 190,
  iron_sword: 250,
  diamond_sword: 1561,
  netherite_sword: 2031,
  // Axes
  wooden_axe: 59,
  golden_axe: 32,
  stone_axe: 131,
  copper_axe: 190,
  iron_axe: 250,
  diamond_axe: 1561,
  netherite_axe: 2031,
  // Pickaxes, shovels, hoes
  wooden_pickaxe: 59,
  golden_pickaxe: 32,
  stone_pickaxe: 131,
  iron_pickaxe: 250,
  diamond_pickaxe: 1561,
  netherite_pickaxe: 2031,
  wooden_shovel: 59,
  golden_shovel: 32,
  stone_shovel: 131,
  iron_shovel: 250,
  diamond_shovel: 1561,
  netherite_shovel: 2031,
  wooden_hoe: 59,
  golden_hoe: 32,
  stone_hoe: 131,
  iron_hoe: 250,
  diamond_hoe: 1561,
  netherite_hoe: 2031,
  // Armor
  leather_helmet: 55,
  leather_chestplate: 80,
  leather_leggings: 75,
  leather_boots: 65,
  chainmail_helmet: 165,
  chainmail_chestplate: 240,
  chainmail_leggings: 225,
  chainmail_boots: 195,
  golden_helmet: 77,
  golden_chestplate: 112,
  golden_leggings: 105,
  golden_boots: 91,
  iron_helmet: 165,
  iron_chestplate: 240,
  iron_leggings: 225,
  iron_boots: 195,
  diamond_helmet: 363,
  diamond_chestplate: 528,
  diamond_leggings: 495,
  diamond_boots: 429,
  netherite_helmet: 407,
  netherite_chestplate: 592,
  netherite_leggings: 555,
  netherite_boots: 481,
  turtle_helmet: 275,
  // Misc gear
  shield: 336,
  bow: 384,
  crossbow: 465,
  trident: 250,
  mace: 500,
  elytra: 432,
  flint_and_steel: 64,
};

const ENCHANT_ABBR = {
  sharpness: 'Sharp',
  smite: 'Smite',
  bane_of_arthropods: 'BoA',
  knockback: 'KB',
  fire_aspect: 'FA',
  looting: 'Loot',
  sweeping_edge: 'Sweep',
  sweeping: 'Sweep',
  protection: 'Prot',
  fire_protection: 'FireProt',
  blast_protection: 'BlastProt',
  projectile_protection: 'ProjProt',
  thorns: 'Thorns',
  respiration: 'Resp',
  depth_strider: 'DS',
  aqua_affinity: 'Aqua',
  feather_falling: 'FF',
  soul_speed: 'Soul',
  swift_sneak: 'SS',
  unbreaking: 'Unb',
  mending: 'Mend',
  efficiency: 'Eff',
  fortune: 'Fort',
  silk_touch: 'Silk',
  power: 'Power',
  punch: 'Punch',
  flame: 'Flame',
  infinity: 'Inf',
  quick_charge: 'QC',
  multishot: 'Multi',
  piercing: 'Pierce',
  density: 'Dens',
  breach: 'Breach',
  wind_burst: 'Wind',
  loyalty: 'Loyal',
  riptide: 'Rip',
  channeling: 'Chan',
  impaling: 'Imp',
};

const ROMAN_NUMERALS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

function toRoman(num) {
  const n = Number(num);
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < ROMAN_NUMERALS.length) return ROMAN_NUMERALS[n];
  return String(n);
}

function titleCaseName(rawName = '') {
  return String(rawName)
    .replace(/^minecraft:/, '')
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatEnchantLabel(name, level) {
  const clean = String(name || '').replace(/^minecraft:/, '').toLowerCase();
  const abbr = ENCHANT_ABBR[clean] || titleCaseName(clean);
  if (clean === 'mending' || clean === 'infinity' || clean === 'silk_touch' || clean === 'aqua_affinity' || clean === 'flame' || clean === 'multishot' || clean === 'channeling') {
    return Number(level) > 1 ? `${abbr} ${toRoman(level)}` : abbr;
  }
  const roman = toRoman(level);
  return roman ? `${abbr} ${roman}` : abbr;
}

function extractEnchants(item) {
  if (!item) return [];
  const rawEnchants = Array.isArray(item.enchants) ? item.enchants : [];
  const out = [];
  for (const enc of rawEnchants) {
    if (!enc || !enc.name) continue;
    const lvl = Number(enc.lvl ?? enc.level ?? 1);
    out.push({
      name: String(enc.name).replace(/^minecraft:/, ''),
      level: lvl,
      label: formatEnchantLabel(enc.name, lvl),
    });
  }

  // Fallback parse 1.21 component enchantments if item.enchants is empty
  if (out.length === 0 && Array.isArray(item.components)) {
    const encComp = item.components.find((c) => c?.type === 'enchantments');
    const entries = encComp?.data?.enchantments;
    if (Array.isArray(entries)) {
      for (const e of entries) {
        if (!e?.id) continue;
        const name = String(e.id).replace(/^minecraft:/, '');
        const lvl = Number(e.level || 1);
        out.push({ name, level: lvl, label: formatEnchantLabel(name, lvl) });
      }
    }
  }
  return out;
}

function extractPotionType(item) {
  if (!item) return null;
  const nbtPotion = item.nbt?.value?.Potion?.value;
  if (typeof nbtPotion === 'string' && nbtPotion) {
    return nbtPotion.replace(/^minecraft:/, '');
  }
  if (Array.isArray(item.components)) {
    const potComp = item.components.find((c) => c?.type === 'potion_contents');
    const potId = potComp?.data?.potionId || potComp?.data?.potion;
    if (typeof potId === 'string' && potId) {
      return potId.replace(/^minecraft:/, '');
    }
  }
  return null;
}

function extractDurability(item, registry = null) {
  if (!item || !item.name) return null;
  const cleanName = String(item.name).replace(/^minecraft:/, '');
  const max =
    Number(item.maxDurability) ||
    Number(registry?.itemsByName?.[cleanName]?.maxDurability) ||
    DEFAULT_MAX_DURABILITY[cleanName] ||
    0;
  if (!max || max <= 0) return null;

  let used = 0;
  if (typeof item.durabilityUsed === 'number' && Number.isFinite(item.durabilityUsed)) {
    used = item.durabilityUsed;
  } else if (typeof item.nbt?.value?.Damage?.value === 'number') {
    used = item.nbt.value.Damage.value;
  } else if (Array.isArray(item.components)) {
    const dmgComp = item.components.find((c) => c?.type === 'damage');
    if (typeof dmgComp?.data === 'number') {
      used = dmgComp.data;
    }
  }

  used = Math.max(0, Math.min(max, Math.round(used)));
  const current = Math.max(0, max - used);
  const pct = Number(((current / max) * 100).toFixed(1));
  const tone = pct <= 20 ? 'err' : pct <= 50 ? 'warn' : 'ok';

  return { current, max, used, pct, tone };
}

function classifyItemCategory(name = '') {
  const n = String(name).replace(/^minecraft:/, '').toLowerCase();
  if (n.endsWith('_sword')) return 'sword';
  if (n.endsWith('_axe')) return 'axe';
  if (n.endsWith('_helmet') || n === 'turtle_helmet') return 'helmet';
  if (n.endsWith('_chestplate') || n === 'elytra') return 'chestplate';
  if (n.endsWith('_leggings')) return 'leggings';
  if (n.endsWith('_boots')) return 'boots';
  if (n === 'shield') return 'shield';
  if (n === 'totem_of_undying') return 'totem';
  if (n === 'enchanted_golden_apple' || n === 'golden_apple') return 'gapple';
  if (n.includes('potion')) return 'potion';
  if (n === 'bow' || n === 'crossbow') return 'ranged';
  if (n.includes('arrow')) return 'arrow';
  if (n === 'cobweb') return 'cobweb';
  if (n === 'ender_pearl') return 'pearl';
  if (n === 'experience_bottle') return 'xp';
  if (n === 'mace' || n === 'trident' || n.endsWith('_spear')) return 'weapon';
  if (n.endsWith('_pickaxe') || n.endsWith('_shovel') || n.endsWith('_hoe')) return 'tool';
  return 'item';
}

function serializeItem(item, slotIndex, registry = null) {
  if (!item || !item.name) return null;
  const name = String(item.name).replace(/^minecraft:/, '');
  const count = Math.max(1, Number(item.count) || 1);
  const displayName = item.displayName ? String(item.displayName) : titleCaseName(name);
  const durability = extractDurability(item, registry);
  const enchants = extractEnchants(item);
  const potion = extractPotionType(item);
  const category = classifyItemCategory(name);

  return {
    slot: slotIndex,
    name,
    displayName,
    count,
    category,
    durability,
    enchants,
    potion,
  };
}

function summarizeInventory(slots = [], quickBarSlot = 0, registry = null) {
  const safeSlots = Array.isArray(slots) ? slots : [];
  const activeHotbarIndex =
    typeof quickBarSlot === 'number' && quickBarSlot >= 0 && quickBarSlot <= 8 ? quickBarSlot : 0;

  const armor = {
    helmet: serializeItem(safeSlots[5], 5, registry),
    chestplate: serializeItem(safeSlots[6], 6, registry),
    leggings: serializeItem(safeSlots[7], 7, registry),
    boots: serializeItem(safeSlots[8], 8, registry),
  };

  const offhand = serializeItem(safeSlots[45], 45, registry);

  const hotbar = [];
  for (let i = 0; i < 9; i++) {
    const slotNum = 36 + i;
    hotbar.push({
      hotbarIndex: i,
      slot: slotNum,
      active: i === activeHotbarIndex,
      item: serializeItem(safeSlots[slotNum], slotNum, registry),
    });
  }

  const main = [];
  for (let slotNum = 9; slotNum <= 35; slotNum++) {
    main.push({
      slot: slotNum,
      item: serializeItem(safeSlots[slotNum], slotNum, registry),
    });
  }

  const totals = {
    gapples: 0,
    enchantedGapples: 0,
    totems: 0,
    healingPots: 0,
    swiftPots: 0,
    strengthPots: 0,
    otherPots: 0,
    arrows: 0,
    cobwebs: 0,
    pearls: 0,
    xpBottles: 0,
    shields: 0,
  };

  const countIntoTotals = (serialized) => {
    if (!serialized) return;
    const { name, count, potion } = serialized;
    if (name === 'golden_apple') totals.gapples += count;
    else if (name === 'enchanted_golden_apple') totals.enchantedGapples += count;
    else if (name === 'totem_of_undying') totals.totems += count;
    else if (name === 'cobweb') totals.cobwebs += count;
    else if (name === 'ender_pearl') totals.pearls += count;
    else if (name === 'experience_bottle') totals.xpBottles += count;
    else if (name === 'shield') totals.shields += count;
    else if (name === 'arrow' || name === 'tipped_arrow' || name === 'spectral_arrow') totals.arrows += count;
    else if (name.includes('potion')) {
      const pot = String(potion || '').toLowerCase();
      if (pot.includes('healing') || pot.includes('regeneration')) totals.healingPots += count;
      else if (pot.includes('swiftness')) totals.swiftPots += count;
      else if (pot.includes('strength')) totals.strengthPots += count;
      else totals.otherPots += count;
    }
  };

  for (const h of hotbar) countIntoTotals(h.item);
  for (const m of main) countIntoTotals(m.item);
  countIntoTotals(offhand);

  const armorEntries = [
    ['Helmet', armor.helmet],
    ['Chestplate', armor.chestplate],
    ['Leggings', armor.leggings],
    ['Boots', armor.boots],
  ].filter(([, piece]) => piece && piece.durability);

  let armorDurabilityPct = null;
  let lowestArmorPiece = null;
  if (armorEntries.length > 0) {
    const sum = armorEntries.reduce((acc, [, p]) => acc + p.durability.pct, 0);
    armorDurabilityPct = Number((sum / armorEntries.length).toFixed(1));
    let lowest = armorEntries[0];
    for (const entry of armorEntries) {
      if (entry[1].durability.pct < lowest[1].durability.pct) {
        lowest = entry;
      }
    }
    lowestArmorPiece = {
      slotLabel: lowest[0],
      name: lowest[1].name,
      displayName: lowest[1].displayName,
      pct: lowest[1].durability.pct,
      current: lowest[1].durability.current,
      max: lowest[1].durability.max,
    };
  }

  return {
    activeHotbarIndex,
    armor,
    offhand,
    hotbar,
    main,
    totals,
    armorDurabilityPct,
    lowestArmorPiece,
  };
}

function roundNum(value, decimals = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Number(n.toFixed(decimals));
}

function collectBotTelemetry(bot) {
  if (!bot) return null;
  const combat = bot.combat || null;
  const ai = combat?.ai || null;
  const healing = combat?.healing || null;
  const targetSystem = bot.targetSystem || null;

  const health = typeof bot.health === 'number' ? roundNum(bot.health, 1) : null;
  const absorption = typeof healing?.absorptionAmount === 'number' ? roundNum(healing.absorptionAmount, 1) : 0;
  const food = typeof bot.food === 'number' ? roundNum(bot.food, 1) : null;
  const saturation = typeof bot.foodSaturation === 'number' ? roundNum(bot.foodSaturation, 1) : null;

  const pos = bot.entity?.position
    ? {
        x: roundNum(bot.entity.position.x, 2),
        y: roundNum(bot.entity.position.y, 2),
        z: roundNum(bot.entity.position.z, 2),
      }
    : null;
  const vel = bot.entity?.velocity
    ? {
        x: roundNum(bot.entity.velocity.x, 3),
        y: roundNum(bot.entity.velocity.y, 3),
        z: roundNum(bot.entity.velocity.z, 3),
      }
    : null;
  const speedHoriz = vel ? roundNum(Math.hypot(vel.x, vel.z) * 20, 2) : 0;
  const yawDeg = typeof bot.entity?.yaw === 'number' ? roundNum((bot.entity.yaw * 180) / Math.PI, 1) : 0;
  const pitchDeg = typeof bot.entity?.pitch === 'number' ? roundNum((bot.entity.pitch * 180) / Math.PI, 1) : 0;

  const pingMs = typeof bot.player?.ping === 'number' ? bot.player.ping : null;
  const inventory = summarizeInventory(bot.inventory?.slots, bot.quickBarSlot, bot.registry);

  const targetEntity = combat?.target || null;
  let targetDistance = null;
  let targetReach = null;
  if (bot.entity?.position && targetEntity?.position) {
    targetDistance = roundNum(bot.entity.position.distanceTo(targetEntity.position), 2);
    const eyeY = bot.entity.position.y + (bot.entity.eyeHeight ?? (bot.controlState?.sneak ? 1.27 : 1.62));
    const minX = targetEntity.position.x - 0.3;
    const maxX = targetEntity.position.x + 0.3;
    const minY = targetEntity.position.y;
    const maxY = targetEntity.position.y + 1.8;
    const minZ = targetEntity.position.z - 0.3;
    const maxZ = targetEntity.position.z + 0.3;
    const cx = Math.max(minX, Math.min(bot.entity.position.x, maxX));
    const cy = Math.max(minY, Math.min(eyeY, maxY));
    const cz = Math.max(minZ, Math.min(bot.entity.position.z, maxZ));
    targetReach = roundNum(Math.hypot(bot.entity.position.x - cx, eyeY - cy, bot.entity.position.z - cz), 2);
  }

  const landed = Number(combat?.landedSwings || 0);
  const missed = Number(combat?.missedSwings || 0);
  const totalSwings = landed + missed;
  const accuracyPct = totalSwings > 0 ? roundNum((landed / totalSwings) * 100, 1) : null;

  let cooldownPct = 100;
  try {
    if (typeof combat?.getCooldownProgress === 'function') {
      cooldownPct = Math.round(Math.max(0, Math.min(1, combat.getCooldownProgress())) * 100);
    }
  } catch (_) {}

  const secondaryCount = Array.isArray(targetSystem?.targets)
    ? Math.max(0, targetSystem.targets.length - (combat?.targetUsername ? 1 : 0))
    : 0;

  let weights = null;
  if (ai?.weights) {
    weights = {};
    for (const [k, v] of Object.entries(ai.weights)) {
      weights[k] = roundNum(v, 3);
    }
  }

  let bucketStats = null;
  if (ai?.bucketStats) {
    bucketStats = {};
    for (const [k, v] of Object.entries(ai.bucketStats)) {
      bucketStats[k] = {
        wins: Number(v?.wins || 0),
        losses: Number(v?.losses || 0),
      };
    }
  }

  const targetHandFlags = Number(targetEntity?.metadata?.[8] ?? 0);
  const targetUsingHand = (targetHandFlags & 0x01) !== 0;
  const targetActiveOffhand = (targetHandFlags & 0x02) !== 0;
  const targetActiveItem = targetActiveOffhand
    ? targetEntity?.equipment?.[1]?.name
    : targetEntity?.equipment?.[0]?.name || targetEntity?.heldItem?.name;
  const targetShielding = Boolean(targetUsingHand && targetActiveItem === 'shield');

  return {
    capturedAt: Date.now(),
    vitals: {
      health,
      maxHealth: 20,
      absorption,
      totalEffectiveHp: health !== null ? roundNum(health + absorption, 1) : null,
      food,
      saturation,
      xpLevel: typeof bot.experience?.level === 'number' ? bot.experience.level : 0,
      xpProgress: typeof bot.experience?.progress === 'number' ? roundNum(bot.experience.progress * 100, 1) : 0,
    },
    motion: {
      pos,
      vel,
      speedHoriz,
      yawDeg,
      pitchDeg,
      onGround: Boolean(bot.entity?.onGround),
      inWater: Boolean(bot.entity?.isInWater || bot.entity?.isInLava),
      isSprinting: Boolean(combat?.isSprinting || bot.controlState?.sprint),
      isEating: Boolean(bot.isEating),
      isPotting: Boolean(bot.utils?.isPotting),
      isUsingItem: Boolean(bot.isUsingHeldItem || bot.utils?.isUsingItem?.()),
      pingMs,
      dimension: String(bot.game?.dimension || 'overworld').replace(/^minecraft:/, ''),
      gamemode: String(bot.game?.gameMode || 'survival'),
    },
    controls: {
      forward: Boolean(bot.controlState?.forward),
      back: Boolean(bot.controlState?.back),
      left: Boolean(bot.controlState?.left),
      right: Boolean(bot.controlState?.right),
      sprint: Boolean(bot.controlState?.sprint),
      jump: Boolean(bot.controlState?.jump),
      sneak: Boolean(bot.controlState?.sneak),
    },
    inventory,
    combat: {
      inCombat: Boolean(combat?.inCombat),
      mode: combat?.mode || 'idle',
      ffaMode: Boolean(targetSystem?.ffaMode),
      swordState: ai?.swordState || 'ENGAGE_NEUTRAL',
      actionTag: ai?.lastActionTag || 'idle',
      debugMode: Boolean(combat?.debugMode),
      targetUsername: combat?.targetUsername || '',
      targetHp: typeof targetEntity?.health === 'number' ? roundNum(targetEntity.health, 1) : null,
      targetEstimatedHp: typeof ai?.targetEstimatedHp === 'number' ? roundNum(ai.targetEstimatedHp, 1) : null,
      targetDistance,
      targetReach,
      targetOnGround: Boolean(targetEntity?.onGround ?? true),
      targetShielding,
      secondaryTargets: secondaryCount,
      allies: Array.isArray(targetSystem?.allies) ? targetSystem.allies.slice(0, 8) : [],
      consecutiveHitsLanded: Number(combat?.consecutiveHitsLanded || 0),
      consecutiveHitsTaken: Number(combat?.consecutiveHitsTaken || 0),
      comboStreak: Number(combat?.comboStreak || 0),
      recentTradeBalance: Number(combat?.recentTradeBalance || 0),
      tradeCritsLanded: Number(combat?.tradeCritsLanded || 0),
      dCritChainCount: Number(combat?.dCritChainCount || 0),
      landedSwings: landed,
      missedSwings: missed,
      hitsTakenCount: Number(combat?.hitsTakenCount || 0),
      accuracyPct,
      cooldownPct,
      isBreakingShield: Boolean(combat?.isBreakingShield),
      healingPhase: healing?.phase || 'IDLE',
      dangerScore: typeof healing?.metrics?.dangerScore === 'number' ? roundNum(healing.metrics.dangerScore, 2) : 0,
      band: Number(healing?.metrics?.band || 1),
      lethalPopCheck: Boolean(healing?.metrics?.lethalPopCheck),
      shieldDisabled: Boolean(healing?.metrics?.shieldDisabled),
    },
    ai: {
      activeProfileUsername: ai?.activeProfileUsername || '',
      opponentStyle: ai?.opponentStyle || 'unknown',
      priorStyle: ai?.priorStyle || 'unknown',
      adaptedCounter: ai?.adaptedCounter || 'combo_dcrit_mastery',
      adaptationStage: Number(ai?.adaptationStage || 0),
      opponentEstimatedCooldown: Number(ai?.opponentEstimatedCooldown || 625),
      opponentJumpResetDetected: Boolean(ai?.opponentJumpResetDetected),
      mirrorDetected: Boolean(ai?.mirrorDetected),
      tradesWon: Number(ai?.tradesWon || 0),
      tradesLost: Number(ai?.tradesLost || 0),
      profileCount: ai?.opponentProfiles instanceof Map ? ai.opponentProfiles.size : 0,
      weights,
      bucketStats,
    },
  };
}

function summarizeBotForTable(telemetry, base = {}) {
  if (!telemetry) {
    return {
      health: null,
      absorption: 0,
      food: null,
      saturation: null,
      armorPct: null,
      lowestArmorPct: null,
      totems: 0,
      gapples: 0,
      healingPots: 0,
      inCombat: false,
      swordState: '--',
      actionTag: '--',
      targetUsername: '',
      targetDistance: null,
      comboStreak: 0,
      recentTradeBalance: 0,
      opponentStyle: '--',
      adaptedCounter: '--',
      debugMode: Boolean(base.debugMode),
      capturedAt: null,
    };
  }
  const inv = telemetry.inventory || {};
  const vit = telemetry.vitals || {};
  const cmb = telemetry.combat || {};
  const ai = telemetry.ai || {};
  return {
    health: vit.health,
    absorption: vit.absorption || 0,
    food: vit.food,
    saturation: vit.saturation,
    armorPct: inv.armorDurabilityPct ?? null,
    lowestArmorPct: inv.lowestArmorPiece?.pct ?? null,
    totems: inv.totals?.totems || 0,
    gapples: (inv.totals?.gapples || 0) + (inv.totals?.enchantedGapples || 0),
    healingPots: inv.totals?.healingPots || 0,
    inCombat: Boolean(cmb.inCombat),
    swordState: cmb.swordState || 'ENGAGE_NEUTRAL',
    actionTag: cmb.actionTag || '--',
    targetUsername: cmb.targetUsername || '',
    targetDistance: cmb.targetDistance ?? null,
    comboStreak: Number(cmb.comboStreak || 0),
    recentTradeBalance: Number(cmb.recentTradeBalance || 0),
    opponentStyle: ai.opponentStyle || 'unknown',
    adaptedCounter: ai.adaptedCounter || 'combo_dcrit_mastery',
    debugMode: Boolean(cmb.debugMode),
    capturedAt: telemetry.capturedAt || Date.now(),
  };
}

function formatOpponentProfiles(rawObj) {
  if (!rawObj || typeof rawObj !== 'object') return [];
  return Object.entries(rawObj)
    .map(([key, profile]) => {
      const won = Number(profile?.totalTradesWon || 0);
      const lost = Number(profile?.totalTradesLost || 0);
      const total = won + lost;
      const winRatePct = total > 0 ? roundNum((won / total) * 100, 1) : null;
      return {
        key,
        username: profile?.username || key,
        opponentStyle: profile?.opponentStyle || 'unknown',
        adaptedCounter: profile?.adaptedCounter || 'combo_dcrit_mastery',
        opponentEstimatedCooldown: Number(profile?.opponentEstimatedCooldown || 625),
        jumpResetDetected: Boolean(profile?.jumpResetDetected),
        roundsFought: Number(profile?.roundsFought || 0),
        totalTradesWon: won,
        totalTradesLost: lost,
        winRatePct,
        weights: profile?.weights || {},
        bucketStats: profile?.bucketStats || {},
        updatedAt: Number(profile?.updatedAt || 0),
      };
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

function readOpponentProfilesFile(filePath = path.join(__dirname, '..', 'JSONS', 'opponent_profiles.json')) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return formatOpponentProfiles(parsed);
  } catch (_) {
    return [];
  }
}

module.exports = {
  DEFAULT_MAX_DURABILITY,
  toRoman,
  titleCaseName,
  formatEnchantLabel,
  extractEnchants,
  extractPotionType,
  extractDurability,
  classifyItemCategory,
  serializeItem,
  summarizeInventory,
  collectBotTelemetry,
  summarizeBotForTable,
  formatOpponentProfiles,
  readOpponentProfilesFile,
};

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  toRoman,
  formatEnchantLabel,
  extractDurability,
  serializeItem,
  summarizeInventory,
  collectBotTelemetry,
  summarizeBotForTable,
  formatOpponentProfiles,
  readOpponentProfilesFile,
} = require('../JS/BotTelemetry.js');

test('toRoman and formatEnchantLabel convert PvP enchants accurately', () => {
  assert.equal(toRoman(5), 'V');
  assert.equal(toRoman(4), 'IV');
  assert.equal(formatEnchantLabel('sharpness', 5), 'Sharp V');
  assert.equal(formatEnchantLabel('minecraft:protection', 4), 'Prot IV');
  assert.equal(formatEnchantLabel('unbreaking', 3), 'Unb III');
  assert.equal(formatEnchantLabel('mending', 1), 'Mend');
});

test('extractDurability supports Mineflayer durabilityUsed, NBT Damage, and 1.21 components', () => {
  const sword = {
    name: 'diamond_sword',
    durabilityUsed: 156,
  };
  const d1 = extractDurability(sword);
  assert.equal(d1.max, 1561);
  assert.equal(d1.used, 156);
  assert.equal(d1.current, 1405);
  assert.equal(d1.pct, 90);
  assert.equal(d1.tone, 'ok');

  const nbtArmor = {
    name: 'netherite_boots',
    nbt: { value: { Damage: { value: 410 } } },
  };
  const d2 = extractDurability(nbtArmor);
  assert.equal(d2.max, 481);
  assert.equal(d2.current, 71);
  assert.equal(d2.tone, 'err');

  const compShield = {
    name: 'shield',
    components: [{ type: 'damage', data: 200 }],
  };
  const d3 = extractDurability(compShield);
  assert.equal(d3.max, 336);
  assert.equal(d3.current, 136);
  assert.equal(d3.tone, 'warn');
});

test('summarizeInventory maps armor, offhand, hotbar (active slot), main inventory, and combat totals', () => {
  const slots = new Array(46).fill(null);
  slots[5] = { name: 'netherite_helmet', count: 1, durabilityUsed: 7, enchants: [{ name: 'protection', lvl: 4 }] };
  slots[6] = { name: 'netherite_chestplate', count: 1, durabilityUsed: 59, enchants: [{ name: 'protection', lvl: 4 }] };
  slots[7] = { name: 'netherite_leggings', count: 1, durabilityUsed: 55, enchants: [{ name: 'protection', lvl: 4 }] };
  slots[8] = { name: 'netherite_boots', count: 1, durabilityUsed: 48, enchants: [{ name: 'feather_falling', lvl: 4 }] };

  slots[45] = { name: 'totem_of_undying', count: 1 };
  slots[36] = {
    name: 'diamond_sword',
    count: 1,
    durabilityUsed: 100,
    enchants: [
      { name: 'sharpness', lvl: 5 },
      { name: 'sweeping_edge', lvl: 3 },
    ],
  };
  slots[37] = { name: 'golden_apple', count: 16 };
  slots[38] = {
    name: 'splash_potion',
    count: 1,
    nbt: { value: { Potion: { value: 'minecraft:strong_healing' } } },
  };
  slots[9] = { name: 'totem_of_undying', count: 2 };
  slots[10] = {
    name: 'splash_potion',
    count: 1,
    components: [{ type: 'potion_contents', data: { potionId: 'minecraft:strong_swiftness' } }],
  };
  slots[11] = { name: 'cobweb', count: 12 };

  const summary = summarizeInventory(slots, 0);
  assert.equal(summary.activeHotbarIndex, 0);
  assert.equal(summary.hotbar.length, 9);
  assert.equal(summary.main.length, 27);
  assert.equal(summary.hotbar[0].active, true);
  assert.equal(summary.hotbar[0].item.name, 'diamond_sword');
  assert.equal(summary.hotbar[0].item.enchants[0].label, 'Sharp V');
  assert.equal(summary.offhand.name, 'totem_of_undying');
  assert.equal(summary.totals.totems, 3);
  assert.equal(summary.totals.gapples, 16);
  assert.equal(summary.totals.healingPots, 1);
  assert.equal(summary.totals.swiftPots, 1);
  assert.equal(summary.totals.cobwebs, 12);
  assert.ok(summary.armorDurabilityPct > 85 && summary.armorDurabilityPct < 99);
  assert.equal(summary.lowestArmorPiece.slotLabel, 'Chestplate');
});

test('collectBotTelemetry and summarizeBotForTable assemble full vitals, combat, controls, and AI weights', () => {
  const slots = new Array(46).fill(null);
  slots[5] = { name: 'diamond_helmet', count: 1, durabilityUsed: 36 };
  slots[36] = { name: 'diamond_sword', count: 1, durabilityUsed: 0 };
  slots[45] = { name: 'shield', count: 1, durabilityUsed: 50 };

  const mockBot = {
    health: 17.5,
    food: 19,
    foodSaturation: 12.4,
    quickBarSlot: 0,
    experience: { level: 12, progress: 0.45 },
    player: { ping: 68 },
    game: { dimension: 'minecraft:overworld', gameMode: 'survival' },
    entity: {
      position: { x: 12.34, y: 64.0, z: -8.5, distanceTo: () => 2.85 },
      velocity: { x: 0.12, y: 0, z: -0.05 },
      yaw: Math.PI / 2,
      pitch: 0.1,
      eyeHeight: 1.62,
      onGround: true,
    },
    controlState: {
      forward: true,
      back: false,
      left: true,
      right: false,
      sprint: true,
      jump: false,
      sneak: false,
    },
    inventory: { slots },
    targetSystem: { ffaMode: true, targets: ['Archerx5', 'Steve'], allies: ['hnn2'] },
    combat: {
      inCombat: true,
      mode: 'sword',
      targetUsername: 'Archerx5',
      target: {
        position: { x: 15.1, y: 64.0, z: -8.0 },
        health: 11.5,
        onGround: true,
        metadata: { 8: 0 },
      },
      consecutiveHitsLanded: 3,
      consecutiveHitsTaken: 0,
      comboStreak: 3,
      recentTradeBalance: 2,
      tradeCritsLanded: 1,
      dCritChainCount: 1,
      landedSwings: 9,
      missedSwings: 2,
      hitsTakenCount: 4,
      isSprinting: true,
      debugMode: true,
      getCooldownProgress: () => 0.92,
      healing: {
        phase: 'IDLE',
        absorptionAmount: 4,
        metrics: { dangerScore: 0.28, band: 1, lethalPopCheck: false, shieldDisabled: false },
      },
      ai: {
        swordState: 'COMBO_HOLD',
        lastActionTag: 'd_crit_backstab',
        activeProfileUsername: 'Archerx5',
        opponentStyle: 'crit_spammer',
        priorStyle: 'crit_spammer',
        adaptedCounter: 'mirror_angle_delay',
        adaptationStage: 2,
        opponentEstimatedCooldown: 625,
        opponentJumpResetDetected: true,
        mirrorDetected: false,
        tradesWon: 5,
        tradesLost: 2,
        targetEstimatedHp: 11.5,
        opponentProfiles: new Map([['archerx5', {}]]),
        weights: { critAggro: 0.91, doubleCrit: 0.95 },
        bucketStats: { crit_chain: { wins: 3, losses: 1 } },
      },
    },
  };

  const telemetry = collectBotTelemetry(mockBot);
  assert.equal(telemetry.vitals.health, 17.5);
  assert.equal(telemetry.vitals.absorption, 4);
  assert.equal(telemetry.vitals.totalEffectiveHp, 21.5);
  assert.equal(telemetry.motion.pingMs, 68);
  assert.equal(telemetry.combat.swordState, 'COMBO_HOLD');
  assert.equal(telemetry.combat.actionTag, 'd_crit_backstab');
  assert.equal(telemetry.combat.accuracyPct, 81.8);
  assert.equal(telemetry.combat.cooldownPct, 92);
  assert.equal(telemetry.combat.secondaryTargets, 1);
  assert.equal(telemetry.ai.adaptedCounter, 'mirror_angle_delay');

  const summary = summarizeBotForTable(telemetry);
  assert.equal(summary.health, 17.5);
  assert.equal(summary.targetUsername, 'Archerx5');
  assert.equal(summary.swordState, 'COMBO_HOLD');
  assert.equal(summary.comboStreak, 3);
});

test('formatOpponentProfiles and readOpponentProfilesFile parse saved playstyle memory', () => {
  const list = formatOpponentProfiles({
    archerx5: {
      username: 'Archerx5',
      opponentStyle: 'crit_spammer',
      adaptedCounter: 'mirror_angle_delay',
      roundsFought: 4,
      totalTradesWon: 9,
      totalTradesLost: 3,
      jumpResetDetected: true,
      updatedAt: 2000,
    },
    player2: {
      username: 'Player2',
      opponentStyle: 'combo_heavy',
      roundsFought: 1,
      totalTradesWon: 1,
      totalTradesLost: 3,
      updatedAt: 1000,
    },
  });
  assert.equal(list.length, 2);
  assert.equal(list[0].username, 'Archerx5');
  assert.equal(list[0].winRatePct, 75);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bot-tel-'));
  const tmpFile = path.join(tmpDir, 'profiles.json');
  fs.writeFileSync(tmpFile, JSON.stringify({ testuser: { username: 'TestUser', roundsFought: 2 } }));
  const loaded = readOpponentProfilesFile(tmpFile);
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].username, 'TestUser');
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

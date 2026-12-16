const mineflayer = require('mineflayer');
const armorManager = require('mineflayer-armor-manager');
const { isMainThread, parentPort, workerData } = require('worker_threads');
const { Vec3 } = require('vec3');

const targetSystem = require('./JS/TargetSystem.js');
const combat = require('./JS/Combat.js');
const commonsense = require('./PLUGINS/CommonSense.js');
const utils = require('./PLUGINS/Utils.js');

/**
 * Fix Mineflayer 4.x dividing lpVec3 entity_velocity by 8000 on MC 1.21.9+ (1.21.11),
 * which otherwise shrinks server knockback & entity velocity to 1/8000th.
 */
function patchModernKnockbackVelocity(version) {
  try {
    const mcData = require('minecraft-data')(version);
    const velSchema = JSON.stringify(mcData?.protocol?.play?.toClient?.types?.packet_entity_velocity || '');
    if (velSchema.includes('lpVec3')) {
      const conv = require('mineflayer/lib/conversions');
      conv.fromNotchVelocity = (vel) => new Vec3(vel.x, vel.y, vel.z);
    }
  } catch (err) {
    console.warn('Could not inspect velocity protocol schema:', err?.message || err);
  }
}

function postStatus(type, payload = {}) {
  if (parentPort) {
    parentPort.postMessage({ type, ...payload });
  }
}

process.on('uncaughtException', (err) => {
  const message = err instanceof Error ? err.stack || err.message : String(err);
  console.error('Unhandled worker error:', message);
  postStatus('error', { error: err?.message || String(err) });
  process.exit(1);
});

process.on('unhandledRejection', (err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error('Unhandled worker rejection:', message);
  postStatus('error', { error: message });
});

async function startFfaMode(bot) {
  try {
    await bot.armorManager?.equipAll?.();
  } catch (_) {}
  await bot.utils.equipShield();
  await bot.utils.readyUp();
  await bot.utils.eatGap();
  await bot.utils.equipWeapon(true);

  const picked = bot.targetSystem.setFfaMode(true);
  bot.combat.startAttacking();
  if (picked) {
    bot.combat.targetUsername = picked;
    bot.combat.target = bot.players[picked]?.entity || null;
  }
}

function initBot() {
  const { username, host, port, version, ffa, debug, botIndex } = workerData;
  patchModernKnockbackVelocity(version);

  const bot = mineflayer.createBot({
    host,
    port: Number(port),
    username,
    version,
  });

  bot.loadPlugin(armorManager);
  bot.loadPlugin(commonsense);
  bot.loadPlugin(utils);
  bot.loadPlugin(targetSystem);
  bot.loadPlugin((loadedBot) => {
    combat(loadedBot);
    loadedBot.combat.setBotIdentity(botIndex);
    loadedBot.combat.onDebugLog = (entry) => {
      postStatus('debugLog', { username, entry });
    };
    loadedBot.combat.setDebugMode(Boolean(debug));
  });

  postStatus('botReady', { username });

  const emitWorkerMetrics = () => {
    const mem = process.memoryUsage();
    postStatus('metrics', {
      username,
      heapUsedMB: Number((mem.heapUsed / 1048576).toFixed(1)),
      heapTotalMB: Number((mem.heapTotal / 1048576).toFixed(1)),
      pingMs: typeof bot.player?.ping === 'number' ? bot.player.ping : null,
    });
  };
  emitWorkerMetrics();
  const metricsTimer = setInterval(emitWorkerMetrics, 2000);
  if (typeof metricsTimer.unref === 'function') metricsTimer.unref();

  bot.once('spawn', () => {
    postStatus('spawn', { username });

    if (ffa) {
      setTimeout(() => {
        if (!bot.combat.inCombat) {
          startFfaMode(bot).catch(() => {});
        }
      }, 1500);
    }

    bot.on('death', () => {
      bot.chat('darn');
      const keepFfa = Boolean(bot.targetSystem?.ffaPersistent);
      bot.combat.debugLog('WORKER', `Bot died (keepFfa=${keepFfa})`);
      bot.combat.stop(keepFfa);
    });

    bot.on('respawn', () => {
      if (bot.targetSystem?.ffaPersistent) {
        setTimeout(() => {
          if (bot.targetSystem?.ffaPersistent && !bot.combat.inCombat) {
            startFfaMode(bot).catch(() => {});
          }
        }, 800);
      }
    });

    bot.on('entitySpawn', (entity) => {
      if (bot.targetSystem?.ffaMode) {
        bot.targetSystem.onEntitySpawn(entity);
      }
    });

    bot.on('entityGone', (entity) => {
      if (bot.targetSystem?.ffaMode && entity?.type === 'player') {
        bot.targetSystem.removeTargetByEntity(entity);
        bot.targetSystem.syncFfaTargetsInSight();
      }
    });

    bot.on('entityHurt', (entity) => {
      bot.targetSystem.onEntityHurt(entity);
      bot.combat.onEntityHurt(entity);
    });

    bot.on('entitySwingArm', (entity) => {
      bot.targetSystem.onEntitySwing(entity);
      bot.combat.onEntitySwing(entity);
    });

    bot.on('entityDead', (entity) => {
      const remaining = bot.targetSystem.removeTargetByEntity(entity);
      if (!bot.combat.inCombat) return;

      if (bot.targetSystem.ffaMode) {
        bot.targetSystem.syncFfaTargetsInSight();
        return;
      }

      if (remaining === 0) {
        bot.chat('HAHHAH gg');
        bot.combat.stop();
      } else {
        bot.chat('1 down');
      }
    });

    bot.on('playerLeft', (player) => {
      const remaining = bot.targetSystem.removeTarget(player.username);
      if (!bot.combat.inCombat) return;

      if (bot.targetSystem.ffaMode) {
        bot.targetSystem.syncFfaTargetsInSight();
        return;
      }

      if (remaining === 0) {
        bot.combat.stop();
      }
    });

    bot.on('physicsTick', () => {
      bot.commonsense.start();
      bot.combat.tick();

      if (!bot.combat.inCombat && !bot.isEating && !bot.utils.isPotting) {
        const totalVitality = bot.health + bot.food + bot.foodSaturation;
        if (totalVitality < 30) {
          bot.utils.eatGap();
        }
      }
    });

    bot.on('forcedMove', () => {
      if (bot.combat?.debugMode) {
        const p = bot.entity?.position;
        const posStr = p ? `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}` : '?';
        bot.combat.debugLog('PHYSICS', `forcedMove pos=${posStr} colH=${Boolean(bot.entity?.isCollidedHorizontally)} onGround=${Boolean(bot.entity?.onGround)}`);
      }
    });
  });

  bot.on('chat', async (sender, message) => {
    if (sender === bot.username) return;

    const split = message.trim().split(/\s+/);
    if (split.length < 2) return;

    const [target, rawCmd, ...args] = split;
    if (target !== bot.username && target !== 'ALL') return;

    const cmd = rawCmd.toLowerCase();
    const player = args[0];

    switch (cmd) {
      case 'follow': {
        bot.combat.following = true;
        break;
      }

      case 'equip': {
        bot.armorManager.equipAll();
        break;
      }

      case 'execute': {
        if (!player) break;
        bot.chat('/clear');
        bot.chat(`/playerkits:kit claim ${player}`);
        break;
      }

      case 'kit': {
        const kitName = args.join(' ').trim();
        if (!kitName) break;
        bot.chat(`/kit claim ${kitName}`);
        break;
      }

      case 'stop': {
        if (bot.targetSystem) bot.targetSystem.ffaPersistent = false;
        bot.combat.debugLog('WORKER', `Stop command received from ${sender}`);
        bot.combat.stop(false);
        break;
      }

      case 'debug': {
        const arg = args[0]?.toLowerCase();
        const nextState =
          arg === 'on' || arg === 'true' || arg === '1'
            ? true
            : arg === 'off' || arg === 'false' || arg === '0'
              ? false
              : !bot.combat.debugMode;
        bot.combat.setDebugMode(nextState);
        bot.chat(`debug ${nextState ? 'on' : 'off'}`);
        break;
      }

      case 'rtp': {
        bot.chat('/rtp');
        break;
      }

      case 'test': {
        bot.utils.eatGap();
        break;
      }

      case 'ffa': {
        if (args[0]?.toLowerCase() === 'stop' || args[0]?.toLowerCase() === 'off') {
          if (bot.targetSystem) bot.targetSystem.ffaPersistent = false;
          bot.combat.debugLog('WORKER', 'FFA stopped');
          bot.combat.stop(false);
          break;
        }
        await startFfaMode(bot);
        bot.combat.debugLog('WORKER', `FFA started (target=${bot.combat.targetUsername || 'scanning'})`);
        break;
      }

      case 'addtarget': {
        for (const name of args) {
          if (bot.players[name]?.entity) {
            bot.targetSystem.addTarget(name);
          }
        }
        break;
      }

      case 'removetarget': {
        for (const name of args) {
          const remaining = bot.targetSystem.removeTarget(name);
          if (remaining === 0 && bot.combat.inCombat && !bot.targetSystem.ffaMode) {
            bot.combat.stop();
          }
        }
        break;
      }

      case 'ally': {
        for (const name of args) {
          bot.targetSystem.addAlly(name);
        }
        break;
      }

      case 'unally': {
        for (const name of args) {
          bot.targetSystem.removeAlly(name);
        }
        break;
      }

      case 'attack': {
        const requestedTargets = args.length > 0 ? args : [sender];
        const validTargets = requestedTargets.filter(
          (name) => name !== bot.username && Boolean(bot.players[name]?.entity)
        );

        if (validTargets.length === 0) {
          bot.chat('i aint gonna attack no ghost bruv');
          break;
        }

        if (!bot.combat.inCombat) {
          await bot.utils.equipShield();
          await bot.utils.readyUp();
          await bot.utils.eatGap();
          await bot.utils.equipWeapon(true);

          bot.combat.setTarget(validTargets);
          bot.combat.startAttacking();
          bot.combat.debugLog('WORKER', `Attack started targets=[${validTargets.join(', ')}]`);
        } else {
          for (const name of validTargets) {
            bot.targetSystem.addTarget(name);
          }
          bot.combat.debugLog('WORKER', `Added targets=[${validTargets.join(', ')}]`);
        }
        break;
      }

      default:
        bot.chat(`I do not know the command "${rawCmd}"`);
    }
  });

  bot.on('playerCollect', (collector) => {
    if (collector?.id === bot.entity?.id) {
      bot.armorManager.equipAll();
    }
  });

  bot.on('kicked', (reason) => {
    const formatted = typeof reason === 'string' ? reason : JSON.stringify(reason);
    console.log(`[${username}] Kicked:`, formatted);
    postStatus('kicked', { reason: formatted });
  });

  bot.on('end', (reason) => {
    console.log(`[${username}] Disconnected:`, reason);
    postStatus('end', { reason: reason || 'connection ended' });
  });

  bot.on('error', (err) => {
    const message = err?.message || String(err);
    console.error(`[${username}] Bot error:`, message);
    postStatus('error', { error: message });
  });
}

if (!isMainThread) {
  initBot();
}
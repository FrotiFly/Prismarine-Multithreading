const mineflayer = require('mineflayer');
const spectraPhysics = require('spectra-physics');
const armorManager = require('mineflayer-armor-manager');
const { isMainThread, parentPort, workerData } = require('worker_threads');
const { Vec3 } = require('vec3');

const targetSystem = require('./JS/TargetSystem.js');
const combat = require('./JS/Combat.js');
const commonsense = require('./PLUGINS/CommonSense.js');
const utils = require('./PLUGINS/Utils.js');
const { collectBotTelemetry } = require('./JS/BotTelemetry.js');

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
  const shortMsg = err?.message || String(err);
  const message = err instanceof Error ? err.stack || err.message : String(err);
  const transient = isTransientNetworkError(shortMsg);
  if (transient) {
    console.warn('Transient worker network error:', shortMsg);
  } else {
    console.error('Unhandled worker error:', message);
  }
  postStatus('error', { error: shortMsg, transient });
  process.exit(1);
});

process.on('unhandledRejection', (err) => {
  const message = err instanceof Error ? err.message : String(err);
  const transient = isTransientNetworkError(message);
  if (transient) {
    console.warn('Transient worker network rejection:', message);
  } else {
    console.error('Unhandled worker rejection:', message);
  }
  postStatus('error', { error: message, transient });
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

function isTransientNetworkError(msg = '') {
  return /ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|EPIPE|EAI_AGAIN|socketClosed/i.test(
    String(msg)
  );
}

function initBot() {
  const { username, host, port, version, ffa, debug, botIndex, password: configuredPassword } = workerData;
  const authPassword = configuredPassword || 'BotPass1234';
  patchModernKnockbackVelocity(version);

  const bot = mineflayer.createBot({
    host,
    port: Number(port),
    username,
    version,
    hideErrors: true,
    logErrors: false,
    plugins: {
      physics: spectraPhysics({
        turnSpeed: 180,
        autoEat: false,
        autoArmor: false,
        mlg: false,
      }),
    },
  });

  if (parentPort) {
    parentPort.on('message', (msg) => {
      if (msg?.type === 'disconnect') {
        try {
          bot.combat?.stop?.(false);
        } catch (_) {}
        try {
          bot.quit('Stopped from dashboard');
        } catch (_) {}
      } else if (msg?.type === 'setDebug') {
        const nextDebug = Boolean(msg.enabled);
        try {
          bot.combat?.setDebugMode?.(nextDebug);
          bot.combat?.debugLog?.('WORKER', `Debug mode ${nextDebug ? 'enabled' : 'disabled'} from dashboard`);
        } catch (_) {}
        emitTelemetryNow(true);
      }
    });
  }

  let authLoggedIn = false;
  let authAttempted = false;
  let lastAuthAttemptAt = 0;
  let lastAuthAction = '';
  let registerAttemptCount = 0;

  const triggerFfaIfNeeded = () => {
    if (!ffa || bot.combat?.inCombat) return;
    setTimeout(() => {
      if (!bot.combat?.inCombat) {
        startFfaMode(bot).catch(() => {});
      }
    }, 600);
  };

  const sendAuthCommand = (action, commandText, detail) => {
    const now = Date.now();
    if (action === lastAuthAction && now - lastAuthAttemptAt < 1200) return;
    if (now - lastAuthAttemptAt < 350) return;
    authAttempted = true;
    lastAuthAttemptAt = now;
    lastAuthAction = action;
    bot.chat(commandText);
    bot.combat?.debugLog('AUTH', detail);
    postStatus('auth', { username, detail });
  };

  const handleAuthMessage = (rawText) => {
    const clean = String(rawText || '').replace(/§[0-9a-fk-or]/gi, '').trim();
    if (!clean || /^<\w+>/.test(clean)) return;
    const lower = clean.toLowerCase();

    if (!authLoggedIn && clean.length <= 240) {
      bot.combat?.debugLog('AUTH_MSG', clean);
    }

    if (
      /successfully\s*(logged\s*in|registered)|you\s+(?:are\s+(?:now\s+)?logged\s*in|have\s+been\s+registered)|already\s+logged\s*in|login\s+successful|registration\s+successful/i.test(
        lower
      )
    ) {
      if (!authLoggedIn) {
        authLoggedIn = true;
        authAttempted = true;
        bot.combat?.debugLog('AUTH', `Authenticated: ${clean}`);
        postStatus('auth', { username, detail: 'Authenticated with AuthMe' });
        triggerFfaIfNeeded();
      }
      return;
    }

    if (authLoggedIn) return;

    if (/exceeded\s+the\s+maximum\s+number\s+of\s+registrations/i.test(lower)) {
      authAttempted = true;
      lastAuthAction = 'max-reg';
      lastAuthAttemptAt = Date.now() + 300000;
      postStatus('auth', { username, detail: 'Blocked by server max registrations per IP' });
      return;
    }

    if (/already\s+registered|account\s+already\s+exists|username\s+is\s+already\s+registered/i.test(lower)) {
      sendAuthCommand('login', `/login ${authPassword}`, 'Already registered, sending /login');
      return;
    }

    if (/(?:not|isn't|is\s+not|haven't)\s+registered|register\s+first|no\s+account/i.test(lower)) {
      registerAttemptCount += 1;
      const useSingle = registerAttemptCount % 2 === 0;
      const cmd = useSingle ? `/register ${authPassword}` : `/register ${authPassword} ${authPassword}`;
      sendAuthCommand('register', cmd, `Not registered, sending /register (${useSingle ? '1-arg' : '2-arg'})`);
      return;
    }

    if (
      lastAuthAction === 'register' &&
      /usage:\s*\/reg(?:ister)?\s+<\S+>\s*$/i.test(lower)
    ) {
      sendAuthCommand('register-single', `/register ${authPassword}`, 'Retrying /register with single password');
      return;
    }

    if (/\/reg(?:ister)?\b|please[,\s]+register|need\s+to\s+register|register\s+with\b/i.test(lower)) {
      registerAttemptCount += 1;
      const explicitlyTwoArgs = /\/reg(?:ister)?\s+<\S+>\s+<\S+>|confirm|repeat/i.test(lower);
      const explicitlyOneArg = /\/reg(?:ister)?\s+<\S+>(?:[.!]|\s|$)/i.test(lower) && !explicitlyTwoArgs;
      const useSingle = explicitlyOneArg || (!explicitlyTwoArgs && registerAttemptCount % 2 === 0);
      const cmd = useSingle ? `/register ${authPassword}` : `/register ${authPassword} ${authPassword}`;
      sendAuthCommand('register', cmd, `AuthMe prompt detected, sending /register (${useSingle ? '1-arg' : '2-arg'})`);
      return;
    }

    if (/\/l(?:ogin)?\b|please[,\s]+log\s*in|need\s+to\s+log\s*in|log\s*in\s+with\b/i.test(lower)) {
      sendAuthCommand('login', `/login ${authPassword}`, 'AuthMe prompt detected, sending /login');
    }
  };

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

  bot.on('messagestr', (message) => {
    handleAuthMessage(message);
  });

  bot.on('title', (text) => {
    handleAuthMessage(text);
  });

  postStatus('botReady', { username });

  let lastTelemetryEmitAt = 0;
  const emitTelemetryNow = (force = false) => {
    if (!bot.entity && !bot.inventory) return;
    const now = Date.now();
    if (!force && now - lastTelemetryEmitAt < 180) return;
    lastTelemetryEmitAt = now;
    try {
      const telemetry = collectBotTelemetry(bot);
      if (telemetry) {
        postStatus('telemetry', { username, telemetry });
      }
    } catch (_) {
      // Non-fatal telemetry read guard
    }
  };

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

  const telemetryTimer = setInterval(() => emitTelemetryNow(false), 450);
  if (typeof telemetryTimer.unref === 'function') telemetryTimer.unref();

  bot.once('spawn', () => {
    postStatus('spawn', { username });
    bot.utils?.equipWeapon?.(true)?.catch?.(() => {});
    emitTelemetryNow(true);

    bot.on('health', () => emitTelemetryNow(false));
    bot.on('playerCollect', () => setTimeout(() => emitTelemetryNow(false), 60));

    // Proactive AuthMe fallback if the server did not emit a prompt in chat/title yet
    setTimeout(() => {
      if (!authLoggedIn && !authAttempted) {
        sendAuthCommand('login', `/login ${authPassword}`, 'Proactive AuthMe /login on spawn');
      }
    }, 1000);

    if (ffa) {
      setTimeout(() => {
        if (!bot.combat.inCombat) {
          startFfaMode(bot).catch(() => {});
        }
      }, 2800);
    }

    bot.on('death', () => {
      bot.chat('darn');
      const keepFfa = Boolean(bot.targetSystem?.ffaPersistent);
      bot.combat.debugLog('WORKER', `Bot died (keepFfa=${keepFfa})`);
      bot.combat.stop(keepFfa);
    });

    bot.on('respawn', () => {
      bot.utils?.equipWeapon?.(true)?.catch?.(() => {});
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

      if (!bot.combat.inCombat && !bot.isEating && !bot.utils.isPotting && !bot.utils.isUsingItem()) {
        const totalVitality = bot.health + bot.food + bot.foodSaturation;
        if (totalVitality < 30) {
          bot.utils.eatGap();
        }
      }
    });

    bot.on('forcedMove', () => {
      bot.combat?.onForcedMove?.();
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
    const transient = isTransientNetworkError(message);
    if (transient) {
      console.warn(`[${username}] Transient connection error:`, message);
    } else {
      console.error(`[${username}] Bot error:`, message);
    }
    postStatus('error', { error: message, transient });
  });
}

if (!isMainThread) {
  initBot();
}
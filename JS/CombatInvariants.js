function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function advanceSprintResyncStage(stage, { playerSprinting = false, wasSprinting = false } = {}) {
  if (stage === 'need_stop') {
    return !wasSprinting ? 'need_start' : 'need_stop';
  }
  if (stage === 'need_start') {
    return playerSprinting && wasSprinting ? 'ok' : 'need_start';
  }
  return 'ok';
}

function isValidSwordCharge({
  category = 'sword',
  elapsedMs = 0,
  ticksSinceReset = Infinity,
  attackTicker = null,
  attackSpeed = 1.6,
  requireFullDamage = false,
  fallbackProgress = 1.0,
  delayThreshold = 0.95,
  fastThreshold = 0.91,
} = {}) {
  if (category !== 'sword') {
    return fallbackProgress >= (requireFullDamage ? delayThreshold : fastThreshold);
  }

  const speed = Number.isFinite(attackSpeed) && attackSpeed > 0 ? attackSpeed : 1.6;
  const fullDelayTicks = 20 / speed;
  if (typeof attackTicker === 'number' && Number.isFinite(attackTicker)) {
    const scale = clamp((attackTicker + 0.5) / fullDelayTicks, 0, 1);
    if (scale <= 0.90) return false;
    if (requireFullDamage && attackTicker < 12 && elapsedMs < 605) {
      return false;
    }
  }

  if (requireFullDamage) {
    return elapsedMs >= 594 && (ticksSinceReset >= 12 || elapsedMs >= 600);
  }

  if (Number.isFinite(ticksSinceReset)) {
    return ticksSinceReset >= 11 && elapsedMs >= 510;
  }
  return elapsedMs >= 548;
}

function canExecuteSwordAttack({
  isCritStrike = false,
  isShieldDisableSwap = false,
  heldCategory = 'sword',
  spectraAttackStrength = null,
  serverSprintActive = false,
  serverSprintStopped = true,
  sprintResyncStage = 'ok',
  justStoppedSprintThisTick = false,
  justStartedSprintThisTick = false,
  canSprint = true,
} = {}) {
  if (
    !isShieldDisableSwap &&
    heldCategory === 'sword' &&
    typeof spectraAttackStrength === 'number' &&
    Number.isFinite(spectraAttackStrength) &&
    spectraAttackStrength <= 0.90
  ) {
    return { ok: false, reason: 'undercharged_guard' };
  }

  if (isCritStrike) {
    if (!serverSprintStopped || justStoppedSprintThisTick) {
      return { ok: false, reason: 'crit_sprint_stop_guard' };
    }
    return { ok: true, reason: null };
  }

  if (!isShieldDisableSwap && canSprint) {
    if (sprintResyncStage === 'need_stop') {
      return { ok: false, reason: 'sprint_resync_stop' };
    }
    if (sprintResyncStage === 'need_start' || !serverSprintActive || justStartedSprintThisTick) {
      return { ok: false, reason: 'sprint_start_guard' };
    }
  }

  return { ok: true, reason: null };
}

function classifyActionBucket(tag, wasCritHit = false) {
  if (
    wasCritHit ||
    tag === 'lunge_dcrit' ||
    tag === 'strafe_dcrit' ||
    tag === 'strafe_flyout_crit' ||
    tag === 'flyout_crit' ||
    tag === 'flyout_lunge_uppercut' ||
    tag === 'double_crit' ||
    tag === 'dcrit_backstab' ||
    tag === 'p_crit' ||
    tag === 'nokb_crit' ||
    tag === 'uppercut' ||
    tag === 'agro_crit_spam' ||
    tag === 'lunge_crit_entry' ||
    tag === 'gap_punish_crits' ||
    tag === 'crit'
  ) {
    return 'crit_chain';
  }
  if (
    tag === 'delayed_sprint' ||
    tag === 'delayed_combo' ||
    tag === 'golden_kb_hold' ||
    tag === 'three_blocker' ||
    tag === 'sprint_sweep'
  ) {
    return 'delayed_combo';
  }
  if (
    tag === 'deflect_stun' ||
    tag === 'deflect_pick' ||
    tag === 's_tap_deflect' ||
    tag === 's_hold_deflect' ||
    tag === 'deflect_punish' ||
    tag === 'reverse_deflect' ||
    tag === 'sidesweep' ||
    tag === 'backsweep' ||
    tag === 'whiff_bait'
  ) {
    return 'deflect_strafe';
  }
  return 'fast_trade';
}

function sanitizeProfileStats(profile) {
  if (!profile || typeof profile !== 'object') return profile;
  const copy = { ...profile };
  const rounds = Math.max(0, Math.round(Number(copy.roundsFought) || 0));
  let won = Math.max(0, Math.round(Number(copy.totalTradesWon) || 0));
  let lost = Math.max(0, Math.round(Number(copy.totalTradesLost) || 0));

  const effectiveRounds = Math.max(1, rounds || 1);
  // Only trim clearly corrupt inflation; never wipe a long single duel (e.g. 121+ trades).
  const maxPlausibleTotal = Math.max(1200, effectiveRounds * 250);
  if (won + lost > maxPlausibleTotal) {
    const targetTotal = Math.max(rounds * 16, Math.min(effectiveRounds * 24, 320));
    const sum = won + lost;
    const ratioWon = sum > 0 ? won / sum : 0.5;
    won = Math.round(targetTotal * ratioWon);
    lost = Math.max(0, targetTotal - won);
  }

  copy.roundsFought = rounds;
  copy.totalTradesWon = won;
  copy.totalTradesLost = lost;
  return copy;
}

function computeProfileSaveDelta({
  prevProfile = null,
  username,
  opponentStyle = 'unknown',
  adaptedCounter = 'combo_dcrit_mastery',
  opponentEstimatedCooldown = 625,
  jumpResetDetected = false,
  savedJumpResetPrior = false,
  comboHitsWithoutNewJR = 0,
  weights = {},
  bucketStats = {},
  roundHadActivity = false,
  countedThisRound = false,
  tradesWon = 0,
  tradesLost = 0,
  flushedTradesWon = 0,
  flushedTradesLost = 0,
  now = Date.now(),
} = {}) {
  const prev = prevProfile ? sanitizeProfileStats(prevProfile) : null;
  const deltaRounds = roundHadActivity && !countedThisRound ? 1 : 0;
  const rawWon = roundHadActivity ? Math.max(0, Math.round(tradesWon)) : 0;
  const rawLost = roundHadActivity ? Math.max(0, Math.round(tradesLost)) : 0;
  const prevFlushedWon = Math.max(0, Math.round(flushedTradesWon || 0));
  const prevFlushedLost = Math.max(0, Math.round(flushedTradesLost || 0));
  const deltaWon = Math.max(0, rawWon - prevFlushedWon);
  const deltaLost = Math.max(0, rawLost - prevFlushedLost);

  const savedWeights = {};
  for (const [wk, wv] of Object.entries(weights || {})) {
    savedWeights[wk] = Number(clamp(Number(wv) || 0.5, 0.20, 0.99).toFixed(4));
  }

  const savedBuckets = {};
  for (const [bk, bVal] of Object.entries(bucketStats || {})) {
    savedBuckets[bk] = {
      wins: Number(clamp(bVal?.wins || 0, 0, 12).toFixed(2)),
      losses: Number(clamp(bVal?.losses || 0, 0, 12).toFixed(2)),
    };
  }

  const profile = sanitizeProfileStats({
    username: username || prev?.username || '',
    opponentStyle: opponentStyle !== 'unknown' ? opponentStyle : (prev?.opponentStyle || 'unknown'),
    adaptedCounter: adaptedCounter || prev?.adaptedCounter || 'combo_dcrit_mastery',
    opponentEstimatedCooldown: Math.round(opponentEstimatedCooldown || prev?.opponentEstimatedCooldown || 625),
    jumpResetDetected: Boolean(jumpResetDetected || (savedJumpResetPrior && comboHitsWithoutNewJR < 4)),
    weights: savedWeights,
    bucketStats: savedBuckets,
    roundsFought: (prev?.roundsFought || 0) + deltaRounds,
    totalTradesWon: (prev?.totalTradesWon || 0) + deltaWon,
    totalTradesLost: (prev?.totalTradesLost || 0) + deltaLost,
    updatedAt: now,
  });

  return {
    profile,
    deltaRounds,
    deltaWon,
    deltaLost,
    nextCountedThisRound: countedThisRound || deltaRounds > 0,
    nextFlushedTradesWon: prevFlushedWon + deltaWon,
    nextFlushedTradesLost: prevFlushedLost + deltaLost,
  };
}

function mergeProfilesWithDeltas(diskData = {}, memProfiles = new Map(), pendingDeltasByKey = new Map(), maxSaved = 200) {
  const merged = {};
  for (const [rawKey, diskVal] of Object.entries(diskData || {})) {
    if (!diskVal || typeof diskVal !== 'object') continue;
    const key = String(rawKey || diskVal.username || '').trim().toLowerCase();
    if (!key) continue;
    merged[key] = sanitizeProfileStats(diskVal);
  }

  for (const [key, rawMemProfile] of memProfiles.entries()) {
    if (!rawMemProfile || typeof rawMemProfile !== 'object') continue;
    const memProfile = sanitizeProfileStats(rawMemProfile);
    const diskProfile = merged[key];
    const delta = pendingDeltasByKey?.get?.(key) || { rounds: 0, won: 0, lost: 0 };

    if (!diskProfile) {
      merged[key] = memProfile;
      continue;
    }

    const memNewer = (memProfile.updatedAt || 0) >= (diskProfile.updatedAt || 0);
    const mergedWeights = {};
    const weightKeys = new Set([
      ...Object.keys(diskProfile.weights || {}),
      ...Object.keys(memProfile.weights || {}),
    ]);
    for (const wk of weightKeys) {
      const dw = diskProfile.weights?.[wk];
      const mw = memProfile.weights?.[wk];
      if (typeof dw === 'number' && typeof mw === 'number') {
        mergedWeights[wk] = Number(clamp(memNewer ? mw * 0.72 + dw * 0.28 : dw * 0.72 + mw * 0.28, 0.20, 0.99).toFixed(4));
      } else {
        mergedWeights[wk] = Number(clamp(typeof mw === 'number' ? mw : dw, 0.20, 0.99).toFixed(4));
      }
    }

    const mergedBuckets = {};
    const bucketKeys = new Set([
      ...Object.keys(diskProfile.bucketStats || {}),
      ...Object.keys(memProfile.bucketStats || {}),
    ]);
    for (const bk of bucketKeys) {
      const db = diskProfile.bucketStats?.[bk] || { wins: 0, losses: 0 };
      const mb = memProfile.bucketStats?.[bk] || { wins: 0, losses: 0 };
      mergedBuckets[bk] = {
        wins: Number(clamp(memNewer ? Math.max(mb.wins || 0, (mb.wins || 0) * 0.7 + (db.wins || 0) * 0.3) : Math.max(db.wins || 0, (db.wins || 0) * 0.7 + (mb.wins || 0) * 0.3), 0, 12).toFixed(2)),
        losses: Number(clamp(memNewer ? Math.max(mb.losses || 0, (mb.losses || 0) * 0.7 + (db.losses || 0) * 0.3) : Math.max(db.losses || 0, (db.losses || 0) * 0.7 + (mb.losses || 0) * 0.3), 0, 12).toFixed(2)),
      };
    }

    merged[key] = sanitizeProfileStats({
      username: memProfile.username || diskProfile.username,
      opponentStyle: memNewer && memProfile.opponentStyle !== 'unknown'
        ? memProfile.opponentStyle
        : (diskProfile.opponentStyle !== 'unknown' ? diskProfile.opponentStyle : memProfile.opponentStyle),
      adaptedCounter: memNewer
        ? (memProfile.adaptedCounter || diskProfile.adaptedCounter)
        : (diskProfile.adaptedCounter || memProfile.adaptedCounter),
      opponentEstimatedCooldown: memNewer
        ? (memProfile.opponentEstimatedCooldown || diskProfile.opponentEstimatedCooldown || 625)
        : (diskProfile.opponentEstimatedCooldown || memProfile.opponentEstimatedCooldown || 625),
      jumpResetDetected: Boolean(memNewer ? memProfile.jumpResetDetected : diskProfile.jumpResetDetected),
      weights: mergedWeights,
      bucketStats: mergedBuckets,
      roundsFought: Math.max(memProfile.roundsFought || 0, (diskProfile.roundsFought || 0) + (delta.rounds || 0)),
      totalTradesWon: Math.max(diskProfile.totalTradesWon || 0, (diskProfile.totalTradesWon || 0) + (delta.won || 0)),
      totalTradesLost: Math.max(diskProfile.totalTradesLost || 0, (diskProfile.totalTradesLost || 0) + (delta.lost || 0)),
      updatedAt: Math.max(memProfile.updatedAt || 0, diskProfile.updatedAt || 0),
    });
  }

  const entries = Object.entries(merged)
    .sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0))
    .slice(0, maxSaved);
  const trimmed = {};
  for (const [k, v] of entries) trimmed[k] = v;
  return trimmed;
}

function evaluateBucketStrategy({
  fastPerf = { total: 0, rate: 0.5 },
  delayPerf = { total: 0, rate: 0.5 },
  critPerf = { total: 0, rate: 0.5 },
  deflectPerf = { total: 0, rate: 0.5 },
  opponentStyle = 'unknown',
  critSuppressed = false,
} = {}) {
  const fastTradeFailing = fastPerf.total >= 2.2 && fastPerf.rate < 0.43;
  const critChainFailing = critPerf.total >= 2.2 && critPerf.rate < 0.40;
  const deflectThriving = deflectPerf.total >= 1.5 && deflectPerf.rate >= 0.50;
  const delayThriving = delayPerf.total >= 1.5 && delayPerf.rate >= 0.50;

  const scored = [
    { name: 'crit_chain', score: critPerf.total >= 1.5 ? critPerf.rate : 0.52 },
    { name: 'deflect_strafe', score: deflectPerf.total >= 1.5 ? deflectPerf.rate : 0.50 },
    { name: 'delayed_combo', score: delayPerf.total >= 1.5 ? delayPerf.rate : 0.49 },
    { name: 'fast_trade', score: fastPerf.total >= 1.5 ? fastPerf.rate : 0.50 },
  ].sort((a, b) => b.score - a.score);

  const bestBucket = scored[0].name;
  const overrideCritSuppression = Boolean(
    critSuppressed &&
    fastTradeFailing &&
    (critPerf.rate >= fastPerf.rate + 0.08 || opponentStyle === 'crit_spammer')
  );
  const preferThreeBlocker = Boolean(
    fastTradeFailing ||
    opponentStyle === 'combo_player' ||
    opponentStyle === 'crit_spammer' ||
    opponentStyle === 'nokb_brawler'
  );
  const preferOffAngleApproach = Boolean(
    fastTradeFailing ||
    deflectThriving ||
    opponentStyle === 'crit_spammer' ||
    opponentStyle === 'combo_player'
  );

  return {
    bestBucket,
    fastTradeFailing,
    critChainFailing,
    deflectThriving,
    delayThriving,
    overrideCritSuppression,
    preferThreeBlocker,
    preferOffAngleApproach,
  };
}

function canConsumeGap({
  now = 0,
  lastGapEndedAt = 0,
  postGapCooldownUntil = 0,
  cancelBackoffUntil = 0,
  hp = 20,
  absorption = 0,
  regenBonus = 0,
  hasSplashPots = false,
  emergency = false,
  reason = 'normal',
} = {}) {
  const isLethalNoPots = hp <= 5.5 && absorption <= 0.5 && !hasSplashPots;
  const sinceLastGap = lastGapEndedAt > 0 ? now - lastGapEndedAt : Infinity;

  // Prevent rapid re-eating right after an aborted/canceled gap
  if (now < cancelBackoffUntil && !isLethalNoPots) {
    return { ok: false, reason: 'cancel_backoff' };
  }

  // Do not chain-eat while Regen II or fresh Absorption hearts are already active
  if ((regenBonus > 0 || absorption >= 2.5) && !isLethalNoPots) {
    return { ok: false, reason: 'regen_or_abs_active' };
  }

  // Hard lethal override when nearly dead with zero splash pots and >= 4.5s since last gap
  if (isLethalNoPots && sinceLastGap >= 4500) {
    return { ok: true, reason: 'lethal_override' };
  }

  if (reason === 'saturation') {
    if (now < postGapCooldownUntil || sinceLastGap < 20000) {
      return { ok: false, reason: 'saturation_cooldown' };
    }
    return { ok: true, reason: null };
  }

  if (emergency) {
    if (sinceLastGap < 7500) {
      return { ok: false, reason: 'emergency_cooldown' };
    }
    return { ok: true, reason: null };
  }

  if (now < postGapCooldownUntil || sinceLastGap < 12000) {
    return { ok: false, reason: 'gap_cooldown' };
  }
  return { ok: true, reason: null };
}

function shouldAllowCritJump({
  cooldownProgress = 0,
  minCooldown = 0.22,
  groundedTicks = 0,
  msSinceLastJump = Infinity,
  inSprintReset = false,
  inWTap = false,
  inThreeBlocker = false,
  inDelayedSprintPause = false,
  wantsBackStep = false,
  isJumpReset = false,
  isFallingCritEntry = false,
} = {}) {
  if (isJumpReset) {
    return { ok: true, reason: null };
  }
  if (wantsBackStep) {
    return { ok: false, reason: 'backstep_no_jump' };
  }
  if (inThreeBlocker || inWTap || inDelayedSprintPause || inSprintReset) {
    return { ok: false, reason: 'spacing_reset_no_jump' };
  }
  if (groundedTicks < 1) {
    return { ok: false, reason: 'landing_recovery' };
  }
  if (msSinceLastJump < 110) {
    return { ok: false, reason: 'jump_debounce' };
  }
  const requiredCd = isFallingCritEntry ? Math.max(0.28, minCooldown) : minCooldown;
  if (cooldownProgress < requiredCd) {
    return { ok: false, reason: 'cooldown_too_early' };
  }
  return { ok: true, reason: null };
}

function computeHumanAimParams({
  distance = 4.0,
  cooldownProgress = 0,
  absErr = 0,
  isBackstab = false,
} = {}) {
  const close = distance < 3.0;
  const trackAlpha = isBackstab
    ? 0.94
    : cooldownProgress >= 0.84
      ? 0.88
      : close
        ? 0.80
        : cooldownProgress >= 0.74
          ? 0.74
          : 0.66;

  let stiffnessYaw = 0.48;
  let dampingYaw = 0.32;
  let maxStepYaw = 0.46;

  if (absErr > 0.65 && (distance < 3.40 || isBackstab)) {
    stiffnessYaw = 0.72;
    dampingYaw = 0.24;
    maxStepYaw = 1.28;
  } else if (absErr > 0.50) {
    stiffnessYaw = 0.62;
    dampingYaw = 0.26;
    maxStepYaw = 0.95;
  } else if (absErr > 0.18) {
    stiffnessYaw = 0.52;
    dampingYaw = 0.30;
    maxStepYaw = 0.56;
  } else if (cooldownProgress >= 0.78) {
    stiffnessYaw = 0.60;
    dampingYaw = 0.24;
    maxStepYaw = 0.44;
  }

  return { trackAlpha, stiffnessYaw, dampingYaw, maxStepYaw };
}

function shouldJumpWhileEating({
  botOnGround = false,
  botInWater = false,
  runningAway = false,
  distance = Infinity,
  canStepJump = false,
  wallBlocked = false,
} = {}) {
  if (botInWater) return true;
  if (!botOnGround) return false;
  if (canStepJump && !wallBlocked) return true;
  // Never bunny-hop backward while eating (avoids Rising KB & frantic jitter); sprint-jump forward to keep gaining distance up to 8.5m
  return Boolean(runningAway && !wallBlocked && distance < 8.5);
}

function classifyHurtDeflectAction({
  cooldownProgress = 0,
  hurtReach = Infinity,
  hasSTapDeflect = false,
  hasDeflectStrafe = false,
  justOnGround = false,
  suppressKbCancel = false,
  inJumpResetArc = false,
} = {}) {
  if (suppressKbCancel || !justOnGround || inJumpResetArc || !hasDeflectStrafe) {
    return 'none';
  }
  if (cooldownProgress >= 0.82 && hurtReach <= 3.00) {
    return 'deflect_stun';
  }
  if (hasSTapDeflect && cooldownProgress >= 0.56 && cooldownProgress < 0.82 && hurtReach <= 2.25) {
    return 's_tap_deflect';
  }
  return 'none';
}

function isAxeItemName(name) {
  return typeof name === 'string' && name.endsWith('_axe');
}

function isSwordItemName(name) {
  return typeof name === 'string' && name.endsWith('_sword');
}

function computeEvasiveStrafeSide(enemyAimOffset, fallbackSide = 'left') {
  if (typeof enemyAimOffset !== 'number' || !Number.isFinite(enemyAimOffset)) {
    return fallbackSide;
  }
  // Positive enemyAimOffset means enemy crosshair is off to our RIGHT, so cut LEFT (and vice versa).
  return enemyAimOffset > 0 ? 'left' : 'right';
}

function computeHurtTimerRemaining({
  now = 0,
  botPing = 0,
  lastConfirmedHitAt = 0,
  lastHitLandedOnTarget = 0,
  pendingSwingAt = 0,
  hurtTimerMs = 500,
  bufferMs = 15,
} = {}) {
  const safeBotPing = Math.max(0, Number(botPing) || 0);
  // Target ping does not change when our next hit arrives relative to server hurt immunity.
  const pingCompMs = Math.min(165, Math.floor(safeBotPing * 0.95));
  const serverHurtElapsed = lastConfirmedHitAt > 0 ? now - lastConfirmedHitAt : Infinity;
  const confirmedRem = Math.max(0, hurtTimerMs + bufferMs - pingCompMs - serverHurtElapsed);
  const localPendingWindow = safeBotPing >= 65 ? 115 : 140;
  if (pendingSwingAt > 0 && now - pendingSwingAt <= localPendingWindow) {
    return Math.max(confirmedRem, localPendingWindow - (now - pendingSwingAt));
  }
  if (lastConfirmedHitAt > 0) {
    return confirmedRem;
  }
  const elapsed = now - (lastHitLandedOnTarget || 0);
  return Math.max(0, hurtTimerMs + bufferMs - Math.min(85, Math.floor(pingCompMs * 0.55)) - elapsed);
}

function isWantsCritMode(ctx) {
  if (!ctx) return false;
  return Boolean(
    !ctx.useFallingSprintHit &&
    !ctx.stayGroundedForTrade &&
    (ctx.useAgroCritSpam ||
      ctx.useFallingCritEntry ||
      ctx.mode === 'crit' ||
      ctx.mode === 'doubleCrit' ||
      ctx.useLungeDCrit ||
      ctx.useFlyoutCrit ||
      ctx.useStrafeFlyoutCrit ||
      ctx.useFlyoutLungeUppercut ||
      ctx.useHopCrit ||
      ctx.usePCrit ||
      ctx.useUppercut)
  );
}

function shouldRecalculateTargetMotion({
  prevPos = null,
  nextPos = null,
  elapsedMs = 0,
  maxStaleMs = 150,
} = {}) {
  if (!prevPos || !nextPos) return { recalc: true, staleDecay: false };
  const movedDist = Math.hypot(
    (nextPos.x || 0) - (prevPos.x || 0),
    (nextPos.y || 0) - (prevPos.y || 0),
    (nextPos.z || 0) - (prevPos.z || 0)
  );
  if (movedDist > 1e-4) {
    return { recalc: true, staleDecay: false };
  }
  if (elapsedMs >= maxStaleMs) {
    return { recalc: true, staleDecay: true };
  }
  return { recalc: false, staleDecay: false };
}

function isLikelyPvpHitOnBot({
  hasTarget = false,
  hurtDist = Infinity,
  lastEnemySwingAgoMs = Infinity,
} = {}) {
  if (!hasTarget) return false;
  return hurtDist <= 6.5 || lastEnemySwingAgoMs <= 500;
}

function isLikelyOurHitOnTarget({
  hasPendingSwing = false,
  pendingSwingAgeMs = Infinity,
  whiffTimeoutMs = 400,
  lastAttackAgoMs = Infinity,
  targetDist = Infinity,
} = {}) {
  if (hasPendingSwing && pendingSwingAgeMs <= whiffTimeoutMs + 120) {
    return true;
  }
  return lastAttackAgoMs <= 450 && targetDist <= 5.5;
}

function isConsumableItemName(name) {
  if (typeof name !== 'string' || !name) return false;
  const n = name.toLowerCase();
  if (
    n === 'bow' ||
    n === 'crossbow' ||
    n === 'trident' ||
    n === 'shield' ||
    n === 'spyglass' ||
    n === 'goat_horn' ||
    n === 'brush'
  ) {
    return false;
  }
  return Boolean(
    n.includes('golden_apple') ||
    n === 'apple' ||
    n === 'potion' ||
    n.includes('cooked_') ||
    n.includes('steak') ||
    n.includes('porkchop') ||
    n.includes('mutton') ||
    n.includes('chicken') ||
    n.includes('bread') ||
    n.includes('carrot') ||
    n.includes('potato') ||
    n.includes('melon_slice') ||
    n.includes('berries') ||
    n === 'honey_bottle' ||
    n === 'milk_bucket' ||
    n.includes('stew') ||
    n.includes('soup') ||
    n === 'chorus_fruit' ||
    n === 'dried_kelp' ||
    n === 'pumpkin_pie' ||
    n === 'cookie'
  );
}

function isLikelyJumpReset({
  wasOnGround = false,
  isOnGround = false,
  velY = 0,
  msSinceTargetHurt = Infinity,
  horizSpeed = 0,
  awayDot = 0,
} = {}) {
  if (!wasOnGround || isOnGround || velY <= 0.22 || msSinceTargetHurt >= 280) {
    return false;
  }
  // Ordinary knockback launches victims backward at high horizontal speed (> ~0.20 blocks/tick away).
  // A real sprint jump reset cancels most awayward KB or retains forward momentum.
  if (awayDot >= 0.16) return false;
  return horizSpeed < 0.22 || awayDot < 0.11;
}

function shouldTriggerBand4Pot({
  hp = 20,
  dangerScore = 0,
  tCrit = 1.0,
  singleHitLethal = false,
  botInCobweb = false,
} = {}) {
  const hpSafeCeiling = botInCobweb ? 13.5 : 12.5;
  const urgentHeal = Boolean(singleHitLethal || hp <= hpSafeCeiling);
  const doublePot = Boolean(singleHitLethal || (hp <= 7.5 && dangerScore >= tCrit));
  return { urgentHeal, doublePot };
}

function estimateTargetArmorReduction(equipment = []) {
  if (!Array.isArray(equipment)) return 1.0;
  let score = 0;
  for (const item of equipment) {
    const name = item?.name || '';
    if (!name || !/(helmet|chestplate|leggings|boots)$/.test(name)) continue;
    if (name.includes('netherite_')) score += 0.16;
    else if (name.includes('diamond_')) score += 0.14;
    else if (name.includes('iron_')) score += 0.09;
    else if (name.includes('chainmail_') || name.includes('golden_')) score += 0.06;
    else if (name.includes('leather_')) score += 0.04;
  }
  // Approximate vanilla melee damage fraction getting through armor + typical Protection enchants.
  return clamp(1.0 - Math.min(0.68, score), 0.32, 1.0);
}

module.exports = {
  advanceSprintResyncStage,
  isValidSwordCharge,
  canExecuteSwordAttack,
  classifyActionBucket,
  sanitizeProfileStats,
  computeProfileSaveDelta,
  mergeProfilesWithDeltas,
  evaluateBucketStrategy,
  canConsumeGap,
  shouldAllowCritJump,
  computeHumanAimParams,
  shouldJumpWhileEating,
  classifyHurtDeflectAction,
  isAxeItemName,
  isSwordItemName,
  computeEvasiveStrafeSide,
  computeHurtTimerRemaining,
  isWantsCritMode,
  shouldRecalculateTargetMotion,
  isLikelyPvpHitOnBot,
  isLikelyOurHitOnTarget,
  isConsumableItemName,
  isLikelyJumpReset,
  shouldTriggerBand4Pot,
  estimateTargetArmorReduction,
};

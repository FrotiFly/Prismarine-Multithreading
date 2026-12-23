const test = require('node:test');
const assert = require('node:assert/strict');

const {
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
} = require('../JS/CombatInvariants.js');

test('advanceSprintResyncStage enforces explicit stop_sprinting -> start_sprinting sequence after KB hits', () => {
  // Hit landed: state enters need_stop while wasSprinting is still true
  assert.equal(advanceSprintResyncStage('need_stop', { playerSprinting: true, wasSprinting: true }), 'need_stop');
  // One tick with sprint=false flips wasSprinting=false -> need_start
  assert.equal(advanceSprintResyncStage('need_stop', { playerSprinting: false, wasSprinting: false }), 'need_start');
  // Pressing sprint=true keeps need_start until both playerSprinting and wasSprinting are true
  assert.equal(advanceSprintResyncStage('need_start', { playerSprinting: true, wasSprinting: false }), 'need_start');
  assert.equal(advanceSprintResyncStage('need_start', { playerSprinting: true, wasSprinting: true }), 'ok');
  assert.equal(advanceSprintResyncStage('ok', { playerSprinting: true, wasSprinting: true }), 'ok');
});

test('isValidSwordCharge strictly rejects <= 0.90 undercharged hits and accepts Tick 11 advantage (> 0.90 scale)', () => {
  // Tick 10 (attackTicker=10 -> (10+0.5)/12.5 = 0.84 <= 0.90) MUST be rejected even if elapsedMs looks high
  assert.equal(
    isValidSwordCharge({ category: 'sword', elapsedMs: 550, ticksSinceReset: 11, attackTicker: 10 }),
    false
  );
  // Tick 10 at 500ms MUST be rejected
  assert.equal(
    isValidSwordCharge({ category: 'sword', elapsedMs: 500, ticksSinceReset: 10, attackTicker: 10 }),
    false
  );
  // Tick 11 (attackTicker=11 -> (11+0.5)/12.5 = 0.92 > 0.90) fires reliably at 515ms-550ms (84.6% sword advantage!)
  assert.equal(
    isValidSwordCharge({ category: 'sword', elapsedMs: 515, ticksSinceReset: 11, attackTicker: 11 }),
    true
  );
  assert.equal(
    isValidSwordCharge({ category: 'sword', elapsedMs: 540, ticksSinceReset: 11, attackTicker: 11 }),
    true
  );
  // Full damage mode requires >= 12 ticks / >= 594ms
  assert.equal(
    isValidSwordCharge({ category: 'sword', elapsedMs: 550, ticksSinceReset: 11, attackTicker: 11, requireFullDamage: true }),
    false
  );
  assert.equal(
    isValidSwordCharge({ category: 'sword', elapsedMs: 605, ticksSinceReset: 12, attackTicker: 12, requireFullDamage: true }),
    true
  );
  // Non-sword falls back cleanly
  assert.equal(
    isValidSwordCharge({ category: 'axe', fallbackProgress: 0.88, requireFullDamage: false }),
    false
  );
  assert.equal(
    isValidSwordCharge({ category: 'axe', fallbackProgress: 0.96, requireFullDamage: true }),
    true
  );
});

test('84.6% Tick 11 Sprint Hits and 84.6% Crits both fire with Sprint->Crit transition unblocked', () => {
  const tick11Scale = (11 + 0.5) / (20 / 1.6); // 0.92 > 0.90
  // 1) 84.6% Sprint Hit when resynced & sprinting
  assert.deepEqual(
    canExecuteSwordAttack({
      isCritStrike: false,
      spectraAttackStrength: tick11Scale,
      sprintResyncStage: 'ok',
      serverSprintActive: true,
      justStartedSprintThisTick: false,
    }),
    { ok: true, reason: null }
  );
  // 2) 84.6% Crit right after sprint drops (even if sprintResyncStage was need_start from prior sprint hit!)
  assert.deepEqual(
    canExecuteSwordAttack({
      isCritStrike: true,
      spectraAttackStrength: tick11Scale,
      sprintResyncStage: 'need_start',
      serverSprintStopped: true,
      justStoppedSprintThisTick: false,
    }),
    { ok: true, reason: null }
  );
});

test('canExecuteSwordAttack blocks undercharged pokes, unsynced sweep hits, and sprint-polluted crits', () => {
  assert.deepEqual(
    canExecuteSwordAttack({ heldCategory: 'sword', spectraAttackStrength: 0.84 }),
    { ok: false, reason: 'undercharged_guard' }
  );
  assert.deepEqual(
    canExecuteSwordAttack({ isCritStrike: true, spectraAttackStrength: 0.96, serverSprintStopped: false }),
    { ok: false, reason: 'crit_sprint_stop_guard' }
  );
  assert.deepEqual(
    canExecuteSwordAttack({ isCritStrike: false, spectraAttackStrength: 0.92, sprintResyncStage: 'need_stop' }),
    { ok: false, reason: 'sprint_resync_stop' }
  );
  assert.deepEqual(
    canExecuteSwordAttack({
      isCritStrike: false,
      spectraAttackStrength: 0.92,
      sprintResyncStage: 'need_start',
      serverSprintActive: true,
    }),
    { ok: false, reason: 'sprint_start_guard' }
  );
  assert.deepEqual(
    canExecuteSwordAttack({
      isCritStrike: false,
      spectraAttackStrength: 0.92,
      sprintResyncStage: 'ok',
      serverSprintActive: true,
      justStartedSprintThisTick: false,
    }),
    { ok: true, reason: null }
  );
  // Axe shield swap bypasses sword charge & sprint gate
  assert.deepEqual(
    canExecuteSwordAttack({ isCritStrike: false, isShieldDisableSwap: true, spectraAttackStrength: 0.20 }),
    { ok: true, reason: null }
  );
});

test('classifyActionBucket routes deflect, delayed/3-blocker, and crit tags into active learning buckets', () => {
  assert.equal(classifyActionBucket('deflect_stun', false), 'deflect_strafe');
  assert.equal(classifyActionBucket('deflect_pick', false), 'deflect_strafe');
  assert.equal(classifyActionBucket('sidesweep', false), 'deflect_strafe');
  assert.equal(classifyActionBucket('three_blocker', false), 'delayed_combo');
  assert.equal(classifyActionBucket('golden_kb_hold', false), 'delayed_combo');
  assert.equal(classifyActionBucket('delayed_sprint', false), 'delayed_combo');
  assert.equal(classifyActionBucket('lunge_crit_entry', false), 'crit_chain');
  assert.equal(classifyActionBucket('combo_sprint', true), 'crit_chain');
  assert.equal(classifyActionBucket('combo_sprint', false), 'fast_trade');
});

test('computeProfileSaveDelta prevents cumulative trade inflation across repeated autosaves in one round', () => {
  let flushedWon = 0;
  let flushedLost = 0;
  let counted = false;
  let prev = { username: 'Archerx5', roundsFought: 2, totalTradesWon: 10, totalTradesLost: 12, updatedAt: 1000 };

  // Save #1 mid-round with 4 wins, 3 losses
  const save1 = computeProfileSaveDelta({
    prevProfile: prev,
    username: 'Archerx5',
    roundHadActivity: true,
    countedThisRound: counted,
    tradesWon: 4,
    tradesLost: 3,
    flushedTradesWon: flushedWon,
    flushedTradesLost: flushedLost,
    now: 2000,
  });
  assert.equal(save1.deltaRounds, 1);
  assert.equal(save1.deltaWon, 4);
  assert.equal(save1.deltaLost, 3);
  assert.equal(save1.profile.roundsFought, 3);
  assert.equal(save1.profile.totalTradesWon, 14);
  assert.equal(save1.profile.totalTradesLost, 15);

  // Save #2 later in the SAME round when trades grew to 6 wins, 5 losses
  prev = save1.profile;
  counted = save1.nextCountedThisRound;
  flushedWon = save1.nextFlushedTradesWon;
  flushedLost = save1.nextFlushedTradesLost;

  const save2 = computeProfileSaveDelta({
    prevProfile: prev,
    username: 'Archerx5',
    roundHadActivity: true,
    countedThisRound: counted,
    tradesWon: 6,
    tradesLost: 5,
    flushedTradesWon: flushedWon,
    flushedTradesLost: flushedLost,
    now: 10000,
  });
  assert.equal(save2.deltaRounds, 0);
  assert.equal(save2.deltaWon, 2);
  assert.equal(save2.deltaLost, 2);
  assert.equal(save2.profile.roundsFought, 3);
  assert.equal(save2.profile.totalTradesWon, 16);
  assert.equal(save2.profile.totalTradesLost, 17);
});

test('mergeProfilesWithDeltas preserves concurrent worker updates and sanitizeProfileStats repairs legacy inflation', () => {
  const repaired = sanitizeProfileStats({
    username: 'hnn6',
    roundsFought: 39,
    totalTradesWon: 17468,
    totalTradesLost: 15180,
  });
  assert.ok(repaired.totalTradesWon + repaired.totalTradesLost <= 39 * 45);
  assert.ok(repaired.totalTradesWon > repaired.totalTradesLost);

  const diskData = {
    archerx5: {
      username: 'Archerx5',
      opponentStyle: 'crit_spammer',
      adaptedCounter: 'deflect_into_dcrit',
      roundsFought: 15,
      totalTradesWon: 245,
      totalTradesLost: 270,
      weights: { deflect: 0.99, straightLine: 0.98 },
      bucketStats: { crit_chain: { wins: 3, losses: 3 } },
      updatedAt: 5000,
    },
  };
  const memMap = new Map([
    [
      'archerx5',
      {
        username: 'Archerx5',
        opponentStyle: 'crit_spammer',
        adaptedCounter: 'deflect_into_dcrit',
        roundsFought: 15,
        totalTradesWon: 240,
        totalTradesLost: 266,
        weights: { deflect: 0.91, strafe: 0.58 },
        bucketStats: { deflect_strafe: { wins: 2, losses: 1 } },
        updatedAt: 4800,
      },
    ],
  ]);
  const pendingDeltas = new Map([['archerx5', { rounds: 1, won: 3, lost: 2 }]]);

  const merged = mergeProfilesWithDeltas(diskData, memMap, pendingDeltas, 200);
  // Both disk and mem trade deltas are preserved instead of clobbering diskData
  assert.equal(merged.archerx5.totalTradesWon, 248);
  assert.equal(merged.archerx5.totalTradesLost, 272);
  assert.equal(merged.archerx5.roundsFought, 16);
  assert.ok(merged.archerx5.bucketStats.deflect_strafe.wins > 0);
});

test('evaluateBucketStrategy switches off losing fast_trade and overrides stale critSuppression', () => {
  // Simulates Archerx5 profile: fast_trade 1.39W/8.65L (13.8% WR), crit_chain 2.04W/3.49L (36.9% WR)
  const strat = evaluateBucketStrategy({
    fastPerf: { total: 10.04, rate: 1.39 / 10.04 },
    delayPerf: { total: 0, rate: 0.5 },
    critPerf: { total: 5.53, rate: 2.04 / 5.53 },
    deflectPerf: { total: 0, rate: 0.5 },
    opponentStyle: 'crit_spammer',
    critSuppressed: true,
  });
  assert.equal(strat.fastTradeFailing, true);
  assert.equal(strat.overrideCritSuppression, true);
  assert.equal(strat.preferThreeBlocker, true);
  assert.equal(strat.preferOffAngleApproach, true);
});

test('canConsumeGap stops 5s gap spam, respects Regen II/absorption and cancel backoff, and allows lethal override', () => {
  const baseTime = 100000;
  // Blocks eating 5s after last gap (normal)
  assert.deepEqual(
    canConsumeGap({ now: baseTime + 5000, lastGapEndedAt: baseTime, postGapCooldownUntil: baseTime + 12000, hp: 11 }),
    { ok: false, reason: 'gap_cooldown' }
  );
  // Blocks during active Regen II or absorption hearts
  assert.deepEqual(
    canConsumeGap({ now: baseTime + 15000, lastGapEndedAt: baseTime, hp: 10, regenBonus: 3.0 }),
    { ok: false, reason: 'regen_or_abs_active' }
  );
  assert.deepEqual(
    canConsumeGap({ now: baseTime + 15000, lastGapEndedAt: baseTime, hp: 10, absorption: 3.5 }),
    { ok: false, reason: 'regen_or_abs_active' }
  );
  // Enforces 3s cancel retry backoff
  assert.deepEqual(
    canConsumeGap({ now: baseTime + 15000, lastGapEndedAt: baseTime, cancelBackoffUntil: baseTime + 17000, hp: 10 }),
    { ok: false, reason: 'cancel_backoff' }
  );
  // Enforces 20s saturation gap cooldown
  assert.deepEqual(
    canConsumeGap({ now: baseTime + 14000, lastGapEndedAt: baseTime, hp: 12, reason: 'saturation' }),
    { ok: false, reason: 'saturation_cooldown' }
  );
  assert.deepEqual(
    canConsumeGap({ now: baseTime + 21000, lastGapEndedAt: baseTime, hp: 12, reason: 'saturation' }),
    { ok: true, reason: null }
  );
  // Allows emergency gap after >= 7.5s
  assert.deepEqual(
    canConsumeGap({ now: baseTime + 6000, lastGapEndedAt: baseTime, hp: 8, emergency: true }),
    { ok: false, reason: 'emergency_cooldown' }
  );
  assert.deepEqual(
    canConsumeGap({ now: baseTime + 8000, lastGapEndedAt: baseTime, hp: 8, emergency: true }),
    { ok: true, reason: null }
  );
  // True lethal override with zero splash pots and >= 4.5s since last gap
  assert.deepEqual(
    canConsumeGap({
      now: baseTime + 4600,
      lastGapEndedAt: baseTime,
      cancelBackoffUntil: baseTime + 6000,
      hp: 5.0,
      absorption: 0,
      regenBonus: 2.0,
      hasSplashPots: false,
    }),
    { ok: true, reason: 'lethal_override' }
  );
});

test('shouldAllowCritJump prevents jumping in place and aligns crit takeoff with Tick 8 = 84.6%', () => {
  // Always allows Jump Reset regardless of ground/cooldown
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.05, groundedTicks: 0, msSinceLastJump: 50, isJumpReset: true }),
    { ok: true, reason: null }
  );
  // Blocks backstepping, spacing resets, landing frame 0, jump debounce, and too-early cooldown
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.30, groundedTicks: 2, msSinceLastJump: 400, wantsBackStep: true }),
    { ok: false, reason: 'backstep_no_jump' }
  );
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.30, groundedTicks: 2, msSinceLastJump: 400, inWTap: true }),
    { ok: false, reason: 'spacing_reset_no_jump' }
  );
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.30, groundedTicks: 2, msSinceLastJump: 400, inThreeBlocker: true }),
    { ok: false, reason: 'spacing_reset_no_jump' }
  );
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.30, groundedTicks: 2, msSinceLastJump: 400, inSprintReset: true }),
    { ok: false, reason: 'spacing_reset_no_jump' }
  );
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.30, groundedTicks: 0, msSinceLastJump: 400 }),
    { ok: false, reason: 'landing_recovery' }
  );
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.30, groundedTicks: 1, msSinceLastJump: 80 }),
    { ok: false, reason: 'jump_debounce' }
  );
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.08, groundedTicks: 2, msSinceLastJump: 400 }),
    { ok: false, reason: 'cooldown_too_early' }
  );
  // Allows crisp Tick 8 crit takeoff at 0.24+ cooldown after landing
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.24, groundedTicks: 1, msSinceLastJump: 350 }),
    { ok: true, reason: null }
  );
  // Falling crit entry requires >= 0.28 cooldown
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.24, groundedTicks: 1, msSinceLastJump: 350, isFallingCritEntry: true }),
    { ok: false, reason: 'cooldown_too_early' }
  );
  assert.deepEqual(
    shouldAllowCritJump({ cooldownProgress: 0.30, groundedTicks: 1, msSinceLastJump: 350, isFallingCritEntry: true }),
    { ok: true, reason: null }
  );
});

test('computeHumanAimParams filters high-ping jitter and caps flick speed to smooth humanoid range', () => {
  const closeOffCd = computeHumanAimParams({ distance: 2.4, cooldownProgress: 0.3, absErr: 0.1 });
  assert.ok(closeOffCd.trackAlpha <= 0.85, 'close off-cd tracking should filter packet jitter');
  const backstabFlick = computeHumanAimParams({ distance: 1.8, cooldownProgress: 0.5, absErr: 1.2, isBackstab: true });
  assert.equal(backstabFlick.trackAlpha, 0.94);
  assert.ok(backstabFlick.maxStepYaw <= 1.28, '180 flick should be human-smooth, not instant snap');
  const preSwing = computeHumanAimParams({ distance: 3.1, cooldownProgress: 0.86, absErr: 0.1 });
  assert.equal(preSwing.trackAlpha, 0.88);
});

test('shouldJumpWhileEating stops backward bunny-hopping while keeping obstacle step-up and escape sprint-jumps', () => {
  // Never jump backward while eating (avoids Rising KB & frantic jitter)
  assert.equal(
    shouldJumpWhileEating({ botOnGround: true, runningAway: false, distance: 3.0, canStepJump: false, wallBlocked: false }),
    false
  );
  // Step up 1-block obstacle or swim in water
  assert.equal(
    shouldJumpWhileEating({ botOnGround: true, runningAway: false, distance: 3.0, canStepJump: true, wallBlocked: false }),
    true
  );
  assert.equal(shouldJumpWhileEating({ botOnGround: false, botInWater: true }), true);
  // Sprint-jump forward only when actively running away inside 8.5m
  assert.equal(
    shouldJumpWhileEating({ botOnGround: true, runningAway: true, distance: 4.0, wallBlocked: false }),
    true
  );
  assert.equal(
    shouldJumpWhileEating({ botOnGround: true, runningAway: true, distance: 6.5, wallBlocked: false }),
    true
  );
  assert.equal(
    shouldJumpWhileEating({ botOnGround: true, runningAway: true, distance: 9.0, wallBlocked: false }),
    false
  );
});

test('classifyHurtDeflectAction restores reachable S-Tap Deflect and keeps Sprint Deflect Stun', () => {
  // Previously dead-code case: hurt mid-charge inside 2.25m -> s_tap_deflect
  assert.equal(
    classifyHurtDeflectAction({
      cooldownProgress: 0.68,
      hurtReach: 2.0,
      hasSTapDeflect: true,
      hasDeflectStrafe: true,
      justOnGround: true,
    }),
    's_tap_deflect'
  );
  // Ready cooldown inside 3.00m -> deflect_stun
  assert.equal(
    classifyHurtDeflectAction({
      cooldownProgress: 0.85,
      hurtReach: 2.6,
      hasSTapDeflect: true,
      hasDeflectStrafe: true,
      justOnGround: true,
    }),
    'deflect_stun'
  );
  // Suppressed or airborne -> none
  assert.equal(
    classifyHurtDeflectAction({
      cooldownProgress: 0.85,
      hurtReach: 2.6,
      hasSTapDeflect: true,
      hasDeflectStrafe: true,
      justOnGround: true,
      suppressKbCancel: true,
    }),
    'none'
  );
  assert.equal(
    classifyHurtDeflectAction({
      cooldownProgress: 0.68,
      hurtReach: 2.0,
      hasSTapDeflect: true,
      hasDeflectStrafe: true,
      justOnGround: false,
    }),
    'none'
  );
});

test('isAxeItemName and isSwordItemName reject waxed blocks and pickaxes', () => {
  assert.equal(isAxeItemName('diamond_axe'), true);
  assert.equal(isAxeItemName('netherite_axe'), true);
  assert.equal(isAxeItemName('wooden_axe'), true);
  assert.equal(isAxeItemName('waxed_copper_block'), false);
  assert.equal(isAxeItemName('waxed_exposed_cut_copper'), false);
  assert.equal(isAxeItemName('diamond_pickaxe'), false);
  assert.equal(isAxeItemName('axe'), false);
  assert.equal(isAxeItemName(null), false);

  assert.equal(isSwordItemName('netherite_sword'), true);
  assert.equal(isSwordItemName('diamond_sword'), true);
  assert.equal(isSwordItemName('swordfish'), false);
});

test('computeEvasiveStrafeSide cuts away from enemy crosshair offset', () => {
  // Positive enemyAimOffset = enemy aiming toward bot's right -> strafe left
  assert.equal(computeEvasiveStrafeSide(0.25, 'right'), 'left');
  // Negative enemyAimOffset = enemy aiming toward bot's left -> strafe right
  assert.equal(computeEvasiveStrafeSide(-0.25, 'left'), 'right');
  // Invalid values preserve fallback
  assert.equal(computeEvasiveStrafeSide(NaN, 'right'), 'right');
});

test('computeHurtTimerRemaining depends only on bot ping, never shortening for high target ping', () => {
  const now = 10000;
  const hitAt = 9600; // 400ms elapsed since confirmed hurt
  const lowBotLowTarget = computeHurtTimerRemaining({
    now,
    botPing: 20,
    lastConfirmedHitAt: hitAt,
    hurtTimerMs: 500,
    bufferMs: 15,
  });
  // With 20ms bot ping: pingCompMs = floor(20 * 0.95) = 19ms -> rem = 515 - 19 - 400 = 96ms
  assert.equal(lowBotLowTarget, 96);

  // High bot ping caps at 165ms
  const highBot = computeHurtTimerRemaining({
    now: 9900,
    botPing: 250,
    lastConfirmedHitAt: 9600,
    hurtTimerMs: 500,
    bufferMs: 15,
  });
  assert.equal(highBot, 50); // 515 - 165 - 300 = 50
});

test('isWantsCritMode includes flyout crit flags consistently across movement and attack', () => {
  assert.equal(isWantsCritMode({ useFlyoutCrit: true }), true);
  assert.equal(isWantsCritMode({ useStrafeFlyoutCrit: true }), true);
  assert.equal(isWantsCritMode({ useFlyoutCrit: true, useFallingSprintHit: true }), false);
  assert.equal(isWantsCritMode({ useStrafeFlyoutCrit: true, stayGroundedForTrade: true }), false);
  assert.equal(isWantsCritMode({ mode: 'combo' }), false);
});

test('shouldRecalculateTargetMotion skips unchanged ticks until 150ms stale timeout', () => {
  const p = { x: 10, y: 64, z: -5 };
  assert.deepEqual(
    shouldRecalculateTargetMotion({ prevPos: p, nextPos: { x: 10, y: 64, z: -5 }, elapsedMs: 50 }),
    { recalc: false, staleDecay: false }
  );
  assert.deepEqual(
    shouldRecalculateTargetMotion({ prevPos: p, nextPos: { x: 10.22, y: 64, z: -5 }, elapsedMs: 100 }),
    { recalc: true, staleDecay: false }
  );
  assert.deepEqual(
    shouldRecalculateTargetMotion({ prevPos: p, nextPos: { x: 10, y: 64, z: -5 }, elapsedMs: 150 }),
    { recalc: true, staleDecay: true }
  );
});

test('PvP damage guards filter fall/fire damage on bot and unrelated target damage', () => {
  assert.equal(isLikelyPvpHitOnBot({ hasTarget: false, hurtDist: 2.0 }), false);
  assert.equal(isLikelyPvpHitOnBot({ hasTarget: true, hurtDist: 9.0, lastEnemySwingAgoMs: 1200 }), false);
  assert.equal(isLikelyPvpHitOnBot({ hasTarget: true, hurtDist: 3.1, lastEnemySwingAgoMs: 900 }), true);
  assert.equal(isLikelyPvpHitOnBot({ hasTarget: true, hurtDist: 7.2, lastEnemySwingAgoMs: 250 }), true);

  assert.equal(
    isLikelyOurHitOnTarget({ hasPendingSwing: false, lastAttackAgoMs: 1200, targetDist: 2.8 }),
    false
  );
  assert.equal(
    isLikelyOurHitOnTarget({ hasPendingSwing: true, pendingSwingAgeMs: 180, whiffTimeoutMs: 320 }),
    true
  );
  assert.equal(
    isLikelyOurHitOnTarget({ hasPendingSwing: false, lastAttackAgoMs: 220, targetDist: 3.2 }),
    true
  );
});

test('I1 sanitizeProfileStats preserves long single duels while trimming corrupt inflation', () => {
  const longDuel = sanitizeProfileStats({
    username: 'MarathonPlayer',
    roundsFought: 1,
    totalTradesWon: 65,
    totalTradesLost: 56,
  });
  assert.equal(longDuel.totalTradesWon, 65);
  assert.equal(longDuel.totalTradesLost, 56);
});

test('I2 mergeProfilesWithDeltas allows newer false jumpResetDetected to clear stale flag', () => {
  const diskData = {
    tester: {
      username: 'Tester',
      opponentStyle: 'combo_player',
      jumpResetDetected: true,
      roundsFought: 2,
      totalTradesWon: 10,
      totalTradesLost: 10,
      updatedAt: 1000,
    },
  };
  const memMap = new Map([
    [
      'tester',
      {
        username: 'Tester',
        opponentStyle: 'combo_player',
        jumpResetDetected: false,
        roundsFought: 2,
        totalTradesWon: 10,
        totalTradesLost: 10,
        updatedAt: 2000,
      },
    ],
  ]);
  const merged = mergeProfilesWithDeltas(diskData, memMap, new Map(), 200);
  assert.equal(merged.tester.jumpResetDetected, false);
});

test('I3 canExecuteSwordAttack allows normal non-crit hits when sprinting is unavailable', () => {
  assert.deepEqual(
    canExecuteSwordAttack({
      isCritStrike: false,
      spectraAttackStrength: 0.94,
      sprintResyncStage: 'need_stop',
      serverSprintActive: false,
      canSprint: false,
    }),
    { ok: true, reason: null }
  );
  // Still rejects undercharged hits even when canSprint=false
  assert.deepEqual(
    canExecuteSwordAttack({
      isCritStrike: false,
      spectraAttackStrength: 0.75,
      canSprint: false,
    }),
    { ok: false, reason: 'undercharged_guard' }
  );
});

test('H2 shouldTriggerBand4Pot prevents wasting double pots at high HP', () => {
  assert.deepEqual(
    shouldTriggerBand4Pot({ hp: 16, dangerScore: 1.31, tCrit: 1.0, singleHitLethal: false }),
    { urgentHeal: false, doublePot: false }
  );
  assert.deepEqual(
    shouldTriggerBand4Pot({ hp: 11, dangerScore: 1.15, tCrit: 1.0, singleHitLethal: false }),
    { urgentHeal: true, doublePot: false }
  );
  assert.deepEqual(
    shouldTriggerBand4Pot({ hp: 6.5, dangerScore: 1.25, tCrit: 1.0, singleHitLethal: false }),
    { urgentHeal: true, doublePot: true }
  );
  assert.deepEqual(
    shouldTriggerBand4Pot({ hp: 16, dangerScore: 2.0, tCrit: 1.0, singleHitLethal: true }),
    { urgentHeal: true, doublePot: true }
  );
});

test('A2 isLikelyJumpReset filters ordinary awayward knockback', () => {
  // Ordinary KB launches player upward AND away rapidly -> NOT a jump reset
  assert.equal(
    isLikelyJumpReset({
      wasOnGround: true,
      isOnGround: false,
      velY: 0.36,
      msSinceTargetHurt: 100,
      horizSpeed: 0.35,
      awayDot: 0.32,
    }),
    false
  );
  // Real sprint jump reset cancels awayward KB
  assert.equal(
    isLikelyJumpReset({
      wasOnGround: true,
      isOnGround: false,
      velY: 0.38,
      msSinceTargetHurt: 100,
      horizSpeed: 0.14,
      awayDot: 0.04,
    }),
    true
  );
});

test('A6 isConsumableItemName excludes bows and shields while recognizing healing items', () => {
  assert.equal(isConsumableItemName('bow'), false);
  assert.equal(isConsumableItemName('crossbow'), false);
  assert.equal(isConsumableItemName('shield'), false);
  assert.equal(isConsumableItemName('golden_apple'), true);
  assert.equal(isConsumableItemName('enchanted_golden_apple'), true);
  assert.equal(isConsumableItemName('potion'), true);
  assert.equal(isConsumableItemName('cooked_beef'), true);
});

test('A10 estimateTargetArmorReduction scales damage estimate by equipped armor', () => {
  assert.equal(estimateTargetArmorReduction([]), 1.0);
  const fullNeth = [
    { name: 'netherite_sword' },
    { name: 'shield' },
    { name: 'netherite_boots' },
    { name: 'netherite_leggings' },
    { name: 'netherite_chestplate' },
    { name: 'netherite_helmet' },
  ];
  assert.ok(estimateTargetArmorReduction(fullNeth) < 0.45);
});

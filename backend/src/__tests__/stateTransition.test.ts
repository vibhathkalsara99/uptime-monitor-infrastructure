import {
  evaluateMonitorTransition,
  type MonitorTransitionInput,
} from '../monitoring/stateTransition';

const baseMonitor = (overrides: Partial<MonitorTransitionInput> = {}): MonitorTransitionInput => ({
  status: 'UNKNOWN',
  failureThreshold: 2,
  recoveryThreshold: 2,
  consecutiveFailures: 0,
  consecutiveSuccesses: 0,
  totalChecks: 0,
  successfulChecks: 0,
  ...overrides,
});

describe('Monitor State-Transition & Alert Idempotency Engine', () => {
  const t1 = new Date('2026-12-14T10:00:00.000Z');
  const t2 = new Date('2026-12-14T10:05:00.000Z');
  const t3 = new Date('2026-12-14T10:10:00.000Z');

  it('establishes healthy baseline on first success from UNKNOWN without spurious recovery alert', () => {
    const outcome = evaluateMonitorTransition(baseMonitor(), true, t1);

    expect(outcome.nextStatus).toBe('UP');
    expect(outcome.transitionOccurred).toBe(true);
    expect(outcome.lastTransitionAt).toEqual(t1);
    expect(outcome.alertToEmit).toBeNull();
    expect(outcome.consecutiveSuccesses).toBe(1);
    expect(outcome.consecutiveFailures).toBe(0);
    expect(outcome.totalChecks).toBe(1);
    expect(outcome.successfulChecks).toBe(1);
    expect(outcome.uptimePercentage).toBe(100);
  });

  it('treats single failure below failureThreshold as soft failure and avoids false outage alert', () => {
    const firstFail = evaluateMonitorTransition(
      baseMonitor({ status: 'UP', totalChecks: 3, successfulChecks: 3, consecutiveSuccesses: 3 }),
      false,
      t1,
    );

    expect(firstFail.nextStatus).toBe('UP');
    expect(firstFail.transitionOccurred).toBe(false);
    expect(firstFail.alertToEmit).toBeNull();
    expect(firstFail.consecutiveFailures).toBe(1);
    expect(firstFail.consecutiveSuccesses).toBe(0);
    expect(firstFail.uptimePercentage).toBe(75);

    // Subsequent success resets failure streak
    const recoveredBeforeOutage = evaluateMonitorTransition(
      baseMonitor({
        status: firstFail.nextStatus,
        totalChecks: firstFail.totalChecks,
        successfulChecks: firstFail.successfulChecks,
        consecutiveFailures: firstFail.consecutiveFailures,
        consecutiveSuccesses: firstFail.consecutiveSuccesses,
      }),
      true,
      t2,
    );

    expect(recoveredBeforeOutage.nextStatus).toBe('UP');
    expect(recoveredBeforeOutage.consecutiveFailures).toBe(0);
    expect(recoveredBeforeOutage.consecutiveSuccesses).toBe(1);
    expect(recoveredBeforeOutage.alertToEmit).toBeNull();
  });

  it('confirms outage on reaching failureThreshold and suppresses duplicate DOWN alerts', () => {
    // 2nd consecutive failure -> confirmed DOWN + single DOWN alert
    const confirmedDown = evaluateMonitorTransition(
      baseMonitor({
        status: 'UP',
        failureThreshold: 2,
        consecutiveFailures: 1,
        totalChecks: 1,
        successfulChecks: 0,
      }),
      false,
      t1,
    );

    expect(confirmedDown.nextStatus).toBe('DOWN');
    expect(confirmedDown.transitionOccurred).toBe(true);
    expect(confirmedDown.lastTransitionAt).toEqual(t1);
    expect(confirmedDown.alertToEmit).toBe('DOWN');
    expect(confirmedDown.nextAlertedStatus).toBe('DOWN');

    // 3rd consecutive failure -> stays DOWN, NO duplicate DOWN alert
    const continuedOutage = evaluateMonitorTransition(
      baseMonitor({
        status: confirmedDown.nextStatus,
        failureThreshold: 2,
        consecutiveFailures: confirmedDown.consecutiveFailures,
        totalChecks: confirmedDown.totalChecks,
        successfulChecks: confirmedDown.successfulChecks,
        ...(confirmedDown.nextAlertedStatus !== undefined
          ? { lastAlertedStatus: confirmedDown.nextAlertedStatus }
          : {}),
        ...(confirmedDown.lastTransitionAt !== undefined
          ? { lastTransitionAt: confirmedDown.lastTransitionAt }
          : {}),
      }),
      false,
      t2,
    );

    expect(continuedOutage.nextStatus).toBe('DOWN');
    expect(continuedOutage.transitionOccurred).toBe(false);
    expect(continuedOutage.lastTransitionAt).toEqual(t1);
    expect(continuedOutage.alertToEmit).toBeNull();
    expect(continuedOutage.nextAlertedStatus).toBe('DOWN');
  });

  it('requires recoveryThreshold consecutive successes before emitting a single RECOVERY alert', () => {
    // 1st success while DOWN (recoveryThreshold=2) -> stays DOWN, no alert yet
    const partialRecovery = evaluateMonitorTransition(
      baseMonitor({
        status: 'DOWN',
        recoveryThreshold: 2,
        consecutiveFailures: 3,
        lastAlertedStatus: 'DOWN',
        totalChecks: 3,
        successfulChecks: 0,
      }),
      true,
      t1,
    );

    expect(partialRecovery.nextStatus).toBe('DOWN');
    expect(partialRecovery.transitionOccurred).toBe(false);
    expect(partialRecovery.consecutiveSuccesses).toBe(1);
    expect(partialRecovery.consecutiveFailures).toBe(0);
    expect(partialRecovery.alertToEmit).toBeNull();

    // 2nd consecutive success -> confirmed UP + single RECOVERY alert
    const confirmedRecovery = evaluateMonitorTransition(
      baseMonitor({
        status: partialRecovery.nextStatus,
        recoveryThreshold: 2,
        consecutiveSuccesses: partialRecovery.consecutiveSuccesses,
        lastAlertedStatus: 'DOWN',
        totalChecks: partialRecovery.totalChecks,
        successfulChecks: partialRecovery.successfulChecks,
      }),
      true,
      t2,
    );

    expect(confirmedRecovery.nextStatus).toBe('UP');
    expect(confirmedRecovery.transitionOccurred).toBe(true);
    expect(confirmedRecovery.lastTransitionAt).toEqual(t2);
    expect(confirmedRecovery.alertToEmit).toBe('RECOVERY');
    expect(confirmedRecovery.nextAlertedStatus).toBe('UP');

    // 3rd consecutive success -> stays UP, NO duplicate RECOVERY alert
    const steadyUp = evaluateMonitorTransition(
      baseMonitor({
        status: confirmedRecovery.nextStatus,
        recoveryThreshold: 2,
        consecutiveSuccesses: confirmedRecovery.consecutiveSuccesses,
        lastAlertedStatus: 'UP',
        totalChecks: confirmedRecovery.totalChecks,
        successfulChecks: confirmedRecovery.successfulChecks,
      }),
      true,
      t3,
    );

    expect(steadyUp.nextStatus).toBe('UP');
    expect(steadyUp.alertToEmit).toBeNull();
  });

  it('alerts when a newly created UNKNOWN monitor fails failureThreshold consecutive times', () => {
    const first = evaluateMonitorTransition(baseMonitor({ failureThreshold: 2 }), false, t1);
    expect(first.nextStatus).toBe('UNKNOWN');
    expect(first.alertToEmit).toBeNull();

    const second = evaluateMonitorTransition(
      baseMonitor({
        status: first.nextStatus,
        failureThreshold: 2,
        consecutiveFailures: first.consecutiveFailures,
        totalChecks: first.totalChecks,
        successfulChecks: first.successfulChecks,
      }),
      false,
      t2,
    );
    expect(second.nextStatus).toBe('DOWN');
    expect(second.transitionOccurred).toBe(true);
    expect(second.alertToEmit).toBe('DOWN');
    expect(second.nextAlertedStatus).toBe('DOWN');
  });

  it('supports immediate single-check transitions when thresholds are set to 1', () => {
    const down = evaluateMonitorTransition(
      baseMonitor({ status: 'UP', failureThreshold: 1, recoveryThreshold: 1 }),
      false,
      t1,
    );
    expect(down.nextStatus).toBe('DOWN');
    expect(down.alertToEmit).toBe('DOWN');

    const up = evaluateMonitorTransition(
      baseMonitor({
        status: 'DOWN',
        failureThreshold: 1,
        recoveryThreshold: 1,
        lastAlertedStatus: 'DOWN',
      }),
      true,
      t2,
    );
    expect(up.nextStatus).toBe('UP');
    expect(up.alertToEmit).toBe('RECOVERY');
  });
});


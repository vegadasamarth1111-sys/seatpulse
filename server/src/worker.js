import { config } from './config.js';
import { sweepExpiredHolds } from './services/holds.js';

let timer = null;

export function runSweep() {
  try {
    const released = sweepExpiredHolds();
    if (released > 0) {
      console.log(`[holds] released ${released} expired seat${released === 1 ? '' : 's'}`);
    }
    return released;
  } catch (error) {
    console.error('[holds] expiry sweep failed', error);
    return 0;
  }
}

export function startExpiryWorker() {
  if (timer) return;
  runSweep();
  timer = setInterval(runSweep, config.holdSweepIntervalMs);
  timer.unref?.();
  console.log(`[holds] expiry sweep running every ${config.holdSweepIntervalMs}ms`);
}

export function stopExpiryWorker() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

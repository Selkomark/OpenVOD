/**
 * One task at a time. The library tells the queue that a task is still running for as long as this allows, so that a
 * long one is not handed out a second time. When a worker is gone, its task comes back after `ackDeadline` seconds. The
 * library would otherwise learn from long tasks to reserve them for ten minutes.
 */
export const ONE_AT_A_TIME = {
  ackDeadline: 60,
  flowControl: { maxMessages: 1, allowExcessMessages: false, maxExtensionMinutes: 48 * 60 },
};

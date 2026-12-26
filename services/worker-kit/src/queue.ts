/**
 * One task at a time. The library tells the queue that a task is still running for as long as this allows, so that a
 * long one is not handed out a second time.
 */
export const ONE_AT_A_TIME = { flowControl: { maxMessages: 1, allowExcessMessages: false, maxExtensionMinutes: 48 * 60 } };

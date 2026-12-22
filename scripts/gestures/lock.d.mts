/** Runs `work` while no other gesture command runs; refuses with a RangeError otherwise. */
export function withGestureLock<T>(dataFolder: string, work: () => Promise<T>): Promise<T>;

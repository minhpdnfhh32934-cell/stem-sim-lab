export const ANDROID_PRUNE: string[];
export const ANDROID_PRUNE_IF_PRESENT: string[];
export function matches(dist: string, pattern: string): string[];
export function prune(dist: string, patterns?: string[], ifPresent?: string[]): string[];

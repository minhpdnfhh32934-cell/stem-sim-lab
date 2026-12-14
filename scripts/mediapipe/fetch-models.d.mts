export interface ModelPin {
  file: string;
  url: string;
  size: number;
  sha256: string;
}
export const MODELS: ModelPin[];
export const DEST: string;
export function checkModel(bytes: Uint8Array, model: ModelPin): void;
export function isCurrent(dir: string, model: ModelPin): boolean;
export function fetchModels(
  dir?: string,
  models?: ModelPin[],
  get?: (url: string) => Promise<Response>,
): Promise<void>;

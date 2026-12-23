/**
 * Questions that a model on this computer is answering now, whoever asked (AI Teacher, "AI diễn
 * giải", "Phân tích đề", a photo): opening the game must not stop them (#481).
 */
let running = 0;

export async function whileAnswering<T>(work: () => Promise<T>): Promise<T> {
  running++;
  try {
    return await work();
  } finally {
    running--;
  }
}

export function answeringHere(): boolean {
  return running > 0;
}

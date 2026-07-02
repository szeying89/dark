/**
 * Global pipeline concurrency semaphore. Each pipeline run fans out into
 * dozens of LLM calls, so unbounded concurrent runs are a cost/DoS amplifier.
 */
const MAX_CONCURRENT = Number(process.env.MAX_CONCURRENT_PIPELINES ?? 2);

let running = 0;

export function tryAcquirePipelineSlot(): boolean {
  if (running >= MAX_CONCURRENT) return false;
  running++;
  return true;
}

export function releasePipelineSlot(): void {
  running = Math.max(0, running - 1);
}

export function pipelineSlotsInUse(): number {
  return running;
}

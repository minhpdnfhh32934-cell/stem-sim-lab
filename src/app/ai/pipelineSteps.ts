/**
 * The stations "Phân tích đề" goes through, shown in the confirmation dialog so the learner sees
 * who did each step (AI, SimLab's code, or the learner) and where the run stands. Pure: the
 * dialog passes what it knows, nothing is computed here.
 */

export type PipelineActor = 'ai' | 'simlab' | 'learner';
export type PipelineStatus = 'done' | 'cached' | 'fix' | 'review' | 'pending';

export interface PipelineStep {
  id:
    | 'problem'
    | 'safety'
    | 'read'
    | 'extract'
    | 'check'
    | 'confirm'
    | 'compute'
    | 'crossCheck'
    | 'card';
  actor: PipelineActor;
  status: PipelineStatus;
}

export function pipelineSteps(input: { cached: boolean; needsFix: boolean }): PipelineStep[] {
  // A confirmed reading taken from the cache made no AI call: its AI steps say so.
  const ai: PipelineStatus = input.cached ? 'cached' : 'done';
  return [
    { id: 'problem', actor: 'learner', status: 'done' },
    { id: 'safety', actor: 'simlab', status: 'done' },
    { id: 'read', actor: 'ai', status: ai },
    { id: 'extract', actor: 'ai', status: ai },
    { id: 'check', actor: 'simlab', status: input.needsFix ? 'fix' : 'done' },
    { id: 'confirm', actor: 'learner', status: 'review' },
    { id: 'compute', actor: 'simlab', status: 'pending' },
    { id: 'crossCheck', actor: 'simlab', status: 'pending' },
    { id: 'card', actor: 'simlab', status: 'pending' },
  ];
}

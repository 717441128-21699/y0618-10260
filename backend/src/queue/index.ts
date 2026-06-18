import Queue from 'bull';
import type { JudgeTask, JudgeProgressMessage } from '../types';

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';

export const judgeQueue = new Queue<JudgeTask>('judge', REDIS_URL, {
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: true,
    removeOnFail: false,
  },
});

type ProgressCallback = (message: JudgeProgressMessage) => void;

const progressCallbacks = new Map<string, Set<ProgressCallback>>();

export function addProgressListener(submissionId: string, callback: ProgressCallback): void {
  if (!progressCallbacks.has(submissionId)) {
    progressCallbacks.set(submissionId, new Set());
  }
  progressCallbacks.get(submissionId)!.add(callback);
}

export function removeProgressListener(submissionId: string, callback: ProgressCallback): void {
  progressCallbacks.get(submissionId)?.delete(callback);
}

export function notifyProgress(message: JudgeProgressMessage): void {
  const callbacks = progressCallbacks.get(message.submissionId);
  if (callbacks) {
    for (const cb of callbacks) {
      try {
        cb(message);
      } catch (err) {
        console.error('Progress callback error:', err);
      }
    }
  }
}

export async function enqueueJudgeTask(task: JudgeTask): Promise<void> {
  await judgeQueue.add(task);
  console.log(`[Queue] 评测任务已入队: ${task.submissionId}`);
}

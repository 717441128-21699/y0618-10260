import Queue from 'bull';
import Redis from 'ioredis';
import type { JudgeTask, JudgeProgressMessage } from '../types';

const REDIS_URL = process.env.REDIS_URL || 'redis://127.0.0.1:6379';
const PROGRESS_CHANNEL = 'oj:judge_progress';

export const judgeQueue = new Queue<JudgeTask>('judge', REDIS_URL, {
  defaultJobOptions: {
    attempts: 1,
    removeOnComplete: true,
    removeOnFail: false,
  },
});

const pubClient = new Redis(REDIS_URL);
const subClient = new Redis(REDIS_URL);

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

function notifyLocalListeners(message: JudgeProgressMessage): void {
  const callbacks = progressCallbacks.get(message.submissionId);
  if (callbacks) {
    for (const cb of callbacks) {
      try {
        cb(message);
      } catch (err) {
        console.error('[Progress] Local callback error:', err);
      }
    }
  }
}

subClient.on('message', (channel: string, messageStr: string) => {
  if (channel !== PROGRESS_CHANNEL) return;
  try {
    const message: JudgeProgressMessage = JSON.parse(messageStr);
    notifyLocalListeners(message);
  } catch (err) {
    console.error('[Progress] Failed to parse message:', err);
  }
});

subClient.subscribe(PROGRESS_CHANNEL, (err) => {
  if (err) {
    console.error('[Progress] Failed to subscribe Redis channel:', err);
  } else {
    console.log(`[Progress] Subscribed to Redis channel: ${PROGRESS_CHANNEL}`);
  }
});

export function notifyProgress(message: JudgeProgressMessage): void {
  notifyLocalListeners(message);
  try {
    pubClient.publish(PROGRESS_CHANNEL, JSON.stringify(message));
  } catch (err) {
    console.error('[Progress] Failed to publish to Redis:', err);
  }
}

export async function enqueueJudgeTask(task: JudgeTask): Promise<void> {
  await judgeQueue.add(task);
  console.log(`[Queue] 评测任务已入队: ${task.submissionId}`);
}

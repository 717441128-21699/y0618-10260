import { judgeQueue, notifyProgress } from '../queue';
import { judgeTestCases } from '../sandbox';
import { updateSubmissionResult, initDb } from '../database';
import { broadcastProgress } from '../websocket';
import type { JudgeTask, JudgeProgressMessage, JudgeStatus, TestCaseResult } from '../types';

async function processJob(job: { id: string; data: JudgeTask }): Promise<void> {
  const task = job.data;
  console.log(`[Worker] 开始处理任务: ${task.submissionId} (job ${job.id})`);

  const startedMessage: JudgeProgressMessage = {
    type: 'started',
    submissionId: task.submissionId,
    totalTestCases: task.testCases.length,
  };
  notifyProgress(startedMessage);
  broadcastProgress(startedMessage);

  try {
    const judgeResult = await judgeTestCases(
      task.language,
      task.code,
      task.testCases,
      {
        timeLimit: task.timeLimit,
        memoryLimit: task.memoryLimit,
      },
      (index, result) => {
        const progressMessage: JudgeProgressMessage = {
          type: 'test_case',
          submissionId: task.submissionId,
          currentTestCase: index,
          totalTestCases: task.testCases.length,
          result,
        };
        notifyProgress(progressMessage);
        broadcastProgress(progressMessage);
        console.log(
          `[Worker] 提交 ${task.submissionId}: 测试用例 ${index + 1}/${task.testCases.length} - ${result.status}`
        );
      }
    );

    const finalStatus: JudgeStatus = judgeResult.finalStatus;

    updateSubmissionResult(task.submissionId, {
      status: finalStatus,
      totalTime: judgeResult.totalTime,
      totalMemory: judgeResult.totalMemory,
      testCaseResults: judgeResult.testCaseResults,
      errorMessage: judgeResult.errorMessage,
    });

    const completedMessage: JudgeProgressMessage = {
      type: 'completed',
      submissionId: task.submissionId,
      totalTestCases: task.testCases.length,
      finalResult: {
        status: finalStatus,
        totalTime: judgeResult.totalTime,
        totalMemory: judgeResult.totalMemory,
        testCaseResults: judgeResult.testCaseResults,
        errorMessage: judgeResult.errorMessage,
      },
    };
    notifyProgress(completedMessage);
    broadcastProgress(completedMessage);

    console.log(`[Worker] 任务完成: ${task.submissionId} - ${finalStatus}`);
  } catch (err: any) {
    console.error(`[Worker] 任务异常: ${task.submissionId}`, err);

    const errorResults = task.testCases.map((tc) => ({
      testCaseId: tc.id,
      status: 'system_error' as JudgeStatus,
      time: 0,
      memory: 0,
      errorMessage: err?.message || 'Unknown error',
    }));

    updateSubmissionResult(task.submissionId, {
      status: 'system_error',
      totalTime: 0,
      totalMemory: 0,
      testCaseResults: errorResults,
      errorMessage: err?.message || 'Unknown error',
    });

    const errorMessage: JudgeProgressMessage = {
      type: 'completed',
      submissionId: task.submissionId,
      totalTestCases: task.testCases.length,
      finalResult: {
        status: 'system_error',
        totalTime: 0,
        totalMemory: 0,
        testCaseResults: errorResults,
        errorMessage: err?.message || 'Unknown error',
      },
    };
    notifyProgress(errorMessage);
    broadcastProgress(errorMessage);
  }
}

async function startWorker() {
  await initDb();

  judgeQueue.process(1, async (job: any) => {
    await processJob(job);
  });

  judgeQueue.on('error', (error) => {
    console.error('[Worker] 队列错误:', error);
  });

  judgeQueue.on('failed', (job: any, err) => {
    console.error(`[Worker] 任务失败: ${job?.id}`, err);
  });

  console.log('🧑‍💻 评测Worker已启动，等待任务...');
  console.log(`   监听队列: judge`);
}

startWorker().catch(console.error);

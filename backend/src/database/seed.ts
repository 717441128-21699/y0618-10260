import { v4 as uuidv4 } from 'uuid';
import { initDb, createProblem, createUser, getProblemById, getUserByUsername } from './index';
import type { Problem, TestCase } from '../types';

function makeTestCase(input: string, expectedOutput: string): TestCase {
  return {
    id: uuidv4(),
    input,
    expectedOutput,
  };
}

const problems: Omit<Problem, 'createdAt'>[] = [
  {
    id: uuidv4(),
    title: 'A + B 问题',
    description: `## 题目描述

给定两个整数 A 和 B，输出它们的和。

## 输入格式

一行，包含两个整数 A 和 B，用空格分隔。

## 输出格式

一行，输出 A + B 的结果。

## 示例

输入:
\`\`\`
1 2
\`\`\`

输出:
\`\`\`
3
\`\`\``,
    timeLimit: 1000,
    memoryLimit: 128,
    testCases: [
      makeTestCase('1 2', '3'),
      makeTestCase('100 200', '300'),
      makeTestCase('-5 5', '0'),
      makeTestCase('0 0', '0'),
      makeTestCase('999999 1', '1000000'),
    ],
  },
  {
    id: uuidv4(),
    title: '斐波那契数列',
    description: `## 题目描述

给定一个正整数 n，输出斐波那契数列的第 n 项。斐波那契数列的前两项为 1, 1，之后每一项是前两项之和。

## 输入格式

一行，包含一个正整数 n (1 ≤ n ≤ 30)。

## 输出格式

一行，输出斐波那契数列第 n 项的值。

## 示例

输入:
\`\`\`
6
\`\`\`

输出:
\`\`\`
8
\`\`\`

说明: 1, 1, 2, 3, 5, 8`,
    timeLimit: 1000,
    memoryLimit: 128,
    testCases: [
      makeTestCase('1', '1'),
      makeTestCase('2', '1'),
      makeTestCase('5', '5'),
      makeTestCase('10', '55'),
      makeTestCase('20', '6765'),
    ],
  },
  {
    id: uuidv4(),
    title: '数字反转',
    description: `## 题目描述

给定一个整数，将其数字反转后输出。如果反转后的数字有前导零，则忽略前导零。如果是负数，负号保留在前面。

## 输入格式

一行，包含一个整数 n。

## 输出格式

一行，输出反转后的数字。

## 示例

输入:
\`\`\`
12345
\`\`\`

输出:
\`\`\`
54321
\`\`\`

输入:
\`\`\`
-123
\`\`\`

输出:
\`\`\`
-321
\`\`\``,
    timeLimit: 1000,
    memoryLimit: 128,
    testCases: [
      makeTestCase('123', '321'),
      makeTestCase('-456', '-654'),
      makeTestCase('100', '1'),
      makeTestCase('0', '0'),
      makeTestCase('10500', '501'),
    ],
  },
  {
    id: uuidv4(),
    title: '素数判定',
    description: `## 题目描述

给定一个正整数 n，判断它是否为素数（质数）。素数是指大于 1 且只能被 1 和自身整除的整数。

## 输入格式

一行，包含一个正整数 n (2 ≤ n ≤ 10000)。

## 输出格式

一行，如果是素数输出 "Yes"，否则输出 "No"。

## 示例

输入:
\`\`\`
7
\`\`\`

输出:
\`\`\`
Yes
\`\`\``,
    timeLimit: 1000,
    memoryLimit: 128,
    testCases: [
      makeTestCase('2', 'Yes'),
      makeTestCase('4', 'No'),
      makeTestCase('17', 'Yes'),
      makeTestCase('100', 'No'),
      makeTestCase('9973', 'Yes'),
    ],
  },
  {
    id: uuidv4(),
    title: '字符串回文',
    description: `## 题目描述

给定一个字符串，判断它是否为回文串。回文串是指正读和反读都相同的字符串。

## 输入格式

一行，包含一个字符串（仅含小写英文字母，长度 ≤ 100）。

## 输出格式

一行，如果是回文输出 "Yes"，否则输出 "No"。

## 示例

输入:
\`\`\`
abcba
\`\`\`

输出:
\`\`\`
Yes
\`\`\``,
    timeLimit: 1000,
    memoryLimit: 128,
    testCases: [
      makeTestCase('abcba', 'Yes'),
      makeTestCase('hello', 'No'),
      makeTestCase('a', 'Yes'),
      makeTestCase('abba', 'Yes'),
      makeTestCase('code', 'No'),
    ],
  },
];

const seedUsers = ['Alice', 'Bob', 'Charlie'];

async function seed() {
  await initDb();
  console.log('开始初始化数据库...');

  for (const username of seedUsers) {
    if (!getUserByUsername(username)) {
      createUser(uuidv4(), username);
      console.log(`创建用户: ${username}`);
    }
  }

  // Check existing problems count
  const { getAllProblems } = require('./index');
  const existingProblems = getAllProblems();
  if (existingProblems.length === 0) {
    for (const p of problems) {
      const problem: Problem = {
        ...p,
        createdAt: Date.now(),
      };
      createProblem(problem);
      console.log(`创建题目: ${problem.title} (${problem.testCases.length} 个测试用例)`);
    }
  } else {
    console.log('题目已存在，跳过初始化');
  }

  console.log('初始化完成！');
}

seed().catch(console.error);

import axios from 'axios';
import type {
  User,
  Problem,
  Submission,
  SubmissionListItem,
  LeaderboardEntry,
  ProgrammingLanguage,
} from '../types';

const api = axios.create({
  baseURL: '/api',
  timeout: 10000,
});

export const userApi = {
  login: async (username: string): Promise<User> => {
    const res = await api.post<User>('/users/login', { username });
    return res.data;
  },
  getById: async (id: string): Promise<User> => {
    const res = await api.get<User>(`/users/${id}`);
    return res.data;
  },
};

export const problemApi = {
  list: async (): Promise<(Problem & { testCaseCount: number })[]> => {
    const res = await api.get('/problems');
    return res.data;
  },
  getById: async (id: string): Promise<Problem> => {
    const res = await api.get(`/problems/${id}`);
    return res.data;
  },
};

export const submissionApi = {
  create: async (data: {
    userId: string;
    problemId: string;
    language: ProgrammingLanguage;
    code: string;
  }): Promise<{ id: string; status: string; createdAt: number }> => {
    const res = await api.post('/submissions', data);
    return res.data;
  },
  getById: async (id: string): Promise<Submission> => {
    const res = await api.get(`/submissions/${id}`);
    return res.data;
  },
  getByUser: async (userId: string): Promise<SubmissionListItem[]> => {
    const res = await api.get(`/submissions/user/${userId}`);
    return res.data;
  },
};

export const leaderboardApi = {
  list: async (): Promise<LeaderboardEntry[]> => {
    const res = await api.get('/leaderboard');
    return res.data;
  },
};

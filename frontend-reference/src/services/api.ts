
const API_BASE =
  import.meta.env.VITE_API_BASE_URL ||
  'http://127.0.0.1:8001/api/v1';

// --------------------------------------------------
// TYPES
// --------------------------------------------------

type LoginPayload = {
  email: string;
  password: string;
  organization_slug?: string;
};

export type LoginResult = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: {
    id: string;
    organization_id: string;
    email: string;
    full_name: string;
    is_active: boolean;
    is_verified: boolean;
    roles: string[];
  };
};

// --------------------------------------------------
// TOKEN MANAGEMENT
// --------------------------------------------------

let accessToken: string | null = localStorage.getItem('tg_access_token');
let refreshToken: string | null = localStorage.getItem('tg_refresh_token');

function saveTokens(access: string, refresh: string) {
  accessToken = access;
  refreshToken = refresh;

  localStorage.setItem('tg_access_token', access);
  localStorage.setItem('tg_refresh_token', refresh);
}

function clearTokens() {
  accessToken = null;
  refreshToken = null;

  localStorage.removeItem('tg_access_token');
  localStorage.removeItem('tg_refresh_token');
}

// --------------------------------------------------
// COMMON API REQUEST HANDLER
// --------------------------------------------------

async function request<T>(
  path: string,
  init: RequestInit = {},
  retry = true
): Promise<T> {
  const headers = new Headers(init.headers);

  if (!(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  let response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
  });

  // Refresh token if access token has expired
  if (
    response.status === 401 &&
    retry &&
    refreshToken &&
    !path.startsWith('/auth/')
  ) {
    try {
      const rotated = await request<LoginResult>(
        '/auth/refresh',
        {
          method: 'POST',
          body: JSON.stringify({
            refresh_token: refreshToken,
          }),
        },
        false
      );

      saveTokens(
        rotated.access_token,
        rotated.refresh_token
      );

      headers.set(
        'Authorization',
        `Bearer ${rotated.access_token}`
      );

      response = await fetch(`${API_BASE}${path}`, {
        ...init,
        headers,
      });
    } catch {
      clearTokens();
    }
  }

  if (!response.ok) {
    let message = `API request failed (${response.status})`;

    try {
      const body = await response.json();

      if (typeof body.detail === 'string') {
        message = body.detail;
      }
    } catch {
      // Response did not contain JSON.
    }

    throw new Error(message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return response.json() as Promise<T>;
}

// --------------------------------------------------
// AUTHENTICATION API
// --------------------------------------------------

export const authApi = {
  async login(payload: LoginPayload): Promise<LoginResult> {
    const result = await request<LoginResult>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      false
    );

    saveTokens(
      result.access_token,
      result.refresh_token
    );

    return result;
  },

  async me() {
    return request<LoginResult['user']>('/auth/me');
  },

  async changePassword(current_password: string, new_password: string) {
    return request<{ message: string }>('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    });
  },

  async logout() {
    const token = refreshToken;

    try {
      if (token) {
        await request(
          '/auth/logout',
          {
            method: 'POST',
            body: JSON.stringify({
              refresh_token: token,
            }),
          },
          false
        );
      }
    } finally {
      clearTokens();
    }
  },

  clear: clearTokens,
};

// --------------------------------------------------
// ADMIN API
// --------------------------------------------------

export const adminApi = {
  dashboard: () =>
    request<{
      total_users: number;
      active_users: number;
      inactive_users: number;
      total_admins: number;
          total_candidates: number;
      active_exams: number;
      completed_exams: number;
      average_score: number;
      highest_score: number;
      highest_scorer: string | null;
      lowest_score: number;
      todays_exams: number;
      online_candidates: number;
      warnings_24h: number;
      cheating_flags: number;
      results_per_day: Array<{ day: string; total: number; passed: number }>;
      average_score_by_exam: Array<{ exam: string; score: number }>;
    }>('/admin/dashboard'),

  listUsers: (
    params: {
      page?: number;
      page_size?: number;
      search?: string;
      role?: string;
    } = {}
  ) => {
    const query = new URLSearchParams();

    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') {
        query.set(key, String(value));
      }
    });

    return request<{
      items: any[];
      total: number;
      page: number;
      page_size: number;
    }>(`/admin/users?${query}`);
  },

  createUser: (payload: {
    email: string;
    full_name: string;
    password: string;
    role: 'admin' | 'candidate';
  }) =>
    request('/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (
    id: string,
    payload: {
      full_name?: string;
      is_active?: boolean;
        }
  ) =>
    request(`/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deactivateUser: (id: string) =>
    request(`/admin/users/${id}`, {
      method: 'DELETE',
    }),

  roles: () =>
    request<
      Array<{
        id: number;
        name: string;
        description: string;
      }>
    >('/admin/roles'),

  auditLogs: (limit = 100) =>
    request<any[]>(`/admin/audit-logs?limit=${limit}`),

  settings: () =>
    request('/admin/settings'),

  updateSetting: (
    key: string,
    value: Record<string, unknown>
  ) =>
    request(`/admin/settings/${encodeURIComponent(key)}`, {
      method: 'PUT',
      body: JSON.stringify({ value }),
    }),
};

// --------------------------------------------------
// CANDIDATE MANAGEMENT API
// --------------------------------------------------

export const candidateApi = {
  list: (
    params: {
      page?: number;
      page_size?: number;
      search?: string;
      status?: string;
    } = {}
  ) => {
    const query = new URLSearchParams();

    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') {
        query.set(key, String(value));
      }
    });

    return request<{
      items: Array<any>;
      total: number;
      page: number;
      page_size: number;
    }>(`/admin/candidates?${query}`);
  },

  get: (userId: string) =>
    request<any>(`/admin/candidates/${userId}`),

  create: (payload: {
    full_name: string;
    email: string;
    candidate_code: string;
    password: string;
    mobile?: string | null;
    department_id?: string | null;
    exam_id?: string | null;
  }) =>
    request<any>('/admin/candidates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (
    userId: string,
    payload: {
      full_name?: string;
      email?: string;
      mobile?: string | null;
      department_id?: string | null;
      exam_id?: string | null;
      profile_status?: 'invited' | 'active' | 'suspended';
      is_active?: boolean;
    }
  ) =>
    request<any>(`/admin/candidates/${userId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deactivate: (userId: string) =>
    request(`/admin/candidates/${userId}`, {
      method: 'DELETE',
    }),

  resetPassword: (userId: string, newPassword: string) =>
    request(`/admin/candidates/${userId}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ new_password: newPassword }),
    }),

  permanentlyDelete: (userId: string) =>
    request(`/admin/candidates/${userId}/permanent`, {
      method: 'DELETE',
    }),

  departments: () =>
    request<
      Array<{
        id: string;
        name: string;
        description?: string | null;
        is_active: boolean;
      }>
    >('/admin/departments'),

  createDepartment: (payload: {
    name: string;
    description?: string;
  }) =>
    request<{
      id: string;
      name: string;
      description: string | null;
      is_active: boolean;
    }>('/admin/departments', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  exams: () =>
    request<
      Array<{
        id: string;
        title: string;
        code: string;
        status: string;
        duration_minutes: number;
        scheduled_at: string | null;
        candidate_count: number;
      }>
    >('/admin/exams'),

  assignExam: (userId: string, examId: string) =>
    request(`/admin/candidates/${userId}/assign-exam`, {
      method: 'POST',
      body: JSON.stringify({
        exam_id: examId,
      }),
    }),

  invite: (userId: string) =>
    request<{
      invitation_id: string;
      candidate_user_id: string;
      expires_at: string;
      email_sent: boolean;
      delivery_mode: string;
      message: string;
    }>(`/admin/candidates/${userId}/invite`, {
      method: 'POST',
    }),

  acceptInvitation: (invitation_token: string, new_password: string) =>
    request('/invitations/accept', {
      method: 'POST',
      body: JSON.stringify({ invitation_token, new_password }),
    }),

  importCsv: (file: File) => {
    const form = new FormData();
    form.append('file', file);

    const headers = new Headers();

    if (accessToken) {
      headers.set('Authorization', `Bearer ${accessToken}`);
    }

    return fetch(`${API_BASE}/admin/candidates/import-csv`, {
      method: 'POST',
      headers,
      body: form,
    }).then(async (response) => {
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));

        throw new Error(
          body.detail || `CSV import failed (${response.status})`
        );
      }

      return response.json();
    });
  },
  assignExams: (userId: string, payload: {exam_ids:string[];available_from?:string|null;available_until?:string|null;attempt_limit:number;notify_email:boolean;notify_in_app:boolean}) => request<any>(`/admin/candidates/${userId}/assign-exams`, { method:'POST', body:JSON.stringify(payload) }),
  assignmentHistory: (userId: string) => request<any>(`/admin/candidates/${userId}/assignments`),
  updateAssignment: (assignmentId:string,payload:Record<string,unknown>) => request<any>(`/admin/assignments/${assignmentId}`,{method:'PATCH',body:JSON.stringify(payload)})
};

// --------------------------------------------------
// EXAM MANAGEMENT API
// --------------------------------------------------

export const examApi = {
  list: () =>
    request<Array<{
      id: string;
      title: string;
      code: string;
      status: string;
      duration_minutes: number;
      scheduled_at: string | null;
      candidate_count: number;
    }>>('/admin/exams'),

  create: (payload: Record<string, unknown>) =>
    request('/admin/exams', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  update: (
    id: string,
    payload: Record<string, unknown>
  ) =>
    request(`/admin/exams/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  validate: (id: string) =>
    request(`/admin/exams/${id}/validate`, { method: 'POST' }),

  publish: (id: string) =>
    request(`/admin/exams/${id}/publish`, {
      method: 'POST',
    }),

  attachQuestion: (
    id: string,
    payload: {
      question_id: string;
      position: number;
      marks_override?: number;
    }
  ) =>
    request(`/admin/exams/${id}/questions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createQuestion: (id: string, payload: Record<string, unknown>) =>
    request(`/admin/exams/${id}/questions/create`, { method: 'POST', body: JSON.stringify(payload) }),

  importQuestions: (id: string, file: File, confirm = false) => {
    const body = new FormData();
    body.append('file', file);
    return request(`/admin/exams/${id}/questions/import?confirm=${confirm}`, { method: 'POST', body });
  },
};

// --------------------------------------------------
// QUESTION BANK API
// --------------------------------------------------

export const questionApi = {
  list: (
    params: {
      subject?: string;
      difficulty?: string;
      search?: string;
    } = {}
  ) => {
    const query = new URLSearchParams();

    Object.entries(params).forEach(([key, value]) => {
      if (value) {
        query.set(key, value);
      }
    });

    return request<any[]>(`/admin/questions?${query}`);
  },

  create: (payload: Record<string, unknown>) =>
    request('/admin/questions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  get: (id: string) =>
    request(`/admin/questions/${id}`),

  update: (id: string, payload: Record<string, unknown>) =>
    request(`/admin/questions/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),

  restore: (id: string) =>
    request(`/admin/questions/${id}/restore`, { method: 'POST' }),

  deactivate: (id: string) =>
    request(`/admin/questions/${id}`, {
      method: 'DELETE',
    }),
};

// --------------------------------------------------
// PROCTORING API
// --------------------------------------------------

export const feedbackApi = {
  list: (status?: 'open' | 'reviewed') =>
    request<any[]>(`/admin/feedback${status ? `?status=${status}` : ''}`),
  updateStatus: (id: string, status: 'open' | 'reviewed') =>
    request<any>(`/admin/feedback/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};

export const proctorApi = {
  sessions: () =>
    request<any[]>('/admin/proctor/sessions'),

  events: (sessionId: string) =>
    request<any[]>(`/admin/proctor/sessions/${sessionId}/events`),
};

// --------------------------------------------------
// RESULTS AND REPORTS API
// --------------------------------------------------

export const resultsApi = {
  list: (examId?: string) =>
    request<any[]>(
      `/admin/results${
        examId
          ? `?exam_id=${encodeURIComponent(examId)}`
          : ''
      }`
    ),

  detail: (id: string) =>
    request<any>(`/admin/results/${id}`),

  publish: (id: string) =>
    request<any>(`/admin/results/${id}/publish`, { method: 'POST' }),

  summary: () =>
    request<any>('/admin/reports/summary'),

  exportCsvUrl: `${API_BASE}/admin/reports/results.csv`,
};

// --------------------------------------------------
// CANDIDATE EXAM API
// --------------------------------------------------

export const candidateExamApi = {
  assigned: () =>
    request<any[]>('/candidate/exams'),

  results: () =>
    request<any[]>('/candidate/exams/results'),

  start: (assignmentId: string) =>
    request<any>(`/candidate/exams/assignments/${assignmentId}/start`, {
      method: 'POST',
    }),
  notifications: () => request<any[]>('/candidate/notifications'),
  markNotificationRead: (id: string) => request<any>(`/candidate/notifications/${id}/read`, { method: 'POST' }),

  saveAnswer: (
    attemptId: string,
    questionId: string,
    answer: Record<string, unknown>
  ) =>
    request(
      `/candidate/exams/attempts/${attemptId}/answers/${questionId}`,
      {
        method: 'PUT',
        body: JSON.stringify({ answer }),
      }
    ),

  submit: (attemptId: string) =>
    request(
      `/candidate/exams/attempts/${attemptId}/submit`,
      {
        method: 'POST',
      }
    ),

  recordProctorEvent: (
    attemptId: string,
    payload: {
      event_type: string;
      severity: string;
      details?: Record<string, unknown>;
    }
  ) =>
    request(
      `/candidate/proctor/sessions/${attemptId}/events`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),
};

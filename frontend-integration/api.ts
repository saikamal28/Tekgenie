const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api/v1';

type LoginPayload = {
  email: string;
  password: string;
  role?: 'admin' | 'examiner' | 'candidate';
  organization_slug?: string;
};
export type LoginResult = {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: {
    id: string; organization_id: string; email: string; full_name: string;
    is_active: boolean; is_verified: boolean; roles: string[];
  };
};

let accessToken: string | null = localStorage.getItem('tg_access_token');
let refreshToken: string | null = localStorage.getItem('tg_refresh_token');

function saveTokens(access: string, refresh: string) {
  accessToken = access; refreshToken = refresh;
  localStorage.setItem('tg_access_token', access);
  localStorage.setItem('tg_refresh_token', refresh);
}
function clearTokens() {
  accessToken = null; refreshToken = null;
  localStorage.removeItem('tg_access_token');
  localStorage.removeItem('tg_refresh_token');
}
async function request<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Content-Type', 'application/json');
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
  let response = await fetch(`${API_BASE}${path}`, {...init, headers});
  if (response.status === 401 && retry && refreshToken && !path.startsWith('/auth/')) {
    try {
      const rotated = await request<LoginResult>('/auth/refresh', {
        method: 'POST', body: JSON.stringify({refresh_token: refreshToken})
      }, false);
      saveTokens(rotated.access_token, rotated.refresh_token);
      headers.set('Authorization', `Bearer ${rotated.access_token}`);
      response = await fetch(`${API_BASE}${path}`, {...init, headers});
    } catch {
      clearTokens();
    }
  }
  if (!response.ok) {
    let message = `API request failed (${response.status})`;
    try {
      const body = await response.json();
      message = typeof body.detail === 'string' ? body.detail : message;
    } catch { /* response had no JSON body */ }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const authApi = {
  async login(payload: LoginPayload): Promise<LoginResult> {
    const result = await request<LoginResult>('/auth/login', {
      method: 'POST', body: JSON.stringify(payload)
    }, false);
    saveTokens(result.access_token, result.refresh_token);
    return result;
  },
  async me() { return request<LoginResult['user']>('/auth/me'); },
  async logout() {
    const token = refreshToken;
    try {
      if (token) await request('/auth/logout', {method: 'POST', body: JSON.stringify({refresh_token: token})}, false);
    } finally { clearTokens(); }
  },
  clear: clearTokens,
};

export const adminApi = {
  dashboard: () => request<{
    total_users:number; active_users:number; inactive_users:number;
    total_admins:number; total_examiners:number; total_candidates:number;
  }>('/admin/dashboard'),
  listUsers: (params: {page?:number; page_size?:number; search?:string; role?:string} = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key,value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    return request<{items:any[]; total:number; page:number; page_size:number}>(`/admin/users?${query}`);
  },
  createUser: (payload: {email:string; full_name:string; password:string; role:'admin'|'examiner'|'candidate'}) =>
    request('/admin/users', {method:'POST', body:JSON.stringify(payload)}),
  updateUser: (id:string, payload:{full_name?:string; is_active?:boolean; role?:'admin'|'examiner'|'candidate'}) =>
    request(`/admin/users/${id}`, {method:'PATCH', body:JSON.stringify(payload)}),
  deactivateUser: (id:string) => request(`/admin/users/${id}`, {method:'DELETE'}),
  roles: () => request<Array<{id:number;name:string;description:string}>>('/admin/roles'),
  auditLogs: (limit=50) => request(`/admin/audit-logs?limit=${limit}`),
  settings: () => request('/admin/settings'),
  updateSetting: (key:string, value:Record<string,unknown>) =>
    request(`/admin/settings/${encodeURIComponent(key)}`, {method:'PUT', body:JSON.stringify({value})}),
};


export const candidateApi = {
  list: (params: {page?:number; page_size?:number; search?:string; status?:string} = {}) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key,value]) => { if (value !== undefined && value !== '') query.set(key, String(value)); });
    return request<{items:Array<any>; total:number; page:number; page_size:number}>(`/admin/candidates?${query}`);
  },
  get: (userId:string) => request<any>(`/admin/candidates/${userId}`),
  create: (payload:{full_name:string; email:string; candidate_code:string; password:string; mobile?:string|null; department_id?:string|null; exam_id?:string|null}) =>
    request<any>('/admin/candidates', {method:'POST', body:JSON.stringify(payload)}),
  update: (userId:string, payload:{full_name?:string; mobile?:string|null; department_id?:string|null; profile_status?:'invited'|'active'|'suspended'; is_active?:boolean}) =>
    request<any>(`/admin/candidates/${userId}`, {method:'PATCH', body:JSON.stringify(payload)}),
  deactivate: (userId:string) => request(`/admin/candidates/${userId}`, {method:'DELETE'}),
  departments: () => request<Array<{id:string;name:string;description?:string|null;is_active:boolean}>>('/admin/departments'),
  createDepartment: (payload:{name:string;description?:string}) => request<{id:string;name:string;description:string|null;is_active:boolean}>('/admin/departments', {method:'POST',body:JSON.stringify(payload)}),
  exams: () => request<Array<{id:string;title:string;code:string;status:string;duration_minutes:number;scheduled_at:string|null}>>('/admin/exams'),
  assignExam: (userId:string, examId:string) => request(`/admin/candidates/${userId}/assign-exam`, {method:'POST',body:JSON.stringify({exam_id:examId})}),
  invite: (userId:string) => request<{invitation_id:string;candidate_user_id:string;expires_at:string;invitation_token:string;message:string}>(`/admin/candidates/${userId}/invite`, {method:'POST'}),
  acceptInvitation: (invitation_token:string) => request('/invitations/accept', {method:'POST',body:JSON.stringify({invitation_token})}),
  importCsv: (file:File) => {
    const form = new FormData(); form.append('file', file);
    const headers = new Headers(); if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    return fetch(`${API_BASE}/admin/candidates/import-csv`, {method:'POST',headers,body:form}).then(async response => {
      if (!response.ok) { const body = await response.json().catch(()=>({})); throw new Error(body.detail || `CSV import failed (${response.status})`); }
      return response.json();
    });
  },
};

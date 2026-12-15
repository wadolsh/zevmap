const TOKEN_KEY = 'zevmap_token';
const MY_CAR_KEY = 'zevmap_selected_vehicle';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export function getSelectedVehicleCode(): string {
  return localStorage.getItem(MY_CAR_KEY) || '';
}

export function setSelectedVehicleCode(code: string): void {
  if (code) localStorage.setItem(MY_CAR_KEY, code);
  else localStorage.removeItem(MY_CAR_KEY);
}

async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    throw new Error(data?.message || data?.error || `HTTP ${res.status}`);
  }
  return data as T;
}

function qs(params: Record<string, any>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '' && v !== false) {
      sp.set(k, String(v));
    }
  }
  const s = sp.toString();
  return s ? `?${s}` : '';
}

// Auth
export const login = (email: string, password: string) =>
  request('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
export const loginWithLine = (payload: {
  idToken?: string;
  code?: string;
  redirectUri?: string;
  channelId?: string;
  codeVerifier?: string;
  lang?: string;
}) => request('/api/auth/line', { method: 'POST', body: JSON.stringify(payload) });
export const loginWithFirebase = (idToken: string, lang?: string) =>
  request('/api/auth/firebase', { method: 'POST', body: JSON.stringify({ idToken, lang }) });
export const register = (payload: any) =>
  request('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) });
export const getMe = () => request('/api/auth/me');

// Stations & Zones
export const listStations = (params: Record<string, any> = {}) =>
  request(`/api/v1/stations${qs(params)}`);
export const getStation = (id: string, vehicleCode?: string) =>
  request(`/api/v1/stations/${encodeURIComponent(id)}${qs({ vehicleCode })}`);
export const createStation = (payload: any) =>
  request('/api/v1/stations', { method: 'POST', body: JSON.stringify(payload) });
export const createStationReport = (stationId: string, payload: any) =>
  request(`/api/v1/stations/${encodeURIComponent(stationId)}/reports`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
export const listZones = () => request('/api/v1/stations/zones');

// Catalog (Chargers, EVs, Compatibility)
export const listChargerModels = (params: Record<string, any> = {}) =>
  request(`/api/v1/catalog/chargers${qs(params)}`);
export const getChargerModel = (code: string) =>
  request(`/api/v1/catalog/chargers/${encodeURIComponent(code)}`);
export const listEvModels = (params: Record<string, any> = {}) =>
  request(`/api/v1/catalog/vehicles${qs(params)}`);
export const listNetworks = () => request('/api/v1/catalog/networks');
export const calculateCompatibility = (params: Record<string, any>) =>
  request(`/api/v1/catalog/compatibility/calculate${qs(params)}`);
export const getCompatibilityHeatmap = (mode: 'peak' | 'post' = 'peak') =>
  request(`/api/v1/catalog/compatibility/heatmap${qs({ mode })}`);

// Energy & Subsidies
export const simulateEnergy = (payload: any) =>
  request('/api/v1/energy/simulate', { method: 'POST', body: JSON.stringify(payload) });
export const trackBrokerageLead = (payload: any) =>
  request('/api/v1/energy/leads', { method: 'POST', body: JSON.stringify(payload) });
export const listSubsidies = (prefectureCode?: string) =>
  request(`/api/v1/energy/subsidies${qs({ prefectureCode })}`);

// Garage & My Note
export const getGarageOverview = () => request('/api/v1/garage/overview');
export const addUserVehicle = (payload: any) =>
  request('/api/v1/garage/vehicles', { method: 'POST', body: JSON.stringify(payload) });
export const setPrimaryVehicle = (id: string) =>
  request(`/api/v1/garage/vehicles/${encodeURIComponent(id)}/primary`, { method: 'PUT' });
export const deleteUserVehicle = (id: string) =>
  request(`/api/v1/garage/vehicles/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const addChargeCard = (payload: any) =>
  request('/api/v1/garage/cards', { method: 'POST', body: JSON.stringify(payload) });
export const deleteChargeCard = (id: string) =>
  request(`/api/v1/garage/cards/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const addChargingLog = (payload: any) =>
  request('/api/v1/garage/logs', { method: 'POST', body: JSON.stringify(payload) });
export const deleteChargingLog = (id: string) =>
  request(`/api/v1/garage/logs/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const exportGarageCsv = (businessOnly = false) =>
  request(`/api/v1/garage/export${qs({ businessOnly })}`);

// Community
export const listPosts = (params: Record<string, any> = {}) =>
  request(`/api/v1/community/posts${qs(params)}`);
export const getPost = (id: string) => request(`/api/v1/community/posts/${encodeURIComponent(id)}`);
export const createPost = (payload: any) =>
  request('/api/v1/community/posts', { method: 'POST', body: JSON.stringify(payload) });
export const deletePost = (id: string) =>
  request(`/api/v1/community/posts/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const togglePostLike = (id: string) =>
  request(`/api/v1/community/posts/${encodeURIComponent(id)}/like`, { method: 'POST' });
export const listComments = (postId: string, params: Record<string, any> = {}) =>
  request(`/api/v1/community/posts/${encodeURIComponent(postId)}/comments${qs(params)}`);
export const createComment = (postId: string, content: string) =>
  request(`/api/v1/community/posts/${encodeURIComponent(postId)}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content }),
  });

// Admin & Dynamic Forms
export const getAdminStats = () => request('/api/v1/admin/stats');
export const listAdminReports = (params: Record<string, any> = {}) =>
  request(`/api/v1/admin/reports${qs(params)}`);
export const moderateReport = (id: string, decision: 'VERIFIED' | 'REJECTED', confirmedModelCode?: string) =>
  request(`/api/v1/admin/reports/${encodeURIComponent(id)}/moderate`, {
    method: 'PUT',
    body: JSON.stringify({ decision, confirmedModelCode }),
  });
export const listAdminUsers = (params: Record<string, any> = {}) =>
  request(`/api/v1/admin/users${qs(params)}`);
export const updateAdminUserRole = (id: string, role: string) =>
  request(`/api/v1/admin/users/${encodeURIComponent(id)}/role`, {
    method: 'PUT',
    body: JSON.stringify({ role }),
  });
export const listFormSchemas = (target?: string) =>
  request(`/api/v1/admin/form-schemas${qs({ target })}`);
export const createFormSchema = (payload: any) =>
  request('/api/v1/admin/form-schemas', { method: 'POST', body: JSON.stringify(payload) });
export const deleteFormSchema = (id: string) =>
  request(`/api/v1/admin/form-schemas/${encodeURIComponent(id)}`, { method: 'DELETE' });

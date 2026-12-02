const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
const SESSION_KEY = 'leadgptToken';

export function getSessionToken() {
  if (typeof window === 'undefined') return '';
  const token = sessionStorage.getItem(SESSION_KEY);
  if (token) return token;
  const legacyToken = localStorage.getItem(SESSION_KEY);
  if (legacyToken) {
    sessionStorage.setItem(SESSION_KEY, legacyToken);
    localStorage.removeItem(SESSION_KEY);
  }
  return legacyToken || '';
}
export const setSessionToken = (token) => sessionStorage.setItem(SESSION_KEY, token);
export const clearSessionToken = () => {
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(SESSION_KEY);
};

export async function api(path, options = {}) {
  const token = getSessionToken();
  const headers = new Headers(options.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  let response;
  try { response = await fetch(`${API_URL}${path}`, { ...options, headers, cache: 'no-store' }); }
  catch { throw new Error(`Backend unavailable at ${API_URL}. Start the API and its database services, then try again.`); }
  const payload = await response.json().catch(() => ({}));
  if (response.status === 401 && path !== '/auth/login' && typeof window !== 'undefined') {
    clearSessionToken();
    window.location.assign('/login');
  }
  if (!response.ok) throw new Error(payload.message || `Request failed (${response.status})`);
  return payload;
}

const post = (path, body) => api(path, { method: 'POST', body: JSON.stringify(body) });

export const getDashboard = async () => (await api('/dashboard')).data;
export const login = (credentials) => post('/auth/login', credentials);
export const getCampaigns = () => api('/campaigns');
export const createCampaign = (campaign) => post('/campaigns', campaign);
export const activateCampaign = (id) => post(`/campaigns/${id}/activate`);
export const resumeCampaign = (id) => post(`/campaigns/${id}/resume`);
export const getCampaign = (id) => api(`/campaigns/${id}`);
export const getCampaignProspects = (id) => api(`/campaigns/${id}/prospects`);
export const importProspects = (id, form) => api(`/campaigns/${id}/prospects/import`, { method: 'POST', body: form });
export const getMailboxes = () => api('/mailboxes');
export const connectMailbox = () => api('/mailboxes/nylas/connect');
export const disconnectMailbox = (id) => post(`/mailboxes/${id}/disconnect`);
export const getInbox = () => api('/inbox');
export const getJobs = () => api('/jobs');
export const getProspect = (id) => api(`/prospects/${id}`);

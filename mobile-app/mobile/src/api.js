import * as SecureStore from 'expo-secure-store';

const BASE = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';
const KEY = 'pw_token';
let token = null;
let onUnauthorized = () => {};

export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };
export async function loadToken() { token = await SecureStore.getItemAsync(KEY); return token; }
export async function saveToken(t) { token = t; await SecureStore.setItemAsync(KEY, t); }
export async function clearToken() { token = null; await SecureStore.deleteItemAsync(KEY); }

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('אין חיבור לשרת. בדקי את החיבור לאינטרנט.');
  }
  if (res.status === 401 && token && !path.startsWith('/api/auth/')) { onUnauthorized(); throw new Error('נדרשת התחברות מחדש'); }
  if (res.status === 204) return null;
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error((json && json.error) || 'משהו השתבש');
  return json;
}

export { shekel, toCents, today, thisMonth, reachedGoal, dailyBudget, afford, parseMonth, monthLabel, monthlyNeeded } from './money';

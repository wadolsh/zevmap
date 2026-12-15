import * as api from './api.ts';
import { getLang } from './i18n.ts';

declare const liff: any;

export const LINE_CHANNEL_IDS = {
  dev: '2013185990',
  review: '2013185991',
  prod: '2013185992',
} as const;

const STORAGE_STATE = 'zevmap_line_oauth_state';
const STORAGE_VERIFIER = 'zevmap_line_oauth_verifier';
const STORAGE_REDIRECT = 'zevmap_line_oauth_redirect';
const STORAGE_CHANNEL = 'zevmap_line_oauth_channel';
const STORAGE_POST_PATH = 'zevmap_line_post_login_path';

let liffInitialized = false;

export function getActiveLineChannelId(): string {
  const envChannelId = (import.meta as any).env?.VITE_LINE_CHANNEL_ID;
  if (envChannelId) return String(envChannelId).trim();

  const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.local') ||
    host.endsWith('.lan') ||
    host.startsWith('dev.')
  ) {
    return LINE_CHANNEL_IDS.dev;
  }
  if (host.startsWith('review.') || host.startsWith('stg.') || host.startsWith('staging.')) {
    return LINE_CHANNEL_IDS.review;
  }
  return LINE_CHANNEL_IDS.prod;
}

export function getLineRedirectUri(): string {
  const envRedirect = (import.meta as any).env?.VITE_LINE_REDIRECT_URI;
  if (envRedirect) return String(envRedirect).trim();
  return `${window.location.origin}/login`;
}

function getConfiguredLiffId(): string {
  return String((import.meta as any).env?.VITE_LIFF_ID || '').trim();
}

function randomBase64Url(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  window.crypto.getRandomValues(bytes);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createPkceChallenge(verifier: string): Promise<string | null> {
  if (!window.crypto?.subtle) return null;
  const data = new TextEncoder().encode(verifier);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function loadLiffScript(): Promise<void> {
  if (typeof (window as any).liff !== 'undefined') {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src*="liff/edge/2/sdk.js"]') as HTMLScriptElement | null;
    if (existing) {
      if ((window as any).liff) return resolve();
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', (e) => reject(e));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://static.line-scdn.net/liff/edge/2/sdk.js';
    script.charset = 'utf-8';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = (e) => reject(e);
    document.head.appendChild(script);
  });
}

async function initLiffIfConfigured(force = false): Promise<boolean> {
  const liffId = getConfiguredLiffId();
  if (!liffId) return false;
  if (liffInitialized) return true;

  const isLineApp = typeof navigator !== 'undefined' && /Line/i.test(navigator.userAgent);
  const search = window.location.search || '';
  const hasLiffParams = search.includes('liff') || search.includes('code=') || search.includes('state=');
  if (!force && !isLineApp && !hasLiffParams) return false;

  try {
    await loadLiffScript();
    await (window as any).liff.init({ liffId });
    liffInitialized = true;
    return true;
  } catch (err) {
    console.warn('[ZEVMAP LINE] LIFF init skipped:', err);
    return false;
  }
}

function clearOAuthSession(): void {
  sessionStorage.removeItem(STORAGE_STATE);
  sessionStorage.removeItem(STORAGE_VERIFIER);
  sessionStorage.removeItem(STORAGE_REDIRECT);
  sessionStorage.removeItem(STORAGE_CHANNEL);
  sessionStorage.removeItem(STORAGE_POST_PATH);
}

/**
 * LINE ログインを開始する（LIFF優先、未設定時は LINE Login OAuth 2.1 + PKCE）
 */
export async function startLineLogin(postLoginPath = '/map'): Promise<void> {
  const liffReady = await initLiffIfConfigured(true);
  if (liffReady && typeof liff !== 'undefined') {
    sessionStorage.setItem(STORAGE_POST_PATH, postLoginPath);
    if (!liff.isLoggedIn()) {
      liff.login({ redirectUri: getLineRedirectUri() });
      return;
    }
    const idToken = liff.getIDToken();
    if (idToken) {
      const res = await api.loginWithLine({
        idToken,
        channelId: getActiveLineChannelId(),
        lang: getLang(),
      });
      api.setToken(res.token);
      window.location.href = postLoginPath;
      return;
    }
  }

  const channelId = getActiveLineChannelId();
  const redirectUri = getLineRedirectUri();
  const state = randomBase64Url(16);
  const verifier = randomBase64Url(48);
  const challenge = await createPkceChallenge(verifier);

  sessionStorage.setItem(STORAGE_STATE, state);
  sessionStorage.setItem(STORAGE_REDIRECT, redirectUri);
  sessionStorage.setItem(STORAGE_CHANNEL, channelId);
  sessionStorage.setItem(STORAGE_POST_PATH, postLoginPath);
  if (challenge) {
    sessionStorage.setItem(STORAGE_VERIFIER, verifier);
  } else {
    sessionStorage.removeItem(STORAGE_VERIFIER);
  }

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: channelId,
    redirect_uri: redirectUri,
    state,
    scope: 'profile openid email',
  });
  if (challenge) {
    params.set('code_challenge', challenge);
    params.set('code_challenge_method', 'S256');
  }

  window.location.href = `https://access.line.me/oauth2/v2.1/authorize?${params.toString()}`;
}

export interface LineCallbackResult {
  status: 'none' | 'success' | 'error';
  postLoginPath?: string;
  message?: string;
}

/**
 * ページ起動時に LINE OAuth コールバック（または LIFF セッション）を処理する
 */
export async function handleLineCallback(): Promise<LineCallbackResult> {
  const url = new URL(window.location.href);
  const error = url.searchParams.get('error');
  const errorDesc = url.searchParams.get('error_description');
  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  if (error) {
    clearOAuthSession();
    window.history.replaceState({}, '', url.pathname);
    return { status: 'error', message: errorDesc || error };
  }

  if (code && state) {
    const savedState = sessionStorage.getItem(STORAGE_STATE);
    const savedVerifier = sessionStorage.getItem(STORAGE_VERIFIER) || undefined;
    const savedRedirect = sessionStorage.getItem(STORAGE_REDIRECT) || getLineRedirectUri();
    const savedChannel = sessionStorage.getItem(STORAGE_CHANNEL) || getActiveLineChannelId();
    const postLoginPath = sessionStorage.getItem(STORAGE_POST_PATH) || '/map';

    clearOAuthSession();
    window.history.replaceState({}, '', url.pathname);

    if (savedState && savedState !== state) {
      return { status: 'error', message: 'LINE OAuth state mismatch' };
    }

    try {
      const res = await api.loginWithLine({
        code,
        redirectUri: savedRedirect,
        channelId: savedChannel,
        codeVerifier: savedVerifier,
        lang: getLang(),
      });
      if (res?.token) {
        api.setToken(res.token);
        return { status: 'success', postLoginPath };
      }
      return { status: 'error', message: 'LINE login did not return a token' };
    } catch (err: any) {
      return { status: 'error', message: err?.message || 'LINE login failed' };
    }
  }

  // LIFF が設定されている場合のみ LIFF 自動セッション連携を実行
  if (!api.getToken()) {
    const liffReady = await initLiffIfConfigured(false);
    if (liffReady && typeof liff !== 'undefined' && liff.isLoggedIn()) {
      const idToken = liff.getIDToken();
      if (idToken) {
        try {
          const postLoginPath = sessionStorage.getItem(STORAGE_POST_PATH) || '/map';
          clearOAuthSession();
          const res = await api.loginWithLine({
            idToken,
            channelId: getActiveLineChannelId(),
            lang: getLang(),
          });
          if (res?.token) {
            api.setToken(res.token);
            return { status: 'success', postLoginPath };
          }
        } catch (err: any) {
          return { status: 'error', message: err?.message || 'LIFF login failed' };
        }
      }
    }
  }

  return { status: 'none' };
}

export function logoutLine(): void {
  clearOAuthSession();
  if (liffInitialized && typeof liff !== 'undefined' && liff.isLoggedIn()) {
    try {
      liff.logout();
    } catch {
      // ignore
    }
  }
}

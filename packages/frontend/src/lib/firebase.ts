import { initializeApp, getApps, getApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  OAuthProvider,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signOut,
  type Auth,
} from 'firebase/auth';

const env = (import.meta as any).env || {};

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'AIzaSyDIrd67AKAqL2_k_U5mDxsEYzd1qwkT7Oo',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'zevmap-web.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'zevmap-web',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'zevmap-web.firebasestorage.app',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '439439958888',
  appId: env.VITE_FIREBASE_APP_ID || '1:439439958888:web:38be015b30fd0b04006cdd',
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || 'G-W1WMF6N2QS',
};

const hasConfig = !!(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId
);

let app: FirebaseApp | null = null;
let auth: Auth | null = null;

if (hasConfig) {
  try {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
    auth = getAuth(app);
  } catch (err) {
    console.error('[Firebase] Initialization error:', err);
  }
}

export function isFirebaseConfigured(): boolean {
  return hasConfig && !!auth;
}

export async function loginWithGoogle(): Promise<string> {
  if (!auth) {
    throw new Error('Firebase Auth is not initialized.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user.getIdToken();
}

export async function loginWithApple(): Promise<string> {
  if (!auth) {
    throw new Error('Firebase Auth is not initialized.');
  }
  const provider = new OAuthProvider('apple.com');
  provider.addScope('email');
  provider.addScope('name');
  const result = await signInWithPopup(auth, provider);
  return result.user.getIdToken();
}

export async function loginWithFirebaseEmail(email: string, password: string): Promise<string> {
  if (!auth) {
    throw new Error('Firebase Auth is not initialized.');
  }
  const result = await signInWithEmailAndPassword(auth, email, password);
  return result.user.getIdToken();
}

export async function registerWithFirebaseEmail(
  email: string,
  password: string,
  displayName?: string,
): Promise<string> {
  if (!auth) {
    throw new Error('Firebase Auth is not initialized.');
  }
  const result = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName) {
    await updateProfile(result.user, { displayName });
  }
  return result.user.getIdToken(true);
}

export async function logoutFirebase(): Promise<void> {
  if (!auth) return;
  try {
    await signOut(auth);
  } catch {
    // ignore signOut errors when not signed in via Firebase
  }
}

export function formatFirebaseAuthError(err: any): string {
  const code = err?.code || '';
  if (code === 'auth/popup-closed-by-user') return 'ログインポップアップが閉じられました。';
  if (code === 'auth/popup-blocked') return 'ブラウザでポップアップがブロックされました。許可してから再度お試しください。';
  if (code === 'auth/cancelled-popup-request') return 'ログイン処理がキャンセルされました。';
  if (code === 'auth/unauthorized-domain') return 'このドメインは Firebase Authentication の承認済みドメインに登録されていません。';
  if (code === 'auth/operation-not-allowed') return 'Firebase コンソールでこのログインプロバイダが有効化されていません。';
  return err?.message || 'Firebase authentication error';
}

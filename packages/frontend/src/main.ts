import { compomint, tmpl } from 'compomint';
import { t, getLang, setLang, pickText } from './lib/i18n.ts';
import * as api from './lib/api.ts';
import * as ui from './lib/ui-util.ts';
import { createZevLeafletMap } from './lib/leaflet-map.ts';
import { createMapPageController } from './lib/map-controller.ts';
import { startLineLogin, handleLineCallback, logoutLine } from './lib/line-auth.ts';

import commonTmpl from './templates/common.cmint?raw';
import landingTmpl from './templates/landing.cmint?raw';
import mapTmpl from './templates/map_page.cmint?raw';
import specsTmpl from './templates/specs_page.cmint?raw';
import energyTmpl from './templates/energy_page.cmint?raw';
import communityTmpl from './templates/community_page.cmint?raw';
import garageTmpl from './templates/garage_page.cmint?raw';
import adminTmpl from './templates/admin_page.cmint?raw';

const w = window as any;
w.t = t;
w.pickText = pickText;
w.getLang = getLang;
w.setLang = setLang;
w.api = api;
w.ui = ui;
w.tmpl = tmpl;
w.createZevLeafletMap = createZevLeafletMap;
w.createMapPageController = createMapPageController;

compomint.addTmpls(commonTmpl);
compomint.addTmpls(landingTmpl);
compomint.addTmpls(mapTmpl);
compomint.addTmpls(specsTmpl);
compomint.addTmpls(energyTmpl);
compomint.addTmpls(communityTmpl);
compomint.addTmpls(garageTmpl);
compomint.addTmpls(adminTmpl);

const state: { user: any | null } = { user: null };

async function refreshSession(): Promise<void> {
  if (!api.getToken()) {
    state.user = null;
    return;
  }
  try {
    state.user = await api.getMe();
    const primary = state.user?.vehicles?.find((v: any) => v.isPrimary);
    if (primary && !api.getSelectedVehicleCode()) {
      api.setSelectedVehicleCode(primary.vehicleCode);
    }
  } catch {
    api.clearToken();
    state.user = null;
  }
}

function logout(): void {
  logoutLine();
  import('./lib/firebase.ts')
    .then((m) => m.logoutFirebase())
    .catch(() => {});
  api.clearToken();
  state.user = null;
  navigate('/');
}

function navigate(path: string, replace = false): void {
  if (replace) {
    window.history.replaceState({}, '', path);
  } else if (window.location.pathname !== path) {
    window.history.pushState({}, '', path);
  }
  renderRoute();
}

async function loginWithFirebaseProvider(provider: 'google' | 'apple', postLoginPath = '/map'): Promise<void> {
  const fb = await import('./lib/firebase.ts');
  try {
    const idToken = provider === 'apple' ? await fb.loginWithApple() : await fb.loginWithGoogle();
    const res = await api.loginWithFirebase(idToken, getLang());
    api.setToken(res.token);
    await refreshSession();
    ui.showToast(t('auth_firebase_success'), 'success');
    navigate(postLoginPath);
  } catch (err: any) {
    ui.showToast(`${t('auth_firebase_failed')}: ${fb.formatFirebaseAuthError(err)}`, 'error');
  }
}

w.zevNavigate = navigate;
w.zevLogout = logout;
w.zevRefreshSession = refreshSession;
w.zevLoginWithLine = (postLoginPath = '/map') => startLineLogin(postLoginPath);
w.zevLoginWithGoogle = (postLoginPath = '/map') => loginWithFirebaseProvider('google', postLoginPath);
w.zevLoginWithApple = (postLoginPath = '/map') => loginWithFirebaseProvider('apple', postLoginPath);

function renderRoute(): void {
  const root = document.getElementById('app');
  if (!root) return;

  const pathname = window.location.pathname.replace(/\/+$/, '') || '/';
  let activePage = 'home';
  let pageComp: any = null;

  if (pathname === '/' || pathname === '') {
    activePage = 'home';
    pageComp = tmpl.zev.LandingPage({ user: state.user });
  } else if (pathname === '/map') {
    activePage = 'map';
    pageComp = tmpl.zev.MapPage({ user: state.user });
  } else if (pathname.startsWith('/specs')) {
    activePage = 'specs';
    const tab = pathname.includes('vehicles') ? 'vehicles' : pathname.includes('compat') ? 'compat' : 'chargers';
    pageComp = tmpl.zev.SpecsPage({ tab });
  } else if (pathname === '/energy') {
    activePage = 'energy';
    pageComp = tmpl.zev.EnergyPage({ tab: 'calc' });
  } else if (pathname === '/community') {
    activePage = 'community';
    pageComp = tmpl.zev.CommunityPage({ user: state.user });
  } else if (pathname === '/garage') {
    if (!state.user) {
      ui.showToast(t('login_required'), 'info');
      navigate('/login', true);
      return;
    }
    activePage = 'garage';
    pageComp = tmpl.zev.GaragePage({ user: state.user });
  } else if (pathname === '/admin') {
    if (!state.user || (state.user.role !== 'admin' && state.user.role !== 'trusted')) {
      ui.showToast('신뢰 유저(trusted) 또는 관리자 권한이 필요합니다.', 'error');
      navigate('/login', true);
      return;
    }
    activePage = 'admin';
    pageComp = tmpl.zev.AdminPage({ user: state.user, tab: 'reports' });
  } else if (pathname === '/login') {
    activePage = 'login';
    pageComp = tmpl.zev.AuthPage({ mode: 'login' });
  } else if (pathname === '/signup') {
    activePage = 'signup';
    pageComp = tmpl.zev.AuthPage({ mode: 'signup' });
  } else {
    activePage = 'home';
    pageComp = tmpl.zev.LandingPage({ user: state.user });
  }

  root.innerHTML = '';
  tmpl.zev.Header({ user: state.user, activePage }).appendTo(root);
  if (pageComp) pageComp.appendTo(root);
  tmpl.zev.Footer({}).appendTo(root);
}

window.addEventListener('popstate', () => renderRoute());

(async () => {
  const lineResult = await handleLineCallback();
  await refreshSession();
  if (lineResult.status === 'success') {
    ui.showToast(t('auth_line_success'), 'success');
    navigate(lineResult.postLoginPath || '/map', true);
    return;
  }
  if (lineResult.status === 'error') {
    ui.showToast(`${t('auth_line_failed')}: ${lineResult.message || ''}`.trim(), 'error');
  }
  renderRoute();
})();

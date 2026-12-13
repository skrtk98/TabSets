// 保存と復元の純粋な処理。ブラウザーの API には触らない（テストしやすいように）。

export const COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];
export const SCOPES = ['window', 'all'];

export function defaultState() {
  return { version: 4, sets: [] };
}

export function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const isInt = (v) => Number.isInteger(v);
const str = (v, fallback = '') => (typeof v === 'string' ? v : fallback);

/**
 * 開き直せない URL を除く。空・javascript: のほか、blob: と filesystem: はそれを作ったページを
 * 閉じると無効になる一時的な URL なので、保存しても開き直せない。
 */
export function isRestorableUrl(url) {
  if (typeof url !== 'string' || !url) return false;
  return !/^(javascript:|blob:|filesystem:|about:blank$)/i.test(url);
}

/** タブの URL（読み込み途中なら、これから開く URL）。 */
export function tabUrl(tab) {
  return tab.pendingUrl || tab.url || '';
}

/**
 * 1 つのウィンドウのタブとグループを写し取る。
 * tabs: chrome.tabs.Tab[]、groups: chrome.tabGroups.TabGroup[]、win: chrome.windows.Window
 */
export function captureWindow(win, tabs, groups) {
  const sorted = [...tabs].sort((a, b) => a.index - b.index);
  const byId = new Map(groups.map((g) => [g.id, g]));
  const keyOf = new Map();
  const outGroups = [];
  const outTabs = [];
  let active = 0;
  for (const t of sorted) {
    const url = tabUrl(t);
    if (!isRestorableUrl(url)) continue;
    let groupKey = null;
    const g = t.groupId >= 0 ? byId.get(t.groupId) : null;
    if (g) {
      if (!keyOf.has(g.id)) {
        keyOf.set(g.id, `g${outGroups.length}`);
        outGroups.push({ key: keyOf.get(g.id), title: g.title ?? '', color: g.color, collapsed: !!g.collapsed });
      }
      groupKey = keyOf.get(g.id);
    }
    if (t.active) active = outTabs.length;
    outTabs.push({ url, title: t.title ?? '', pinned: !!t.pinned, groupKey });
  }
  const out = { state: win?.state ?? 'normal', groups: outGroups, tabs: outTabs, active };
  if (out.state === 'normal' && win) {
    for (const k of ['left', 'top', 'width', 'height']) if (isInt(win[k])) out[k] = win[k];
  }
  return out;
}

/** 保存する名前の初期値（グループ名を並べる。なければ日時）。 */
export function defaultName(windows, now = new Date()) {
  const titles = windows.flatMap((w) => w.groups.map((g) => g.title).filter(Boolean));
  if (titles.length) {
    const head = titles.slice(0, 3).join('・');
    return titles.length > 3 ? `${head} ほか` : head;
  }
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}`;
}

export function makeSet({ name, scope, windows, now = Date.now(), id = newId() }) {
  name = String(name ?? '').trim();
  if (!name) throw new Error('名前を入力してください');
  if (!SCOPES.includes(scope)) throw new Error(`不明な保存範囲: ${scope}`);
  const usable = windows.filter((w) => w.tabs.length > 0);
  if (!usable.length) throw new Error('保存できるタブがありません');
  return { id, name, scope, createdAt: now, updatedAt: now, windows: usable };
}

/** 保存済みのセットの中身だけを置き換える（上書き保存）。 */
export function overwriteSet(set, windows, now = Date.now()) {
  const usable = windows.filter((w) => w.tabs.length > 0);
  if (!usable.length) throw new Error('保存できるタブがありません');
  return { ...set, windows: usable, updatedAt: now };
}

export function summarize(set) {
  return {
    windows: set.windows.length,
    groups: set.windows.reduce((n, w) => n + w.groups.length, 0),
    tabs: set.windows.reduce((n, w) => n + w.tabs.length, 0),
  };
}

/**
 * 1 つのウィンドウを開き直す手順を組み立てる。
 * 戻り値: { urls, pinned: [i...], groups: [{ title, color, collapsed, indexes: [i...] }], active }
 * （i は urls の添字。開いたタブの順番と一致する）
 */
export function planRestore(win) {
  // 固定タブは先頭にしか置けないので、先に並べる
  const order = [...win.tabs.map((t, i) => ({ t, i }))].sort(
    (a, b) => (b.t.pinned ? 1 : 0) - (a.t.pinned ? 1 : 0) || a.i - b.i,
  );
  const pos = new Map(order.map(({ i }, n) => [i, n]));
  const urls = order.map(({ t }) => t.url);
  const pinned = order.flatMap(({ t }, n) => (t.pinned ? [n] : []));
  const active = pos.get(win.active) ?? 0;
  const groups = win.groups
    .map((g) => {
      const indexes = order.flatMap(({ t }, n) => (t.groupKey === g.key && !t.pinned ? [n] : []));
      // アクティブなタブを含むグループを閉じると、そのタブが隠れてしまう
      const collapsed = g.collapsed && !indexes.includes(active);
      return { title: g.title, color: g.color, collapsed, indexes };
    })
    .filter((g) => g.indexes.length > 0);
  return { urls, pinned, groups, active };
}

// ---- 保存データの読み込み（壊れていても落ちないように） ----

function normalizeWindow(w) {
  if (!w || typeof w !== 'object') return null;
  const groups = (Array.isArray(w.groups) ? w.groups : [])
    .filter((g) => g && typeof g.key === 'string')
    .map((g) => ({
      key: g.key,
      title: str(g.title),
      color: COLORS.includes(g.color) ? g.color : 'grey',
      collapsed: !!g.collapsed,
    }));
  const keys = new Set(groups.map((g) => g.key));
  const raw = Array.isArray(w.tabs) ? w.tabs : [];
  const ok = (t) => t && isRestorableUrl(t.url);
  // 使えないタブを除いても、アクティブなタブが同じタブを指すようにする
  const activeTab = isInt(w.active) ? raw[w.active] : undefined;
  const kept = raw.filter(ok);
  const activeAt = ok(activeTab) ? kept.indexOf(activeTab) : 0;
  const tabs = kept
    .map((t) => ({
      url: t.url,
      title: str(t.title),
      pinned: !!t.pinned,
      groupKey: keys.has(t.groupKey) ? t.groupKey : null,
    }));
  if (!tabs.length) return null;
  const out = {
    state: ['normal', 'maximized', 'fullscreen', 'minimized'].includes(w.state) ? w.state : 'normal',
    groups,
    tabs,
    active: activeAt >= 0 ? activeAt : 0,
  };
  for (const k of ['left', 'top', 'width', 'height']) if (isInt(w[k])) out[k] = w[k];
  return out;
}

export function normalizeState(raw) {
  const state = defaultState();
  if (!raw || typeof raw !== 'object' || raw.version !== 4 || !Array.isArray(raw.sets)) return state;
  for (const s of raw.sets) {
    if (!s || typeof s.id !== 'string') continue;
    const windows = (Array.isArray(s.windows) ? s.windows : []).map(normalizeWindow).filter(Boolean);
    if (!windows.length) continue;
    state.sets.push({
      id: s.id,
      name: str(s.name).trim() || '（名前なし）',
      scope: SCOPES.includes(s.scope) ? s.scope : 'window',
      createdAt: isInt(s.createdAt) ? s.createdAt : 0,
      updatedAt: isInt(s.updatedAt) ? s.updatedAt : 0,
      windows,
    });
  }
  return state;
}

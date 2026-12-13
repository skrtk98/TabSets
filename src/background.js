import * as core from './core.js';

// v3（親グループ版）のデータとは別のキーに置く（上書きして消さないように）
const STORAGE_KEY = 'tabSets';
const warn = (...a) => console.warn('[TabSets]', ...a);

let state = null;
/** どのセットがどのウィンドウで開いているか（setId → windowId[]）。ブラウザーを閉じるまで覚える。 */
let openSets = {};

// すべての処理を 1 本の列に並べ、同時に state を書き換えないようにする
let queue = Promise.resolve();
function enqueue(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => {});
  return run;
}

async function ensureReady() {
  if (state) return;
  const got = await chrome.storage.local.get(STORAGE_KEY);
  state = core.normalizeState(got[STORAGE_KEY]);
  openSets = (await chrome.storage.session.get('openSets')).openSets ?? {};
}

async function save() {
  await chrome.storage.local.set({ [STORAGE_KEY]: state });
  await chrome.storage.session.set({ openSets });
}

const findSet = (id) => {
  const s = state.sets.find((x) => x.id === id);
  if (!s) throw new Error('保存したセットが見つかりません');
  return s;
};

// ---- 写し取り ----

async function normalWindows() {
  return (await chrome.windows.getAll({ windowTypes: ['normal'] })).filter((w) => !w.incognito);
}

/** ウィンドウを写し取る。tabIds は保存したタブ（「保存して閉じる」で閉じてよいタブ）。開き直せないタブは含めない。 */
async function captureWindowWithIds(windowId) {
  const win = await chrome.windows.get(windowId);
  if (win.incognito) throw new Error('シークレットウィンドウは保存できません');
  const tabs = await chrome.tabs.query({ windowId });
  const groups = await chrome.tabGroups.query({ windowId });
  const saved = tabs.filter((t) => core.isRestorableUrl(core.tabUrl(t)));
  return { snapshot: core.captureWindow(win, tabs, groups), tabIds: saved.map((t) => t.id) };
}

const captureWindowById = async (windowId) => (await captureWindowWithIds(windowId)).snapshot;

/** 保存範囲に入るウィンドウの ID。 */
async function windowsInScope(scope, windowId) {
  if (scope === 'all') return (await normalWindows()).map((w) => w.id);
  return [windowId];
}

/** セットが今開いているウィンドウ（閉じられたものは除く）。 */
async function liveWindowsOf(setId) {
  const alive = new Set((await normalWindows()).map((w) => w.id));
  return (openSets[setId] ?? []).filter((id) => alive.has(id));
}

function linkWindows(setId, windowIds) {
  // 1 つのウィンドウは 1 つのセットにだけ結び付ける
  for (const [id, wins] of Object.entries(openSets)) {
    openSets[id] = wins.filter((w) => !windowIds.includes(w));
    if (!openSets[id].length) delete openSets[id];
  }
  if (windowIds.length) openSets[setId] = [...windowIds];
}

/**
 * 保存したタブを閉じる。保存しなかったタブ（開き直せない URL や、保存のあいだに増えたタブ）があるウィンドウは、
 * そのタブを残すためにウィンドウごとは閉じない。
 * ほかにウィンドウが残らないなら、先に新しいウィンドウを開く（ブラウザーが終了しないように）。
 */
async function closeSaved(captured) {
  const plans = [];
  for (const { windowId, tabIds } of captured) {
    const now = await chrome.tabs.query({ windowId }).catch(() => []);
    const saved = new Set(tabIds);
    plans.push({ windowId, tabIds, whole: now.every((t) => saved.has(t.id)) });
  }
  const closing = new Set(plans.filter((p) => p.whole).map((p) => p.windowId));
  const others = (await normalWindows()).filter((w) => !closing.has(w.id));
  if (!others.length) await chrome.windows.create({ focused: true });
  for (const p of plans) {
    if (p.whole) await chrome.windows.remove(p.windowId).catch((e) => warn('close', p.windowId, e));
    else await chrome.tabs.remove(p.tabIds).catch((e) => warn('close tabs', p.windowId, e));
  }
}

/** ポップアップが閉じたあとでも伝えられるように、知らせを残す（次にポップアップを開いたときに出す）。 */
async function notify(text) {
  await chrome.storage.session.set({ notice: text });
}

// ---- 開き直し ----

async function createTab(props) {
  try {
    return await chrome.tabs.create(props);
  } catch (e) {
    warn('tab', props.url, e);
    return null;
  }
}

/** 保存した 1 つのウィンドウを新しいウィンドウとして開く。開けなかったタブの数を返す。 */
async function restoreWindow(w, focused) {
  const plan = core.planRestore(w);
  const create = { focused };
  if (w.state === 'maximized' || w.state === 'fullscreen') create.state = 'maximized';
  else for (const k of ['left', 'top', 'width', 'height']) if (Number.isInteger(w[k])) create[k] = w[k];
  const win = await chrome.windows.create(create);
  const blank = win.tabs?.[0]?.id;

  const ids = [];
  for (let i = 0; i < plan.urls.length; i++) {
    const tab = await createTab({
      windowId: win.id,
      url: plan.urls[i],
      pinned: plan.pinned.includes(i),
      active: i === plan.active,
    });
    ids.push(tab?.id ?? null);
  }
  const failed = ids.filter((id) => id === null).length;
  if (failed === ids.length) {
    // 1 つも開けなければ、空のウィンドウを残さない
    await chrome.windows.remove(win.id).catch(() => {});
    return { windowId: null, failed };
  }
  if (blank !== undefined) await chrome.tabs.remove(blank).catch(() => {});

  for (const g of plan.groups) {
    const tabIds = g.indexes.map((i) => ids[i]).filter((id) => id !== null);
    if (!tabIds.length) continue;
    try {
      const gid = await chrome.tabs.group({ tabIds, createProperties: { windowId: win.id } });
      await chrome.tabGroups.update(gid, { title: g.title, color: g.color, collapsed: g.collapsed });
    } catch (e) {
      warn('group', g.title, e);
    }
  }
  return { windowId: win.id, failed };
}

// ---- 操作 ----

const handlers = {
  async getView({ windowId }) {
    const alive = new Set((await normalWindows()).map((w) => w.id));
    const sets = state.sets.map((s) => {
      const open = (openSets[s.id] ?? []).filter((id) => alive.has(id));
      return { ...s, summary: core.summarize(s), openWindows: open, openHere: open.includes(windowId) };
    });
    const current = windowId !== undefined ? await captureWindowById(windowId).catch(() => null) : null;
    const all = await Promise.all([...alive].map((id) => captureWindowById(id).catch(() => null)));
    return {
      sets,
      defaults: {
        window: current ? core.defaultName([current]) : '',
        all: core.defaultName(all.filter(Boolean)),
      },
      counts: {
        window: current ? core.summarize({ windows: [current] }) : null,
        all: core.summarize({ windows: all.filter(Boolean) }),
      },
    };
  },

  async save({ name, scope, windowId, close }) {
    const wins = await windowsInScope(scope, windowId);
    const captured = await Promise.all(wins.map(async (id) => ({ windowId: id, ...(await captureWindowWithIds(id)) })));
    const set = core.makeSet({ name, scope, windows: captured.map((c) => c.snapshot) });
    state.sets.unshift(set);
    if (close) {
      linkWindows(set.id, []);
      await save(); // 保存できてから閉じる
      await closeSaved(captured);
    } else {
      linkWindows(set.id, wins);
    }
    return { id: set.id };
  },

  async overwrite({ setId, windowId }) {
    const set = findSet(setId);
    // 開いているセットはそのウィンドウを、そうでなければ保存範囲どおりに写し取る
    let wins = await liveWindowsOf(setId);
    if (!wins.length) wins = await windowsInScope(set.scope, windowId);
    const next = core.overwriteSet(set, await Promise.all(wins.map(captureWindowById)));
    state.sets[state.sets.indexOf(set)] = next;
    linkWindows(setId, wins);
  },

  async open({ setId }) {
    const set = findSet(setId);
    const live = await liveWindowsOf(setId);
    if (live.length) {
      // すでに開いていれば、そのウィンドウを前に出す
      for (const id of live) await chrome.windows.update(id, { focused: true });
      return { focused: true, failed: 0 };
    }
    const opened = [];
    let failed = 0;
    try {
      for (let i = 0; i < set.windows.length; i++) {
        const r = await restoreWindow(set.windows[i], i === set.windows.length - 1);
        if (r.windowId !== null) opened.push(r.windowId);
        failed += r.failed;
      }
    } finally {
      // 途中で失敗しても、開いたウィンドウは覚えておく（もう一度押して二重に開かないように）
      linkWindows(setId, opened);
    }
    if (!opened.length) throw new Error(`「${set.name}」のタブを開けませんでした`);
    if (failed) await notify(`「${set.name}」のうち ${failed} 個のタブは開けませんでした`);
    return { focused: false, failed };
  },

  async rename({ setId, name }) {
    name = String(name ?? '').trim();
    if (!name) throw new Error('名前を入力してください');
    findSet(setId).name = name;
  },

  async remove({ setId }) {
    findSet(setId);
    state.sets = state.sets.filter((s) => s.id !== setId);
    delete openSets[setId];
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const fn = handlers[msg?.type];
  if (!fn) return false;
  enqueue(async () => {
    await ensureReady();
    const result = await fn(msg);
    if (msg.type !== 'getView') await save();
    return result;
  }).then(
    (result) => reply({ ok: true, result }),
    (e) => {
      warn(msg.type, e);
      // 途中まで書き換えたメモリー上の状態を捨て、次は保存済みのデータから読み直す
      if (msg.type !== 'getView') state = null;
      if (msg.type === 'open') notify(String(e?.message ?? e)).catch(() => {});
      reply({ ok: false, error: String(e?.message ?? e) });
    },
  );
  return true;
});

chrome.windows.onRemoved.addListener((windowId) =>
  enqueue(async () => {
    await ensureReady();
    let changed = false;
    for (const [id, wins] of Object.entries(openSets)) {
      if (!wins.includes(windowId)) continue;
      openSets[id] = wins.filter((w) => w !== windowId);
      if (!openSets[id].length) delete openSets[id];
      changed = true;
    }
    if (changed) await chrome.storage.session.set({ openSets });
  }),
);

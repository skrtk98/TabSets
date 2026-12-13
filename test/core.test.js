import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../src/core.js';

const tab = (index, url, extra = {}) => ({ id: 100 + index, index, url, title: `T${index}`, groupId: -1, pinned: false, active: false, ...extra });

test('captureWindow: 並び順・グループ・固定・アクティブを写し取り、開けない URL は除く', () => {
  const win = { id: 1, state: 'normal', left: 10, top: 20, width: 800, height: 600 };
  const tabs = [
    tab(3, 'https://c', { groupId: 7, active: true }),
    tab(0, 'https://pin', { pinned: true }),
    tab(1, 'javascript:void(0)'),
    tab(2, 'https://b', { groupId: 7 }),
    tab(4, 'https://d', { groupId: 9 }),
    tab(5, 'https://e'),
  ];
  const groups = [
    { id: 7, title: '調査', color: 'blue', collapsed: false },
    { id: 9, title: '', color: 'red', collapsed: true },
  ];
  const w = core.captureWindow(win, tabs, groups);
  assert.deepEqual(w.tabs.map((t) => t.url), ['https://pin', 'https://b', 'https://c', 'https://d', 'https://e']);
  assert.deepEqual(w.tabs.map((t) => t.groupKey), [null, 'g0', 'g0', 'g1', null]);
  assert.deepEqual(w.groups, [
    { key: 'g0', title: '調査', color: 'blue', collapsed: false },
    { key: 'g1', title: '', color: 'red', collapsed: true },
  ]);
  assert.equal(w.tabs[0].pinned, true);
  assert.equal(w.active, 2);
  assert.deepEqual([w.left, w.top, w.width, w.height], [10, 20, 800, 600]);

  // 最大化したウィンドウは位置と大きさを持たない
  const max = core.captureWindow({ state: 'maximized', width: 1 }, tabs, groups);
  assert.equal(max.width, undefined);
});

test('defaultName: グループ名を並べ、なければ日時', () => {
  const w = (titles) => ({ groups: titles.map((title, i) => ({ key: `g${i}`, title })), tabs: [] });
  assert.equal(core.defaultName([w(['調査', '実装'])]), '調査・実装');
  assert.equal(core.defaultName([w(['a', 'b']), w(['c', 'd'])]), 'a・b・c ほか');
  assert.equal(core.defaultName([w([''])], new Date(2026, 11, 3, 9, 5)), '2026-12-03 09:05');
});

test('makeSet / overwriteSet: 名前と中身を確かめる', () => {
  const win = { groups: [], tabs: [{ url: 'https://a', title: 'A', pinned: false, groupKey: null }], active: 0 };
  assert.throws(() => core.makeSet({ name: ' ', scope: 'window', windows: [win] }), /名前/);
  assert.throws(() => core.makeSet({ name: 'x', scope: 'window', windows: [{ ...win, tabs: [] }] }), /タブがありません/);
  const s = core.makeSet({ name: ' 仕事 ', scope: 'all', windows: [win, { ...win, tabs: [] }], now: 5, id: 's1' });
  assert.equal(s.name, '仕事');
  assert.equal(s.windows.length, 1); // 空のウィンドウは保存しない
  assert.deepEqual(core.summarize(s), { windows: 1, groups: 0, tabs: 1 });
  const o = core.overwriteSet(s, [win, win], 9);
  assert.equal(o.id, 's1');
  assert.equal(o.createdAt, 5);
  assert.equal(o.updatedAt, 9);
  assert.equal(o.windows.length, 2);
});

test('planRestore: 固定タブを先頭に、グループごとの添字を作る', () => {
  const w = {
    groups: [
      { key: 'g0', title: '調査', color: 'blue', collapsed: true },
      { key: 'g1', title: '実装', color: 'red', collapsed: true },
      { key: 'g2', title: '空', color: 'grey', collapsed: false },
    ],
    tabs: [
      { url: 'https://a', groupKey: 'g0', pinned: false },
      { url: 'https://p', groupKey: null, pinned: true },
      { url: 'https://b', groupKey: 'g0', pinned: false },
      { url: 'https://c', groupKey: 'g1', pinned: false },
    ],
    active: 3,
  };
  const plan = core.planRestore(w);
  assert.deepEqual(plan.urls, ['https://p', 'https://a', 'https://b', 'https://c']);
  assert.deepEqual(plan.pinned, [0]);
  assert.equal(plan.active, 3);
  assert.deepEqual(plan.groups, [
    { title: '調査', color: 'blue', collapsed: true, indexes: [1, 2] },
    // アクティブなタブを含むグループは開いた状態で戻す
    { title: '実装', color: 'red', collapsed: false, indexes: [3] },
  ]);
});

test('normalizeState: 壊れたデータや古い版は捨て、使える部分だけ残す', () => {
  assert.deepEqual(core.normalizeState(null), core.defaultState());
  assert.deepEqual(core.normalizeState({ version: 3, parents: {} }), core.defaultState());
  const st = core.normalizeState({
    version: 4,
    sets: [
      { id: 'a', name: '', scope: 'weird', windows: [{ groups: [{ key: 'g0', color: 'nope' }], tabs: [{ url: 'https://x', groupKey: 'g0' }, { url: '' }, { url: 'https://y', groupKey: 'zz' }], active: 9 }] },
      { id: 'b', name: 'empty', windows: [{ tabs: [] }] },
      { name: 'no id', windows: [] },
    ],
  });
  assert.equal(st.sets.length, 1);
  const s = st.sets[0];
  assert.equal(s.name, '（名前なし）');
  assert.equal(s.scope, 'window');
  assert.equal(s.windows[0].groups[0].color, 'grey');
  assert.deepEqual(s.windows[0].tabs.map((t) => t.groupKey), ['g0', null]);
  assert.equal(s.windows[0].active, 0);
});

test('captureWindow: 読み込み途中のタブは、これから開く URL を保存する', () => {
  const w = core.captureWindow({ state: 'normal' }, [
    tab(0, 'about:blank', { pendingUrl: 'https://pending.example/' }),
    tab(1, 'https://a/', { pendingUrl: 'https://b/' }),
  ], []);
  assert.deepEqual(w.tabs.map((t) => t.url), ['https://pending.example/', 'https://b/']);
});

test('normalizeState: 使えないタブを除いても、アクティブなタブは同じタブを指す', () => {
  const st = core.normalizeState({
    version: 4,
    sets: [{ id: 'a', name: 'x', windows: [{ groups: [], tabs: [{ url: '' }, { url: 'https://a/' }, { url: 'https://b/' }], active: 1 }] }],
  });
  const w = st.sets[0].windows[0];
  assert.equal(w.tabs[w.active].url, 'https://a/');
});

test('isRestorableUrl: 作ったページを閉じると無効になる一時的な URL は保存しない', () => {
  for (const u of ['blob:https://a.example/123', 'filesystem:https://a.example/x', 'javascript:void(0)', 'about:blank', '']) {
    assert.equal(core.isRestorableUrl(u), false, u);
  }
  for (const u of ['https://a.example/', 'chrome://settings/', 'file:///tmp/a.pdf', 'about:newtab']) {
    assert.equal(core.isRestorableUrl(u), true, u);
  }
});

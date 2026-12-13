const $ = (id) => document.getElementById(id);

let view = null;
let windowId;
let busy = false;
const expanded = new Set();

function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) e.append(c);
  return e;
}

async function call(type, data = {}) {
  const res = await chrome.runtime.sendMessage({ type, ...data });
  if (!res?.ok) throw new Error(res?.error ?? '応答がありません');
  return res.result;
}

function showError(e) {
  const box = $('error');
  box.textContent = e ? String(e.message ?? e) : '';
  box.hidden = !e;
}

/** 操作中は二度押しを防ぎ、失敗したら知らせる。 */
async function act(fn) {
  if (busy) return;
  busy = true;
  document.body.classList.add('busy');
  try {
    showError(null);
    await fn();
  } catch (e) {
    showError(e);
  } finally {
    busy = false;
    document.body.classList.remove('busy');
    await refresh();
  }
}

const fmtCount = (c) =>
  c ? [c.windows > 1 ? `${c.windows} ウィンドウ` : '', c.groups ? `${c.groups} グループ` : '', `${c.tabs} タブ`].filter(Boolean).join('・') : '';

/** 保存日時を短く表す（今日なら時刻、今年なら月日、それより前なら年月日）。 */
function fmtDate(ms) {
  const d = new Date(ms);
  const now = new Date();
  const p = (n) => String(n).padStart(2, '0');
  if (d.toDateString() === now.toDateString()) return `${p(d.getHours())}:${p(d.getMinutes())}`;
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1}/${d.getDate()}`;
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}

const chip = (g) => el('span', { class: `chip${g.title ? '' : ' untitled'}`, style: `--c: var(--c-${g.color})` }, g.title);

function details(set) {
  return el(
    'div',
    { class: 'details' },
    set.windows.map((w, wi) => {
      const rows = [];
      const seen = new Set();
      for (const t of w.tabs) {
        if (t.groupKey && !seen.has(t.groupKey)) {
          seen.add(t.groupKey);
          const g = w.groups.find((x) => x.key === t.groupKey);
          const members = w.tabs.filter((x) => x.groupKey === t.groupKey);
          rows.push(
            el(
              'li',
              { class: 'group', style: `--c: var(--c-${g.color})` },
              el('div', { class: 'group-head' }, chip(g), el('span', { class: 'count' }, `${members.length} タブ`)),
              el('ul', {}, members.map((m) => el('li', { class: 'tab', title: m.url }, m.title || m.url))),
            ),
          );
        } else if (!t.groupKey) {
          rows.push(el('li', { class: 'tab', title: t.url }, t.pinned ? '📌 ' : '', t.title || t.url));
        }
      }
      return el(
        'div',
        { class: 'win' },
        set.windows.length > 1 ? el('div', { class: 'win-head' }, `ウィンドウ ${wi + 1}`) : null,
        el('ul', { class: 'tree' }, rows),
      );
    }),
  );
}

function renameInput(set, nameEl) {
  const input = el('input', { class: 'rename', value: set.name, 'aria-label': '新しい名前' });
  let done = false;
  const finish = (ok) => {
    if (done) return;
    done = true;
    if (ok && input.value.trim() && input.value.trim() !== set.name) act(() => call('rename', { setId: set.id, name: input.value }));
    else refresh();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') finish(true);
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  nameEl.replaceWith(input);
  input.select();
}

function setCard(set) {
  const isOpen = set.openWindows.length > 0;
  const open = expanded.has(set.id);
  const name = el('span', { class: 'set-name', title: 'ダブルクリックで名前を変える' }, set.name);
  name.addEventListener('dblclick', () => renameInput(set, name));
  return el(
    'li',
    { class: `set${isOpen ? ' is-open' : ''}` },
    el(
      'div',
      { class: 'set-row' },
      el(
        'button',
        {
          class: 'mini',
          'aria-expanded': String(open),
          'aria-label': open ? '中身を隠す' : '中身を見る',
          onclick: () => {
            open ? expanded.delete(set.id) : expanded.add(set.id);
            render();
          },
        },
        open ? '▼' : '▶',
      ),
      el(
        'div',
        { class: 'grow' },
        el('div', { class: 'title-line' }, name, isOpen ? el('span', { class: 'badge' }, set.openHere ? 'このウィンドウ' : '開いています') : null),
        el('div', { class: 'count', title: `更新: ${new Date(set.updatedAt).toLocaleString()}` }, `${fmtCount(set.summary)} · ${fmtDate(set.updatedAt)}`),
      ),
      el(
        'button',
        {
          class: 'btn primary',
          title: isOpen ? '開いているウィンドウを前に出します' : '新しいウィンドウで開きます',
          onclick: () =>
            act(async () => {
              await call('open', { setId: set.id });
              await showNotice();
            }),
        },
        isOpen ? '表示' : '開く',
      ),
      el(
        'button',
        {
          class: 'btn',
          title: isOpen ? 'このセットを開いているウィンドウの今の状態で上書きします' : '今の状態で上書きします',
          onclick: () => {
            const where = isOpen ? '開いているウィンドウ' : set.scope === 'all' ? 'すべてのウィンドウ' : 'このウィンドウ';
            if (confirm(`「${set.name}」を、${where}の今の状態で上書きしますか？`)) act(() => call('overwrite', { setId: set.id, windowId }));
          },
        },
        '上書き',
      ),
      el(
        'button',
        {
          class: 'mini',
          title: '削除',
          'aria-label': `「${set.name}」を削除`,
          onclick: () => {
            if (confirm(`「${set.name}」を削除しますか？（開いているタブは閉じません）`)) act(() => call('remove', { setId: set.id }));
          },
        },
        '✕',
      ),
    ),
    open ? details(set) : null,
  );
}

function scope() {
  return document.querySelector('input[name=scope]:checked').value;
}

function render() {
  if (!view) return;
  $('count-window').textContent = view.counts.window ? `（${fmtCount(view.counts.window)}）` : '';
  $('count-all').textContent = `（${fmtCount(view.counts.all)}）`;
  $('name').placeholder = view.defaults[scope()] || '名前';
  const list = $('sets');
  list.replaceChildren(
    ...(view.sets.length ? view.sets.map(setCard) : [el('li', { class: 'empty' }, 'まだ保存したセットはありません。')]),
  );
}

/** 前の操作の知らせ（ポップアップが閉じたあとに起きた失敗など）を出して消す。 */
async function showNotice() {
  const { notice } = await chrome.storage.session.get('notice');
  if (!notice) return;
  await chrome.storage.session.remove('notice');
  showError(new Error(notice));
}

async function refresh() {
  try {
    view = await call('getView', { windowId });
    render();
  } catch (e) {
    showError(e);
  }
}

$('save').addEventListener('submit', (e) => {
  e.preventDefault();
  const close = e.submitter?.value === 'close';
  const name = $('name').value.trim() || $('name').placeholder;
  act(async () => {
    await call('save', { name, scope: scope(), windowId, close });
    $('name').value = '';
  });
});
for (const r of document.querySelectorAll('input[name=scope]')) r.addEventListener('change', render);

chrome.storage.onChanged.addListener(() => {
  if (!busy) refresh();
});

(async () => {
  windowId = (await chrome.windows.getCurrent()).id;
  await refresh();
  await showNotice();
})();

/* Alfonso - content script */

const STORAGE_KEY = 'alfonso_annotations';

let active = false;
let annotations = {}; // { url: [ { selector, text, x, y, id } ] }
let badges = [];
let hovered = null;
let dialog = null;
let modeBar = null;

// ── helpers ────────────────────────────────────────────────────────────────

function getSelector(el) {
  if (el.id) return '#' + CSS.escape(el.id);
  const parts = [];
  let cur = el;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    let seg = cur.tagName.toLowerCase();
    if (cur.className && typeof cur.className === 'string') {
      const cls = [...cur.classList]
        .filter(c => !c.startsWith('alfonso-'))
        .slice(0, 2)
        .join('.');
      if (cls) seg += '.' + cls;
    }
    const siblings = cur.parentElement
      ? [...cur.parentElement.children].filter(c => c.tagName === cur.tagName)
      : [];
    if (siblings.length > 1) {
      seg += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
    }
    parts.unshift(seg);
    cur = cur.parentElement;
  }
  return parts.join(' > ');
}

function pageKey() {
  return location.origin + location.pathname;
}

function loadAnnotations(cb) {
  chrome.storage.local.get(STORAGE_KEY, data => {
    annotations = data[STORAGE_KEY] || {};
    cb();
  });
}

function saveAnnotations(cb) {
  chrome.storage.local.set({ [STORAGE_KEY]: annotations }, cb);
}

function currentAnnotations() {
  return annotations[pageKey()] || [];
}

function uniqueId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

// ── toast ──────────────────────────────────────────────────────────────────

function showToast(msg) {
  const t = document.createElement('div');
  t.className = 'alfonso-toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2100);
}

// ── mode bar ───────────────────────────────────────────────────────────────

function showModeBar() {
  modeBar = document.createElement('div');
  modeBar.className = 'alfonso-mode-bar';
  modeBar.textContent = 'Alfonso — režim anotací (klikněte na prvek, ESC pro ukončení)';
  document.body.appendChild(modeBar);
}

function hideModeBar() {
  if (modeBar) { modeBar.remove(); modeBar = null; }
}

// ── badges ─────────────────────────────────────────────────────────────────

function positionBadge(badge, ann) {
  // Try to find the annotated element and position badge near it
  try {
    const el = document.querySelector(ann.selector);
    if (el) {
      const rect = el.getBoundingClientRect();
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      badge.style.left = (rect.right + scrollX - 14) + 'px';
      badge.style.top  = (rect.top + scrollY - 14) + 'px';
      return;
    }
  } catch (_) {}
  // Fallback to saved coordinates
  badge.style.left = ann.x + 'px';
  badge.style.top  = ann.y + 'px';
}

function renderBadges() {
  badges.forEach(b => b.remove());
  badges = [];

  const list = currentAnnotations();
  list.forEach((ann, i) => {
    const b = document.createElement('div');
    b.className = 'alfonso-badge';
    b.textContent = i + 1;
    b.title = ann.text;
    document.body.appendChild(b);
    positionBadge(b, ann);
    b.addEventListener('click', e => {
      e.stopPropagation();
      openDialog(null, ann, i);
    });
    badges.push(b);
  });
}

// ── dialog ─────────────────────────────────────────────────────────────────

function closeDialog() {
  if (dialog) { dialog.remove(); dialog = null; }
}

/**
 * @param {MouseEvent|null} evt - click event (for new annotation)
 * @param {object|null}     ann - existing annotation (for edit)
 * @param {number|null}     idx - index in array (for edit/delete)
 */
function openDialog(evt, ann, idx) {
  closeDialog();

  const isNew = ann === null;
  const el    = isNew ? hovered : null;

  dialog = document.createElement('div');
  dialog.className = 'alfonso-dialog';

  // Position near click / badge
  let left, top;
  if (evt) {
    left = Math.min(evt.clientX + 12, window.innerWidth - 340);
    top  = Math.min(evt.clientY + 12, window.innerHeight - 260);
  } else {
    const badge = badges[idx];
    if (badge) {
      const br = badge.getBoundingClientRect();
      left = Math.min(br.right + 8, window.innerWidth - 340);
      top  = Math.min(br.top, window.innerHeight - 260);
    } else {
      left = window.innerWidth / 2 - 160;
      top  = window.innerHeight / 2 - 130;
    }
  }
  dialog.style.left = Math.max(8, left) + 'px';
  dialog.style.top  = Math.max(8, top)  + 'px';

  const selector = isNew ? getSelector(el) : ann.selector;

  dialog.innerHTML = `
    <div class="alfonso-dialog-header">
      <div>
        Alfonso
        <br><span>${isNew ? 'Nová anotace' : 'Upravit anotaci'}</span>
      </div>
      <button class="alfonso-dialog-close" title="Zavřít">×</button>
    </div>
    <div class="alfonso-dialog-body">
      <div class="alfonso-dialog-selector" title="${selector}">${selector}</div>
      <textarea placeholder="Co chcete na tomto místě upravit?" autofocus>${isNew ? '' : ann.text}</textarea>
      <div class="alfonso-dialog-actions">
        <button class="alfonso-btn alfonso-btn-primary">${isNew ? 'Uložit' : 'Aktualizovat'}</button>
        ${!isNew ? '<button class="alfonso-btn alfonso-btn-danger">Smazat</button>' : ''}
        <button class="alfonso-btn alfonso-btn-cancel">Zrušit</button>
      </div>
    </div>
  `;

  document.body.appendChild(dialog);
  const textarea = dialog.querySelector('textarea');
  textarea.focus();

  // Close button
  dialog.querySelector('.alfonso-dialog-close').addEventListener('click', closeDialog);

  // Cancel button
  dialog.querySelector('.alfonso-btn-cancel').addEventListener('click', closeDialog);

  // Save / Update
  dialog.querySelector('.alfonso-btn-primary').addEventListener('click', () => {
    const text = textarea.value.trim();
    if (!text) { textarea.focus(); return; }

    const list = annotations[pageKey()] || [];
    if (isNew) {
      const scrollX = window.scrollX;
      const scrollY = window.scrollY;
      const rect = el.getBoundingClientRect();
      const entry = {
        id: uniqueId(),
        selector,
        text,
        x: rect.right + scrollX - 14,
        y: rect.top  + scrollY - 14,
      };
      list.push(entry);
      // Odeslat na MCP server (potichu selže pokud neběží)
      fetch('http://127.0.0.1:3333/annotation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          selector,
          text,
          url: location.href,
          pageTitle: document.title,
          outerHTML: el.outerHTML ? el.outerHTML.slice(0, 3000) : '',
        }),
      }).catch(() => {});
    } else {
      list[idx].text = text;
    }
    annotations[pageKey()] = list;
    saveAnnotations(() => {
      renderBadges();
      showToast(isNew ? '✓ Anotace odeslána Claudovi' : '✓ Anotace aktualizována');
    });
    closeDialog();
  });

  // Delete
  const delBtn = dialog.querySelector('.alfonso-btn-danger');
  if (delBtn) {
    delBtn.addEventListener('click', () => {
      const list = annotations[pageKey()] || [];
      list.splice(idx, 1);
      annotations[pageKey()] = list;
      saveAnnotations(() => {
        renderBadges();
        showToast('Anotace smazána');
      });
      closeDialog();
    });
  }

  // Enter to save
  textarea.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      dialog.querySelector('.alfonso-btn-primary').click();
    }
  });

  // Stop propagation so clicks inside dialog don't trigger element selection
  dialog.addEventListener('click', e => e.stopPropagation());
}

// ── event handlers ─────────────────────────────────────────────────────────

function onMouseOver(e) {
  if (!active) return;
  const el = e.target;
  if (el.closest('.alfonso-dialog') || el.classList.contains('alfonso-badge') || el.classList.contains('alfonso-mode-bar')) return;
  if (hovered && hovered !== el) hovered.classList.remove('alfonso-highlight');
  hovered = el;
  hovered.classList.add('alfonso-highlight');
}

function onMouseOut(e) {
  if (!active) return;
  const el = e.target;
  if (el.classList.contains('alfonso-highlight')) el.classList.remove('alfonso-highlight');
  if (hovered === el) hovered = null;
}

function onClick(e) {
  if (!active) return;
  const el = e.target;
  if (el.closest('.alfonso-dialog') || el.classList.contains('alfonso-badge') || el.classList.contains('alfonso-mode-bar')) return;
  e.preventDefault();
  e.stopPropagation();
  openDialog(e, null, null);
}

function onKeyDown(e) {
  if (e.key === 'Escape') {
    if (dialog) { closeDialog(); return; }
    if (active) deactivate();
  }
}

// ── activate / deactivate ──────────────────────────────────────────────────

function activate() {
  active = true;
  document.body.style.cursor = 'crosshair';
  showModeBar();
  loadAnnotations(renderBadges);
  document.addEventListener('mouseover', onMouseOver, true);
  document.addEventListener('mouseout',  onMouseOut,  true);
  document.addEventListener('click',     onClick,     true);
  document.addEventListener('keydown',   onKeyDown,   true);
}

function deactivate() {
  active = false;
  document.body.style.cursor = '';
  hideModeBar();
  closeDialog();
  if (hovered) { hovered.classList.remove('alfonso-highlight'); hovered = null; }
  document.removeEventListener('mouseover', onMouseOver, true);
  document.removeEventListener('mouseout',  onMouseOut,  true);
  document.removeEventListener('click',     onClick,     true);
  document.removeEventListener('keydown',   onKeyDown,   true);
}

function toggle() {
  if (active) deactivate(); else activate();
  return active;
}

// ── messages from popup ────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg.action === 'toggle') {
    const now = toggle();
    sendResponse({ active: now });
  }
  if (msg.action === 'getStatus') {
    sendResponse({ active, count: currentAnnotations().length });
  }
  if (msg.action === 'getAnnotations') {
    loadAnnotations(() => sendResponse({ list: currentAnnotations() }));
    return true; // async
  }
  if (msg.action === 'clearAll') {
    annotations[pageKey()] = [];
    saveAnnotations(() => {
      badges.forEach(b => b.remove());
      badges = [];
      sendResponse({ ok: true });
    });
    return true;
  }
  if (msg.action === 'exportCopy') {
    loadAnnotations(() => {
      const list = currentAnnotations();
      if (!list.length) { sendResponse({ ok: false }); return; }
      const lines = list.map((a, i) =>
        `[${i + 1}] ${a.selector}\n    → ${a.text}`
      ).join('\n\n');
      const out = `Alfonso – anotace pro ${location.href}\n\n${lines}`;
      navigator.clipboard.writeText(out).then(() => sendResponse({ ok: true }));
    });
    return true;
  }
  if (msg.action === 'exportClaude') {
    loadAnnotations(() => {
      const list = currentAnnotations();
      if (!list.length) { sendResponse({ ok: false }); return; }
      const url = location.href;
      const isLocal = url.includes('localhost') || url.includes('127.0.0.1') || url.startsWith('file://');
      const changes = list.map((a, i) =>
        `### Změna ${i + 1}\n- **CSS selektor:** \`${a.selector}\`\n- **Co upravit:** ${a.text}`
      ).join('\n\n');
      const out = [
        `Mám tyto požadavky na úpravy${isLocal ? ' lokálního projektu' : ''} ze stránky **${url}**:`,
        '',
        changes,
        '',
        isLocal
          ? 'Projekt mám otevřený ve VS Code. Najdi příslušné soubory (Twig šablony, CSS, JS) a proveď úpravy.'
          : 'Proveď prosím tyto úpravy.',
      ].join('\n');
      navigator.clipboard.writeText(out).then(() => sendResponse({ ok: true }));
    });
    return true;
  }
});

// Show badges on page load (without activating annotation mode)
loadAnnotations(renderBadges);

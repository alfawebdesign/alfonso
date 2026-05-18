/* Alfonso - popup script */

const MCP_URL = 'http://127.0.0.1:3333';

function sendMsg(action, payload, cb) {
  chrome.tabs.query({ active: true, currentWindow: true }, tabs => {
    const tab = tabs[0];
    if (!tab || !tab.url) return;

    // Content script nefunguje na chrome://, about:, data: stránkách
    const url = tab.url;
    if (url.startsWith('chrome://') || url.startsWith('chrome-extension://') ||
        url.startsWith('about:') || url.startsWith('data:')) {
      if (cb) cb(null);
      return;
    }

    chrome.tabs.sendMessage(tab.id, { action, ...payload }, res => {
      // Přečti lastError aby Chrome nevyhodil "Unchecked runtime.lastError"
      void chrome.runtime.lastError;
      if (cb) cb(res || null);
    });
  });
}

function renderList(list) {
  const container = document.getElementById('annotationsList');
  document.getElementById('statsCount').textContent = list.length;

  if (!list.length) {
    container.innerHTML = '<div class="empty-state">Žádné anotace</div>';
    return;
  }

  container.innerHTML = list.map((ann, i) => `
    <div class="ann-item">
      <div class="ann-num">${i + 1}</div>
      <div class="ann-content">
        <div class="ann-text">${escHtml(ann.text)}</div>
        <div class="ann-selector" title="${escHtml(ann.selector)}">${escHtml(ann.selector)}</div>
      </div>
    </div>
  `).join('');
}

function escHtml(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function setToggleState(active) {
  const btn  = document.getElementById('toggleBtn');
  const icon = document.getElementById('toggleIcon');
  const text = document.getElementById('toggleText');
  if (active) {
    btn.className    = 'toggle-btn on';
    icon.textContent = '⏹';
    text.textContent = 'Zastavit anotace';
  } else {
    btn.className    = 'toggle-btn off';
    icon.textContent = '';
    text.textContent = 'Spustit anotace';
  }
}

function checkServer() {
  const el = document.getElementById('serverStatus');
  fetch(`${MCP_URL}/status`, { signal: AbortSignal.timeout(1500) })
    .then(r => r.json())
    .then(data => {
      el.textContent = `⬤ Claude připojen`;
      el.className = 'server-status server-ok';
    })
    .catch(() => {
      el.textContent = '⬤ MCP server neběží';
      el.className = 'server-status server-error';
      document.getElementById('hintText').textContent =
        'Spusť server: cd server && npm start';
    });
}

function refreshAnnotations() {
  sendMsg('getAnnotations', {}, res => {
    if (res && res.list) renderList(res.list);
  });
}

document.addEventListener('DOMContentLoaded', () => {
  checkServer();

  sendMsg('getStatus', {}, res => {
    if (res) {
      setToggleState(res.active);
      document.getElementById('statsCount').textContent = res.count;
    }
    refreshAnnotations();
  });

  document.getElementById('toggleBtn').addEventListener('click', () => {
    sendMsg('toggle', {}, res => {
      if (res) setToggleState(res.active);
      refreshAnnotations();
    });
  });

  document.getElementById('clearBtn').addEventListener('click', () => {
    if (!confirm('Smazat všechny anotace na této stránce?')) return;
    sendMsg('clearAll', {}, () => renderList([]));
  });
});

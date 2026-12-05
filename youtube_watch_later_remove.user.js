// ==UserScript==
// @name         YouTube Watch Later – one-click remove
// @namespace    local.tobi.yt-wl-trash
// @version      1.0.1
// @description  Adds a trash button under the ⋮ menu of every video in the Watch Later playlist that does the same as "Remove from Watch later".
// @match        https://www.youtube.com/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
  'use strict';

  // Set to false to show the button on every playlist page (works on your own playlists too).
  const ONLY_WATCH_LATER = true;

  const BTN_CLASS = 'wl-trash-btn';
  const BUSY_CLASS = 'wl-trash-busy';
  // Text fallback if the menu item can't be identified by its icon/data (EN + DE).
  const REMOVE_TEXT = /remove from|entfernen/i;

  // ---------- styles ----------
  const style = document.createElement('style');
  style.textContent = `
    ytd-playlist-video-renderer #menu.wl-trash-host {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .${BTN_CLASS} {
      width: 40px; height: 40px;
      padding: 8px; margin: 0;
      border: none; border-radius: 50%;
      background: transparent;
      color: #0f0f0f;
      cursor: pointer;
      display: flex; align-items: center; justify-content: center;
    }
    .${BTN_CLASS}:hover { background: rgba(0,0,0,.1); }
    .${BTN_CLASS}:active { background: rgba(0,0,0,.2); }
    /* YouTube sets the [dark] attribute on <html> in dark theme */
    html[dark] .${BTN_CLASS} { color: #f1f1f1; }
    html[dark] .${BTN_CLASS}:hover { background: rgba(255,255,255,.1); }
    html[dark] .${BTN_CLASS}:active { background: rgba(255,255,255,.2); }
    .${BTN_CLASS}[disabled] { opacity: .4; cursor: progress; }
    .${BTN_CLASS} svg { width: 24px; height: 24px; fill: currentColor; pointer-events: none; }
    /* hide the ⋮ popup while we click it programmatically (opacity keeps it clickable) */
    html.${BUSY_CLASS} ytd-popup-container tp-yt-iron-dropdown,
    html.${BUSY_CLASS} ytd-popup-container yt-sheet-view-model,
    html.${BUSY_CLASS} ytd-popup-container yt-contextual-sheet-layout {
      opacity: 0 !important;
    }
  `;
  document.documentElement.appendChild(style);

  // ---------- helpers ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const isTargetPage = () => {
    if (location.pathname !== '/playlist') return false;
    if (!ONLY_WATCH_LATER) return true;
    return new URLSearchParams(location.search).get('list') === 'WL';
  };

  const polyData = (el) =>
    el?.data ?? el?.__data?.data ?? el?.polymerController?.data ?? el?.inst?.data ?? null;

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    // closed iron-dropdowns are display:none or aria-hidden
    const dd = el.closest('tp-yt-iron-dropdown');
    if (dd && (dd.style.display === 'none' || dd.getAttribute('aria-hidden') === 'true')) return false;
    return true;
  };

  // Trash icon (Material "delete" outline, same shape YouTube uses), built without innerHTML (Trusted Types).
  function trashSvg() {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(NS, 'path');
    path.setAttribute(
      'd',
      'M11 17H9V8h2v9zm4-9h-2v9h2V8zm4-4v1h-1v16H6V5H5V4h4V3h6v1h4zm-2 1H7v15h10V5z'
    );
    svg.appendChild(path);
    return svg;
  }

  // Index of the "Remove from …" entry inside the row's own menu data (language independent).
  function removeIndexFromRowData(row) {
    const items = polyData(row)?.menu?.menuRenderer?.items;
    if (!Array.isArray(items)) return -1;
    return items.findIndex((it) => {
      const m = it.menuServiceItemRenderer;
      if (!m) return false;
      if (m.icon?.iconType === 'DELETE') return true;
      const actions = m.serviceEndpoint?.playlistEditEndpoint?.actions;
      return Array.isArray(actions) && actions.some((a) => a.action === 'ACTION_REMOVE_VIDEO');
    });
  }

  function visiblePopupItems() {
    const sel = [
      'ytd-popup-container ytd-menu-service-item-renderer',
      'ytd-popup-container yt-list-item-view-model',
    ].join(',');
    return [...document.querySelectorAll(sel)].filter(isVisible);
  }

  function findRemoveItem(items, dataIndex) {
    // 1) by the item's own data (icon DELETE / remove-video endpoint)
    for (const el of items) {
      const d = polyData(el);
      if (d?.icon?.iconType === 'DELETE') return el;
      const actions = d?.serviceEndpoint?.playlistEditEndpoint?.actions;
      if (Array.isArray(actions) && actions.some((a) => a.action === 'ACTION_REMOVE_VIDEO')) return el;
    }
    // 2) by position from the row's menu data
    if (dataIndex >= 0 && items[dataIndex]) return items[dataIndex];
    // 3) by text
    return items.find((el) => REMOVE_TEXT.test(el.textContent || '')) ?? null;
  }

  async function removeRow(row, btn) {
    const dotsBtn =
      row.querySelector('#menu ytd-menu-renderer yt-icon-button#button button') ||
      row.querySelector('#menu ytd-menu-renderer yt-icon-button#button') ||
      row.querySelector('#menu ytd-menu-renderer button') ||
      row.querySelector('#menu button:not(.' + BTN_CLASS + ')');
    if (!dotsBtn) {
      console.warn('[wl-trash] ⋮ button not found', row);
      return;
    }

    const dataIndex = removeIndexFromRowData(row);
    btn.disabled = true;
    document.documentElement.classList.add(BUSY_CLASS);
    try {
      dotsBtn.click();

      let target = null;
      for (let t = 0; t < 40 && !target; t++) {   // up to ~2 s
        await sleep(50);
        const items = visiblePopupItems();
        if (items.length) target = findRemoveItem(items, dataIndex);
      }

      if (!target) {
        console.warn('[wl-trash] "Remove from…" menu item not found – leaving menu open');
        document.documentElement.classList.remove(BUSY_CLASS); // reveal the menu so the user can click it
        return;
      }

      (target.querySelector('tp-yt-paper-item, button, [role="menuitem"]') || target).click();
    } finally {
      await sleep(150);
      document.documentElement.classList.remove(BUSY_CLASS);
      if (btn.isConnected) btn.disabled = false;
    }
  }

  function decorate(row) {
    const menu = row.querySelector(':scope #menu');
    if (!menu || menu.querySelector('.' + BTN_CLASS)) return;

    const btn = document.createElement('button');
    btn.className = BTN_CLASS;
    btn.title = 'Remove from Watch later';
    btn.setAttribute('aria-label', 'Remove from Watch later');
    btn.appendChild(trashSvg());
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!btn.disabled) removeRow(row, btn);
    });

    menu.classList.add('wl-trash-host');
    menu.appendChild(btn);
  }

  function scan() {
    if (!isTargetPage()) return;
    document.querySelectorAll('ytd-playlist-video-renderer').forEach(decorate);
  }

  // ---------- wiring ----------
  let queued = false;
  const queueScan = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  };

  new MutationObserver(queueScan).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('yt-navigate-finish', queueScan);
  scan();
})();

// C85: small progressive enhancements in plain JavaScript (no framework, no library), approved by the team.
// Every page already works WITHOUT this file; it only makes six things nicer:
//   1. Pop-ups (details.confirm): Esc closes them, focus moves into the box and stays there, and
//      returns to the button that opened it.
//   2. Live search: an <input data-live-filter="..."> hides the items that do not match while typing.
//      The form's Search button still asks the server, as before.
//   3. Skeleton screen: while the next page is loading (a link or a form was used), a gold bar runs at
//      the top and the page shows grey placeholders.
//   4. Auto-refresh (C95): a page marked <body data-auto-refresh="60"> reloads itself every 60 seconds,
//      but waits while the tab is hidden, while someone types or has changed a field, and while a pop-up
//      or menu is open. A footer button turns it off (WCAG 2.2.1).
//   5. File fields (C95b): under each one, a line says "No file chosen yet" or "Ready to upload: name (size)",
//      in place of the browser's own small grey text.
//   6. Count-up numbers (C98c): on the DAGITAB story page, the real totals count up when they come into view.
// It reads and changes only the page itself: no data is sent anywhere. Only two things are kept in this
// browser: whether auto-refresh is off (localStorage) and where the page was scrolled before a refresh
// (sessionStorage, for that one reload).
(function () {
  'use strict';

  // Parts of a page that only work with this file (e.g. a live 'Find' box) are hidden until now
  document.querySelectorAll('[data-js-only]').forEach((el) => { el.hidden = false; });

  // ---------- 1. Pop-ups ----------
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

  function focusables(box) {
    return Array.from(box.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null);
  }

  // C108 / C117: the × closes it (Esc too, for keyboards). A click on the dark background no longer closes it.
  function addClose(details, box) {
    if (box.querySelector('.confirm-close')) return;
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'confirm-close';
    close.setAttribute('aria-label', 'Close');
    close.textContent = '×';
    close.addEventListener('click', () => { details.open = false; });
    box.prepend(close);
  }

  function setUp(details) {
    const box = details.querySelector('.confirm-box');
    if (!box) return;
    addClose(details, box);
    if (details.open) {
      // Only one pop-up at a time
      document.querySelectorAll('details.confirm[open]').forEach((other) => {
        if (other !== details) other.open = false;
      });
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      // C108: the entrance animations around the pop-up stay off for good. The CSS turns them off while it
      // is open; without this they would play again when it closes, and the row or card would blink.
      let el = details.parentElement;
      while (el && el.id !== 'main') {
        if (el.matches('main#main > *, .card, .table-wrap, .section-heading, tbody tr')) el.classList.add('no-replay');
        el = el.parentElement;
      }
      const first = focusables(box).find((item) => !item.classList.contains('confirm-close')) || focusables(box)[0];
      if (first) first.focus();
    } else {
      details.querySelector('summary').focus();
    }
  }

  document.addEventListener('toggle', (event) => {
    const details = event.target;
    if (details instanceof HTMLDetailsElement && details.classList.contains('confirm')) setUp(details);
  }, true);

  // C117: the dark background is the open pop-up's <summary> (its ::before), so a click there would close it.
  // Only the × (or Esc) closes it now.
  document.addEventListener('click', (event) => {
    const summary = event.target.closest('details.confirm[open] > summary');
    if (summary) event.preventDefault();
  }, true);

  // Every pop-up gets its × now, not only when it opens: a pop-up the page sends already open (e.g. a form
  // with errors) opened before this script ran, so its "toggle" was missed.
  document.querySelectorAll('details.confirm').forEach((details) => {
    const box = details.querySelector('.confirm-box');
    if (!box) return;
    if (details.open) setUp(details);
    else addClose(details, box);
  });

  document.addEventListener('keydown', (event) => {
    const open = document.querySelector('details.confirm[open]');
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      open.open = false;
      return;
    }
    if (event.key === 'Tab') {
      // Keep the focus inside the box
      const items = focusables(open.querySelector('.confirm-box'));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (!open.querySelector('.confirm-box').contains(document.activeElement)) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  // ---------- 2. Live search ----------
  // <input data-live-filter="#org-list > li" data-live-empty="#org-none">: each matching element stays,
  // the others are hidden; the element named by data-live-empty shows when nothing matches.
  document.querySelectorAll('input[data-live-filter]').forEach((input) => {
    const items = Array.from(document.querySelectorAll(input.dataset.liveFilter));
    const empty = input.dataset.liveEmpty ? document.querySelector(input.dataset.liveEmpty) : null;
    const status = document.createElement('p');
    status.className = 'visually-hidden';
    status.setAttribute('role', 'status');
    input.insertAdjacentElement('afterend', status);
    let timer;
    input.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
        let shown = 0;
        items.forEach((item) => {
          // data-search adds words the card does not print (e.g. an acronym shown only as a logo)
          const text = `${item.dataset.search || ''} ${item.textContent}`.toLowerCase();
          const match = words.every((w) => text.includes(w));
          item.hidden = !match;
          if (match) shown += 1;
        });
        if (empty) empty.hidden = shown !== 0;
        status.textContent = words.length ? `${shown} of ${items.length} shown` : '';
      }, 120);
    });
  });

  // ---------- 3. Skeleton screen while the next page loads ----------
  function startLoading() {
    document.body.classList.add('is-loading');
  }
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href, location.href);
    // Only full page changes inside this site; not "#step" links, files or the same page
    if (url.origin !== location.origin || url.hash && url.pathname === location.pathname && url.search === location.search) return;
    if (/\/(file|files|data)(\/|$)|\.(pdf|png|jpe?g|webp|mp4|webm|csv|json)$/i.test(url.pathname)) return;
    startLoading();
  });
  document.addEventListener('submit', (event) => {
    const form = event.target;
    // File downloads and forms opened in a new tab do not leave this page
    if (event.defaultPrevented || form.target) return;
    startLoading();
  });
  // Coming back with the browser's Back button shows the page from memory: stop the skeleton
  window.addEventListener('pageshow', () => document.body.classList.remove('is-loading'));

  // ---------- 5. File fields (C95b) ----------
  // The browser's own "No file chosen" is hidden by CSS (.js-files) and replaced by a clear status line,
  // read out by screen readers when it changes (aria-live) and linked to the field (aria-describedby).
  function fileSize(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  document.querySelectorAll('input[type="file"]').forEach((input, i) => {
    const wrap = document.createElement('span');
    wrap.className = 'file-pick';
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);
    const status = document.createElement('span');
    status.className = 'file-status';
    status.id = `file-status-${i}`;
    status.setAttribute('aria-live', 'polite');
    wrap.appendChild(status);
    input.setAttribute('aria-describedby', `${input.getAttribute('aria-describedby') || ''} ${status.id}`.trim());
    const show = () => {
      const files = Array.from(input.files || []);
      status.classList.toggle('file-status-ready', files.length > 0);
      if (files.length === 0) status.textContent = input.multiple ? 'No files chosen yet' : 'No file chosen yet';
      else if (files.length === 1) status.textContent = `✓ Ready to upload: ${files[0].name} (${fileSize(files[0].size)})`;
      else status.textContent = `✓ ${files.length} files ready to upload: ${files.map((f) => f.name).join(', ')}`;
    };
    input.addEventListener('change', show);
    show();
  });
  document.documentElement.classList.add('js-files');

  // ---------- 6. Count-up numbers (C98c, the DAGITAB story page) ----------
  // <span data-count-to="16">16</span>: the real number is already in the page (no JavaScript: it is simply
  // shown). When it scrolls into view it counts up from 0 to that number in about 1.2 seconds. Skipped when the
  // person asked for less motion.
  const counters = document.querySelectorAll('[data-count-to]');
  const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (counters.length > 0 && !calm && 'IntersectionObserver' in window) {
    const countUp = (el) => {
      const target = Number(el.dataset.countTo) || 0;
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / 1200);
        el.textContent = String(Math.round(target * (1 - Math.pow(1 - t, 3))));   // fast, then slowing down
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const watcher = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          watcher.unobserve(entry.target);
          countUp(entry.target);
        }
      });
    }, { threshold: 0.6 });
    counters.forEach((el) => watcher.observe(el));
  }

  // ---------- 4. Auto-refresh (C95) ----------
  const seconds = Number(document.body.dataset.autoRefresh);
  const OFF_KEY = 'dagitab-auto-refresh-off';
  const SCROLL_KEY = 'dagitab-auto-refresh-scroll';
  const storage = (kind) => { try { return window[kind]; } catch (err) { return null; } };   // blocked storage: still works

  // After an automatic reload: back to where the person was reading
  const saved = storage('sessionStorage') && sessionStorage.getItem(SCROLL_KEY);
  if (saved) {
    sessionStorage.removeItem(SCROLL_KEY);
    const [path, y] = saved.split('|');
    if (path === location.pathname + location.search) window.scrollTo(0, Number(y) || 0);
  }

  if (seconds > 0) {
    const toggle = document.querySelector('.auto-refresh-toggle');
    const text = document.querySelector('.auto-refresh-text');
    const isOff = () => storage('localStorage') !== null && localStorage.getItem(OFF_KEY) === '1';
    const show = () => {
      if (!toggle) return;
      toggle.setAttribute('aria-pressed', String(!isOff()));
      toggle.textContent = isOff() ? 'Turn on auto-refresh' : 'Turn off auto-refresh';
      text.textContent = isOff() ? 'Auto-refresh is off on this computer.' : 'This page updates itself every minute.';
    };
    if (toggle) {
      toggle.addEventListener('click', () => {
        if (storage('localStorage') === null) return;
        if (isOff()) localStorage.removeItem(OFF_KEY);
        else localStorage.setItem(OFF_KEY, '1');
        show();
      });
      show();
    }

    // A changed field (typed text, a ticked box, a chosen file) must never be lost to a reload
    let changed = false;
    document.addEventListener('input', () => { changed = true; });
    document.addEventListener('change', () => { changed = true; });
    const busy = () => {
      const active = document.activeElement;
      const typing = active && active.matches('input, textarea, select, [contenteditable="true"]');
      const openPopup = document.querySelector('details.confirm[open], details.account-menu[open], details.nav-mobile[open], details.dagi-fab[open], details.side-nav-mobile[open], dialog[open]');
      return changed || typing || openPopup || document.visibilityState !== 'visible' || document.body.classList.contains('is-loading');
    };

    let waited = 0;
    setInterval(() => {
      if (isOff()) { waited = 0; return; }
      waited += 5;
      if (waited < seconds || busy()) return;
      if (storage('sessionStorage')) sessionStorage.setItem(SCROLL_KEY, `${location.pathname + location.search}|${Math.round(window.scrollY)}`);
      // A plain GET of the same address (never re-sends a form)
      location.replace(location.href);
    }, 5000);
  }
})();

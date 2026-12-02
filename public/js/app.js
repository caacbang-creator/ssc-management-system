// C85: small progressive enhancements in plain JavaScript (no framework, no library), approved by the team.
// Every page already works WITHOUT this file; it only makes three things nicer:
//   1. Pop-ups (details.confirm): Esc closes them, focus moves into the box and stays there, and
//      returns to the button that opened it.
//   2. Live search: an <input data-live-filter="..."> hides the items that do not match while typing.
//      The form's Search button still asks the server, as before.
//   3. Skeleton screen: while the next page is loading (a link or a form was used), a gold bar runs at
//      the top and the page shows grey placeholders.
// It reads and changes only the page itself: no data is sent anywhere, nothing is stored.
(function () {
  'use strict';

  // Parts of a page that only work with this file (e.g. a live 'Find' box) are hidden until now
  document.querySelectorAll('[data-js-only]').forEach((el) => { el.hidden = false; });

  // ---------- 1. Pop-ups ----------
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled])';

  function focusables(box) {
    return Array.from(box.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null);
  }

  document.addEventListener('toggle', (event) => {
    const details = event.target;
    if (!(details instanceof HTMLDetailsElement) || !details.classList.contains('confirm')) return;
    const box = details.querySelector('.confirm-box');
    if (!box) return;
    if (details.open) {
      // Only one pop-up at a time
      document.querySelectorAll('details.confirm[open]').forEach((other) => {
        if (other !== details) other.open = false;
      });
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      const first = focusables(box)[0];
      if (first) first.focus();
    } else {
      details.querySelector('summary').focus();
    }
  }, true);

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
})();

// @ts-check
(function () {
  // In VS Code this exists; in a plain browser (preview) we fall back to a stub.
  const vscode = typeof acquireVsCodeApi === 'function'
    ? acquireVsCodeApi()
    : { postMessage: (m) => console.log('postMessage', m), getState: () => undefined, setState: () => {} };

  /** @type {any} */
  let state = null;
  let addOpen = false;
  let addColor = '';
  let addName = '';
  /** @type {HTMLElement|null} */
  let menuEl = null;

  const app = /** @type {HTMLElement} */ (document.getElementById('app'));
  const send = (m) => vscode.postMessage(m);

  // ---------- tiny DOM helper (no innerHTML, so labels can never inject markup) ----------
  /**
   * @param {string} tag
   * @param {Record<string, any>} [props]
   * @param {...any} kids
   */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style') for (const [sk, sv] of Object.entries(v)) el.style.setProperty(sk, String(sv));
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'text') el.textContent = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const kid of kids.flat()) {
      if (kid === null || kid === undefined || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }

  // ---------- icons (inline SVG, inherit currentColor) ----------
  const ICONS = {
    play: 'M5 3.5v9l7.5-4.5z',
    swap: 'M3 5h8.5L9 2.5M13 11H4.5L7 13.5',
    more: 'M3.5 8h.01M8 8h.01M12.5 8h.01',
    plus: 'M8 3v10M3 8h10',
    check: 'M3 8.5l3 3 7-7',
    signin: 'M7 3H12.5v10H7M2.5 8h7M7 5.5 9.5 8 7 10.5',
    folder: 'M2 4.5h4l1.5 1.5H14v6.5H2z',
    copy: 'M5.5 5.5h7v7h-7zM3.5 10.5v-7h7',
    pin: 'M8 2.5v6M5 8.5h6M8 8.5V14M6 2.5h4',
    edit: 'M3 13l1-3.5L10.5 3 13 5.5 6.5 12zM9.5 4l2.5 2.5',
    trash: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5',
    sync: 'M13 6.5A5 5 0 0 0 3.5 5M3 9.5A5 5 0 0 0 12.5 11M3.5 2.5V5H6M12.5 13.5V11H10',
    pulse: 'M2 8h3l1.5-3.5 3 7L11 8h3',
    gear: 'M8 5.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4',
    close: 'M4 4l8 8M12 4l-8 8',
    chat: 'M2.5 3.5h11v7.5H7l-3 2.5v-2.5H2.5z',
    terminal: 'M2.5 3.5h11v9h-11zM5 6.5l2 1.5-2 1.5M8.5 10H11',
    reload: 'M13 8a5 5 0 1 1-1.5-3.5M13 2.5V5h-2.5',
    warn: 'M8 2.5 14 13H2zM8 6.5v3M8 11.5h.01',
    book: 'M3 3.5h4a1.5 1.5 0 0 1 1 .5 1.5 1.5 0 0 1 1-.5h4v9H9a1 1 0 0 0-1 1 1 1 0 0 0-1-1H3z',
    palette: 'M8 2a6 6 0 1 0 0 12c.8 0 1-.6 1-1.1 0-.9-.6-1.2-.6-1.9 0-.6.5-1 1.1-1H11a3 3 0 0 0 3-3C14 4.4 11.3 2 8 2zM5 7.5h.01M7 5h.01M10 5.5h.01',
  };
  /** @param {keyof typeof ICONS} name */
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('class', 'icon');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', ICONS[name]);
    svg.append(p);
    return svg;
  }

  function avatar(a, size) {
    return h('div', { class: `avatar ${size || ''}`, style: { '--c': a.color }, 'aria-hidden': 'true' }, a.initials);
  }

  function statusLine(a) {
    if (state.health && state.health.pendingSignIn.includes(a.id)) {
      return h('div', { class: 'sub waiting' }, h('span', { class: 'spinner' }), 'Finish sign-in in the terminal…');
    }
    if (a.signedIn === true) {
      return h('div', { class: 'sub' }, h('span', { class: 'dot ok' }), h('span', { class: 'ellipsis', title: a.email || '' }, a.email || 'Signed in'));
    }
    if (a.signedIn === false) {
      return h('div', { class: 'sub' }, h('span', { class: 'dot warn' }), 'Not signed in',
        h('button', { class: 'link', onclick: (e) => { e.stopPropagation(); send({ type: 'signIn', id: a.id }); } }, 'Sign in'));
    }
    return h('div', { class: 'sub' }, h('span', { class: 'dot unknown' }), 'Status unknown');
  }

  function scopeBadge(a) {
    if (a.isWorkspace) return h('span', { class: 'badge ws', title: 'Pinned to this workspace' }, icon('pin'), 'This workspace');
    if (a.isGlobalActive) return h('span', { class: 'badge active', title: 'Active in all windows' }, icon('check'), 'Active');
    return null;
  }

  /** True when "Open Claude Code" goes to the Claude Code chat panel. */
  function inChat() { return !!(state.chat && state.chat.installed && state.chat.openIn === 'chat'); }

  // ---------- hero (the account new terminals use) ----------
  function hero() {
    const a = state.accounts.find((x) => x.isEffective);
    if (!a) return null;
    return h('section', { class: 'hero', style: { '--c': a.color } },
      h('div', { class: 'hero-top' },
        avatar(a, 'lg'),
        h('div', { class: 'hero-meta' },
          h('div', { class: 'eyebrow' }, a.isWorkspace ? 'Using in this workspace' : 'Active account'),
          h('div', { class: 'hero-name ellipsis' }, a.label),
          statusLine(a),
          a.organization ? h('div', { class: 'sub faint ellipsis' }, a.organization) : null,
        ),
      ),
      h('div', { class: 'hero-actions' },
        h('button', {
          class: 'btn primary',
          title: inChat() ? 'Open in the Claude Code chat panel' : 'Open in a terminal',
          onclick: () => send({ type: 'openEffective' }),
        }, icon(inChat() ? 'chat' : 'play'), inChat() ? 'Open in chat' : 'Open Claude Code'),
        state.chat && state.chat.installed
          ? (inChat()
            ? h('button', { class: 'btn secondary icon-only', title: 'Open in a terminal', 'aria-label': 'Open in a terminal', onclick: () => send({ type: 'openTerminal', id: a.id }) }, icon('terminal'))
            : h('button', { class: 'btn secondary icon-only', title: 'Open in the Claude Code chat panel', 'aria-label': 'Open in the Claude Code chat panel', onclick: () => send({ type: 'openChat', id: a.id }) }, icon('chat')))
          : null,
        h('button', { class: 'btn secondary icon-only', title: 'Switch account', 'aria-label': 'Switch account', onclick: () => send({ type: 'switch' }) }, icon('swap')),
      ),
      a.running ? h('div', { class: 'running' }, h('span', { class: 'pulse' }), `${a.running} session${a.running > 1 ? 's' : ''} running`) : null,
      chatRow(a),
    );
  }

  // ---------- Claude Code chat panel bridge ----------
  function chatRow(a) {
    const c = state.chat;
    if (!c) return null;
    const toggle = h('button', {
      class: `switch${c.enabled ? ' on' : ''}`, role: 'switch', 'aria-checked': c.enabled ? 'true' : 'false',
      'aria-label': 'Use this account in the Claude Code chat panel',
      onclick: () => send({ type: 'toggleChatPanel' }),
    }, h('span', { class: 'knob' }));
    let note = null;
    if (!c.installed) {
      note = h('div', { class: 'chat-note muted' }, 'Claude Code extension not installed');
    } else if (c.enabled && c.pendingReload) {
      note = h('div', { class: 'chat-note warn' },
        h('span', {}, `Reload to switch the chat panel to ${a.label}`),
        h('button', { class: 'btn mini', onclick: () => send({ type: 'reload' }) }, icon('reload'), 'Reload'));
    } else if (c.enabled && c.check === 'other') {
      note = h('div', { class: 'chat-note warn' },
        h('span', {}, `Chat panel is still on ${c.actualLabel}`),
        h('button', { class: 'btn mini', onclick: () => send({ type: 'reload' }) }, icon('reload'), 'Reload'));
    } else if (c.enabled && c.check === 'confirmed') {
      note = h('div', { class: 'chat-note ok' }, icon('check'), 'Chat panel is on this account');
    } else if (c.enabled) {
      note = h('div', { class: 'chat-note muted' }, 'Chat panel follows this account');
    } else {
      note = h('div', { class: 'chat-note muted' }, 'Off: the chat panel keeps its own login');
    }
    return h('div', { class: 'chat-row' },
      h('div', { class: 'chat-head' },
        icon('chat'),
        h('span', { class: 'chat-title' }, 'Claude Code chat panel'),
        toggle),
      note);
  }

  // ---------- account list ----------
  function card(a) {
    const el = h('li', {
      class: `card${a.isEffective ? ' effective' : ''}`,
      style: { '--c': a.color },
      tabindex: '0',
      role: 'button',
      'aria-label': `Open Claude Code with ${a.label}`,
      title: a.dir,
      onclick: () => send({ type: 'open', id: a.id }),
      onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); send({ type: 'open', id: a.id }); } },
    },
      avatar(a),
      h('div', { class: 'meta' },
        h('div', { class: 'name-row' },
          h('span', { class: 'name ellipsis' }, a.label),
          a.isDefault ? h('span', { class: 'tag' }, 'default') : null,
          scopeBadge(a),
          a.running ? h('span', { class: 'run-chip', title: `${a.running} Claude session${a.running > 1 ? 's' : ''} running` }, h('span', { class: 'pulse' }), String(a.running)) : null,
        ),
        statusLine(a),
        issuesFor(a),
      ),
      h('div', { class: 'actions' },
        !a.isGlobalActive && !a.isWorkspace
          ? h('button', { class: 'icon-btn', title: 'Make active', 'aria-label': `Make ${a.label} active`, onclick: (e) => { e.stopPropagation(); send({ type: 'makeActive', id: a.id }); } }, icon('check'))
          : null,
        h('button', { class: 'icon-btn', title: inChat() ? 'Open in the Claude Code chat panel' : 'Open in a terminal', 'aria-label': `Open Claude Code with ${a.label}`, onclick: (e) => { e.stopPropagation(); send({ type: 'open', id: a.id }); } }, icon(inChat() ? 'chat' : 'play')),
        h('button', { class: 'icon-btn', title: 'More', 'aria-label': `More actions for ${a.label}`, 'aria-haspopup': 'menu', onclick: (e) => { e.stopPropagation(); openMenu(/** @type {HTMLElement} */ (e.currentTarget), a); } }, icon('more')),
      ),
    );
    return el;
  }

  function issuesFor(a) {
    const list = (state.health && state.health.issues[a.id]) || [];
    if (!list.length) return null;
    return h('div', { class: 'issues' }, list.map((i) => h('div', { class: 'issue' },
      icon('warn'),
      h('span', { class: 'ellipsis', title: i.text }, i.text),
      i.action ? h('button', { class: 'link', onclick: (e) => { e.stopPropagation(); send({ type: i.action.type, id: a.id }); } }, i.action.label) : null,
    )));
  }

  function cliBanner() {
    const hs = state.health;
    if (!hs || hs.cli !== 'missing') return null;
    return h('section', { class: 'banner', role: 'alert' },
      h('div', { class: 'banner-title' }, icon('warn'), 'Claude Code not found'),
      h('div', { class: 'banner-text' }, 'Install Claude Code, or set the command in Settings if it lives somewhere else. Switchboard launches it for you.'),
      h('div', { class: 'banner-actions' },
        h('button', { class: 'btn mini', onclick: () => send({ type: 'installCli' }) }, icon('book'), 'Install guide'),
        h('button', { class: 'btn mini', onclick: () => send({ type: 'recheckCli' }) }, icon('reload'), 'Check again'),
        h('button', { class: 'btn mini', onclick: () => send({ type: 'settings' }) }, icon('gear'), 'Settings'),
      ));
  }

  // ---------- context menu ----------
  function closeMenu() {
    if (menuEl) { menuEl.remove(); menuEl = null; }
  }

  function openMenu(anchor, a) {
    closeMenu();
    const item = (ic, label, msg, cls) => h('button', { class: `menu-item ${cls || ''}`, role: 'menuitem', onclick: () => { closeMenu(); send(msg); } }, icon(ic), label);
    const swatches = h('div', { class: 'menu-swatches', role: 'group', 'aria-label': 'Color' },
      state.palette.map((p) => h('button', {
        class: `swatch sm${p.key === a.colorKey ? ' selected' : ''}`, style: { '--c': p.hex }, title: p.name, 'aria-label': `${p.name} color`,
        onclick: () => { closeMenu(); send({ type: 'setColor', id: a.id, color: p.key }); },
      })));
    const chatOk = state.chat && state.chat.installed;
    menuEl = h('div', { class: 'menu', role: 'menu' },
      item('terminal', 'Open in terminal', { type: 'openTerminal', id: a.id }),
      chatOk ? item('chat', 'Open in Claude Code chat', { type: 'openChat', id: a.id }) : null,
      h('div', { class: 'menu-sep' }),
      item('signin', a.signedIn === true ? 'Re-authenticate' : 'Sign in', { type: 'signIn', id: a.id }),
      !a.isGlobalActive ? item('check', 'Make active everywhere', { type: 'makeActive', id: a.id }) : null,
      state.hasWorkspace
        ? (a.isWorkspace ? item('close', 'Unpin from workspace', { type: 'clearWorkspace' }) : item('pin', 'Use in this workspace', { type: 'setWorkspace', id: a.id }))
        : null,
      h('div', { class: 'menu-sep' }),
      item('copy', 'Copy launch command', { type: 'copy', id: a.id }),
      item('folder', 'Reveal config folder', { type: 'reveal', id: a.id }),
      item('edit', 'Rename…', { type: 'rename', id: a.id }),
      h('div', { class: 'menu-label' }, icon('palette'), 'Color'),
      swatches,
      !a.isDefault ? h('div', { class: 'menu-sep' }) : null,
      !a.isDefault ? item('trash', 'Remove account…', { type: 'remove', id: a.id }, 'danger') : null,
    );
    document.body.append(menuEl);
    const r = anchor.getBoundingClientRect();
    const mw = menuEl.offsetWidth, mh = menuEl.offsetHeight;
    let left = Math.min(r.right - mw, window.innerWidth - mw - 6);
    left = Math.max(6, left);
    let top = r.bottom + 4;
    if (top + mh > window.innerHeight - 6) top = Math.max(6, r.top - mh - 4);
    menuEl.style.setProperty('left', `${left}px`);
    menuEl.style.setProperty('top', `${top}px`);
    /** @type {HTMLElement|null} */ (menuEl.querySelector('.menu-item'))?.focus();
  }

  document.addEventListener('click', (e) => { if (menuEl && !menuEl.contains(/** @type {Node} */ (e.target))) closeMenu(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeMenu(); if (addOpen) { addOpen = false; render(); } }
    if (menuEl && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const items = /** @type {HTMLElement[]} */ ([...menuEl.querySelectorAll('.menu-item')]);
      const i = items.indexOf(/** @type {HTMLElement} */ (document.activeElement));
      const n = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[n]?.focus();
    }
  });
  window.addEventListener('blur', closeMenu);
  window.addEventListener('resize', closeMenu);

  // ---------- add account ----------
  function addSection() {
    if (!addOpen) {
      return h('button', { class: 'add-btn', onclick: () => { addOpen = true; addColor = state.suggestedColor; addName = ''; render(); focusAdd(); } }, icon('plus'), 'Add account');
    }
    const input = h('input', {
      id: 'add-name', class: 'input', type: 'text', placeholder: 'e.g. Work, Personal, Client A', maxlength: '40', value: addName,
      'aria-label': 'Account name',
      oninput: (e) => {
        addName = e.target.value; err.textContent = '';
        const av = document.querySelector('.add-head .avatar');
        if (av) av.textContent = initialsOf(addName || '?');
      },
      onkeydown: (e) => { if (e.key === 'Enter') submit(); },
    });
    const err = h('div', { class: 'error', role: 'alert' });
    const submit = () => {
      const label = addName.trim();
      if (!label) { err.textContent = 'Give the account a name.'; input.focus(); return; }
      if (state.accounts.some((x) => x.label.toLowerCase() === label.toLowerCase())) { err.textContent = 'You already have an account with that name.'; input.focus(); return; }
      send({ type: 'add', label, color: addColor });
      addOpen = false; addName = '';
      render();
    };
    const preview = { initials: initialsOf(addName || '?'), color: (state.palette.find((p) => p.key === addColor) || state.palette[0]).hex };
    return h('section', { class: 'add-form' },
      h('div', { class: 'add-head' }, avatar(preview), h('div', { class: 'add-title' }, 'New account')),
      input,
      h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Color' },
        state.palette.map((p) => h('button', {
          class: `swatch${p.key === addColor ? ' selected' : ''}`, style: { '--c': p.hex }, title: p.name,
          role: 'radio', 'aria-checked': p.key === addColor ? 'true' : 'false', 'aria-label': p.name,
          onclick: () => { addColor = p.key; render(); focusAdd(); },
        }))),
      err,
      h('div', { class: 'form-actions' },
        h('button', { class: 'btn ghost', onclick: () => { addOpen = false; render(); } }, 'Cancel'),
        h('button', { class: 'btn primary', onclick: submit }, 'Create & sign in'),
      ),
      h('p', { class: 'hint' }, 'You will sign in with a different Claude login in a terminal.'),
    );
  }

  function focusAdd() {
    requestAnimationFrame(() => {
      const i = /** @type {HTMLInputElement|null} */ (document.getElementById('add-name'));
      if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    });
  }

  function initialsOf(label) {
    const w = label.trim().split(/\s+/).filter(Boolean);
    return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || '?').slice(0, 2)).toUpperCase();
  }

  // ---------- footer ----------
  function footer() {
    const link = (ic, label, type) => h('button', { class: 'foot-btn', onclick: () => send({ type }) }, icon(ic), label);
    return h('footer', { class: 'footer' },
      h('div', { class: 'foot-links' },
        link('book', 'Get started', 'walkthrough'),
        link('sync', 'Sync shared setup', 'sync'),
        link('pulse', 'Health check', 'health'),
        link('gear', 'Settings', 'settings'),
      ),
      h('div', { class: 'disclaimer' }, 'Unofficial. Not affiliated with Anthropic.'),
    );
  }

  // ---------- render ----------
  function render() {
    closeMenu();
    if (!state) {
      app.replaceChildren(h('div', { class: 'loading' }, 'Loading accounts…'));
      return;
    }
    const others = state.accounts;
    const signedIn = others.filter((a) => a.signedIn === true).length;
    const parts = [
      cliBanner(),
      hero(),
      h('div', { class: 'section-head' },
        h('span', {}, 'Accounts'),
        h('span', { class: 'count', title: `${signedIn} of ${others.length} signed in` }, `${signedIn}/${others.length} signed in`),
      ),
      h('ul', { class: 'list' }, others.map(card)),
      others.length < 2 && !addOpen
        ? h('div', { class: 'empty' }, h('strong', {}, 'Only one account so far.'), ' Add another to sign in with a second Claude login and switch any time.')
        : null,
      addSection(),
      footer(),
    ].filter(Boolean);
    app.replaceChildren(...parts);
  }

  window.addEventListener('message', (e) => {
    const m = e.data;
    if (m?.type === 'state') { state = m.state; render(); if (addOpen) focusAdd(); }
    if (m?.type === 'showAdd' && state) { addOpen = true; addColor = state.suggestedColor; render(); focusAdd(); }
  });

  render();
  send({ type: 'ready' });
})();

'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const mode = document.body.dataset.mode;
  const privateMode = mode === 'private';
  const csrf = document.querySelector('meta[name="csrf-token"]')?.content || '';
  const prefix = `lisp-lab-v1-${privateMode ? 'private' : 'public'}-`;
  let toastTimer;
  function toast(message) {
    $('toast').textContent = message;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $('toast').hidden = true; }, 5000);
  }
  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(prefix + key)) ?? fallback; }
    catch { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(prefix + key, JSON.stringify(value)); }
    catch { toast('Browser storage is unavailable or full. Export anything you want to keep.'); }
  }
  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function button(label, action, className = 'secondary-button') {
    const el = node('button', className, label);
    el.type = 'button'; el.addEventListener('click', action); return el;
  }
  function empty(container, text) { container.replaceChildren(node('p', 'empty-state', text)); }
  async function api(path, fields) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(path, {
        method: fields ? 'POST' : 'GET', credentials: 'same-origin', signal: controller.signal,
        headers: fields ? { 'Content-Type': 'application/x-www-form-urlencoded', 'X-CSRF-Token': csrf } : {},
        body: fields ? new URLSearchParams(fields) : undefined
      });
      if (response.status === 401 && privateMode) { location.assign('/login'); throw Error('Your session expired. Sign in again.'); }
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw Error(data.error || (response.status === 429 ? 'Too many requests. Wait a minute and try again.' : `Request failed (${response.status}). Please try again.`));
      return data;
    } catch (error) {
      if (error.name === 'AbortError') throw Error('The request took too long. Please try again.');
      if (error instanceof TypeError) throw Error('Could not connect. Check your connection and try again.');
      throw error;
    } finally { clearTimeout(timer); }
  }
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    $('theme-btn')?.setAttribute('aria-label', `Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`);
  }
  try { applyTheme(localStorage.getItem('lisp-lab-theme') === 'light' ? 'light' : 'dark'); } catch {}
  $('theme-btn')?.addEventListener('click', () => {
    const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(theme);
    try { localStorage.setItem('lisp-lab-theme', theme); } catch {}
  });
  if (mode === 'login') {
    $('login-error').hidden = !new URLSearchParams(location.search).has('error');
    return;
  }

  if (!['public', 'private'].includes(mode)) return;
  const editor = $('code-editor');
  let catalog = { examples: [], lessons: [], challenges: [], primitives: [] };
  let selectedExample = 'hello', challenge = null, busy = false, functions = [], editingName = null;
  const validSource = value => typeof value === 'string' && value.length <= 10000;
  const storedHistory = read('history', []);
  let history = Array.isArray(storedHistory) ? storedHistory.filter(x => x && validSource(x.code) && typeof x.result === 'string' && typeof x.time === 'number').slice(0, 30) : [];
  const storedSnippets = read('snippets', []);
  let snippets = Array.isArray(storedSnippets) ? storedSnippets.filter(x => x && validSource(x.code) && typeof x.name === 'string' && x.name.length <= 60).slice(0, 30) : [];
  const storedLessons = read('lessons', []), storedSolved = read('solved', []);
  const explored = new Set(Array.isArray(storedLessons) ? storedLessons.filter(x => typeof x === 'string').slice(0, 30) : []);
  const solved = new Set(Array.isArray(storedSolved) ? storedSolved.filter(x => typeof x === 'string').slice(0, 30) : []);
  const draft = read('draft', null);
  if (validSource(draft)) { editor.value = draft; $('file-title').textContent = 'your-draft.lisp'; selectedExample = null; }

  function syncEditor() {
    const source = editor.value;
    $('character-count').textContent = `${source.length.toLocaleString()} / 10k`;
    const count = source.split('\n').length;
    $('line-numbers').textContent = Array.from({ length: count }, (_, i) => i + 1).join('\n');
    const fragment = document.createDocumentFragment();
    const tokens = /;[^\n]*|"(?:\\[\s\S]|[^"\\])*"?|[()]|[^\s()";]+|\s+/g;
    let match, balance = 0, negative = false;
    while ((match = tokens.exec(source)) !== null) {
      const token = match[0];
      let style = '';
      if (token.startsWith(';')) style = 'syntax-comment';
      else if (token.startsWith('"')) style = 'syntax-string';
      else if (/^[+-]?\d/.test(token)) style = 'syntax-number';
      else if (/^(:|lambda$|let\*?$|if$|cond$|mapcar$|reduce$|format$|range$|filter$|loop$)/i.test(token)) style = 'syntax-name';
      if (token === '(') balance++;
      if (token === ')') { balance--; if (balance < 0) negative = true; }
      fragment.append(style ? node('span', style, token) : document.createTextNode(token));
    }
    fragment.append(document.createTextNode('\n'));
    $('code-highlight').replaceChildren(fragment);
    $('syntax-status').textContent = negative ? 'Check closing parentheses' : balance === 0 ? 'Parentheses balanced' : `${balance} open parenthes${balance === 1 ? 'is' : 'es'}`;
    syncScroll();
    write('draft', source);
  }
  function syncScroll() {
    $('code-highlight').scrollTop = editor.scrollTop;
    $('code-highlight').scrollLeft = editor.scrollLeft;
    $('line-numbers').scrollTop = editor.scrollTop;
  }
  editor.addEventListener('input', () => { syncEditor(); $('structure-panel').hidden = true; });
  editor.addEventListener('scroll', syncScroll);
  editor.addEventListener('keydown', event => {
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault(); editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end'); syncEditor();
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); run(); }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); saveSnippet(); }
  });
  function showView(view) {
    if (!['playground', 'learn', 'challenges', 'snippets', 'reference'].includes(view)) return;
    document.querySelectorAll('.view-panel').forEach(el => { el.hidden = el.id !== `view-${view}`; });
    document.querySelectorAll('.view-button').forEach(el => {
      const active = el.dataset.view === view;
      el.classList.toggle('active', active);
      if (active) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
    });
  }
  document.querySelectorAll('[data-view]').forEach(el => el.addEventListener('click', () => showView(el.dataset.view)));
  function loadCode(source, title = 'exploration.lisp', focus = true) {
    $('structure-panel').hidden = true;
    $('result').textContent = 'Ready. Run this expression to see the result.';
    $('result').classList.remove('error'); $('result-meta').textContent = 'Not run yet';
    $('stdout-block').hidden = true; $('output-feedback').hidden = true;
    editor.value = source; editor.scrollTop = 0; editor.scrollLeft = 0;
    $('file-title').textContent = title; syncEditor(); showView('playground');
    if (focus) { editor.focus({ preventScroll: true }); $('view-playground').scrollIntoView({ block: 'start' }); }
  }
  function setChallenge(value) {
    challenge = value; $('challenge-banner').hidden = !value;
    if (value) {
      $('challenge-title').textContent = value.title;
      $('challenge-description').textContent = value.text;
      $('challenge-target').textContent = value.target;
      $('challenge-hint').textContent = value.hint;
    }
    $('run-btn').textContent = value ? '✓ Check expression' : '▶ Run expression';
  }
  $('leave-challenge').addEventListener('click', () => { setChallenge(null); toast('Challenge closed. Keep experimenting.'); });
  function renderExamples() {
    const query = $('example-search').value.toLowerCase();
    const items = catalog.examples.filter(x => `${x.title} ${x.category} ${x.description}`.toLowerCase().includes(query));
    $('examples-list').replaceChildren();
    for (const item of items) {
      const el = button('', () => {
        selectedExample = item.id; setChallenge(null); loadCode(item.code, `${item.id}.lisp`); renderExamples();
      }, `example-button${selectedExample === item.id ? ' active' : ''}`);
      const title = node('span', '', item.title); title.append(node('small', '', item.category));
      el.append(title, node('span', '', '↗')); el.title = item.description;
      $('examples-list').append(el);
    }
    if (!items.length) empty($('examples-list'), 'No ideas match that search.');
  }
  $('example-search').addEventListener('input', renderExamples);
  function renderLessons() {
    $('lessons-list').replaceChildren();
    for (const item of catalog.lessons) {
      const card = node('article', `content-card${explored.has(item.id) ? ' is-complete' : ''}`);
      card.append(node('span', 'section-label', item.tag), node('h3', '', item.title), node('p', '', item.text), node('pre', '', item.code));
      const bottom = node('div', 'card-bottom');
      bottom.append(node('span', '', `${item.minutes} min · ${explored.has(item.id) ? 'Explored ✓' : 'Try it yourself'}`), button('Explore ↗', () => {
        explored.add(item.id); write('lessons', [...explored]); setChallenge(null); loadCode(item.code, `${item.id}.lisp`); renderLessons();
      }));
      card.append(bottom); $('lessons-list').append(card);
    }
    $('lesson-progress').textContent = `${catalog.lessons.filter(x => explored.has(x.id)).length} / ${catalog.lessons.length} explored`;
  }
  function renderChallenges() {
    $('challenges-list').replaceChildren();
    for (const item of catalog.challenges) {
      const complete = solved.has(item.id), card = node('article', `content-card${complete ? ' is-complete' : ''}`);
      card.append(node('span', 'section-label', `${item.level}${complete ? ' · SOLVED ✓' : ''}`), node('h3', '', item.title), node('p', '', item.text), node('pre', '', `Target → ${item.target}`));
      card.append(button(complete ? 'Try again ↗' : 'Take the challenge ↗', () => { setChallenge(item); loadCode(item.code, `${item.id}-challenge.lisp`); }));
      $('challenges-list').append(card);
    }
    $('challenge-progress').textContent = `${catalog.challenges.filter(x => solved.has(x.id)).length} / ${catalog.challenges.length} solved`;
  }
  function renderHistory() {
    $('history-count').textContent = history.length;
    $('history-list').replaceChildren();
    if (!history.length) { empty($('history-list'), 'Your recent expressions will appear here.'); return; }
    for (const item of history) {
      const el = button('', () => { setChallenge(null); loadCode(item.code, 'from-history.lisp'); }, 'history-item');
      el.append(node('code', '', item.code.replace(/\s+/g, ' ').slice(0, 110)), node('time', '', new Date(item.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })));
      el.title = item.result.slice(0, 500); $('history-list').append(el);
    }
  }
  $('clear-history').addEventListener('click', () => {
    if (history.length && !confirm('Clear the evaluation history saved in this browser?')) return;
    history = []; write('history', history); renderHistory(); toast('History cleared.');
  });
  async function run() {
    if (busy) return;
    const source = editor.value;
    if (!source.trim()) { toast('Write an expression first.'); editor.focus(); return; }
    const currentChallenge = challenge;
    busy = true; $('run-btn').disabled = true; $('run-btn').textContent = 'Running…';
    $('output-feedback').hidden = true; $('result').classList.remove('error');
    try {
      const result = await api(currentChallenge ? '/api/challenge' : privateMode ? '/api/eval' : '/api/practice', currentChallenge ? { expr: source, id: currentChallenge.id } : { expr: source });
      if (editor.value !== source || challenge !== currentChallenge) { toast('Previous run completed. Run again to evaluate the current code.'); return; }
      $('result').textContent = result.result;
      $('stdout').textContent = result.stdout;
      $('stdout-block').hidden = !result.stdout;
      $('result-meta').textContent = `${result.elapsedMs} ms · ${result.steps.toLocaleString()} steps`;
      if (currentChallenge) {
        const passed = result.passed === 'yes';
        $('output-feedback').hidden = false;
        $('output-feedback').className = `feedback ${passed ? 'success' : ''}`;
        $('output-feedback').textContent = result.feedback;
        if (passed) { solved.add(currentChallenge.id); write('solved', [...solved]); renderChallenges(); }
      }
      history.unshift({ code: source, result: result.result, time: Date.now() });
      history = history.slice(0, 30); write('history', history); renderHistory();
    } catch (error) {
      $('result').textContent = error.message; $('result').classList.add('error');
      $('result-meta').textContent = 'Expression not completed'; $('stdout-block').hidden = true;
    } finally {
      busy = false; $('run-btn').disabled = false;
      $('run-btn').textContent = challenge ? '✓ Check expression' : '▶ Run expression';
    }
  }
  $('run-btn').addEventListener('click', run);
  $('inspect-btn').addEventListener('click', async () => {
    const source = editor.value;
    $('inspect-btn').disabled = true;
    try {
      const data = await api('/api/analyze', { expr: source });
      if (editor.value !== source) { toast('Your code changed. Inspect again to see the current expression.'); return; }
      function tree(item, depth = 0) {
        if (item.children) {
          const el = node('details', 'tree-node'); el.open = depth < 2;
          el.append(node('summary', '', item.label));
          for (const child of item.children) el.append(tree(child, depth + 1));
          return el;
        }
        const leaf = node('div', 'tree-leaf', item.label);
        leaf.append(node('span', 'tree-kind', item.kind)); return leaf;
      }
      $('structure-tree').replaceChildren(...data.forms.map(item => tree(item)));
      $('structure-description').textContent = data.description;
      $('structure-panel').hidden = false; $('structure-panel').open = true;
      $('structure-panel').scrollIntoView({ block: 'nearest' });
    } catch (error) { toast(error.message); }
    finally { $('inspect-btn').disabled = false; }
  });

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied to clipboard.'); }
    catch { $('copy-text').value = text; $('copy-dialog').showModal(); $('copy-text').select(); }
  }
  $('copy-result').addEventListener('click', () => copy($('result').textContent));
  $('share-btn').addEventListener('click', () => {
    const bytes = new TextEncoder().encode(editor.value);
    if (bytes.length > 6000) { toast('For sharing, shorten your expression to 6 KB or export a snippet.'); return; }
    const encoded = btoa(Array.from(bytes, x => String.fromCharCode(x)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const url = new URL('/', location.origin); url.hash = `code=${encoded}`;
    copy(url.href);
  });
  function saveSnippet() {
    if (!editor.value.trim()) { toast('Write an expression first.'); return; }
    if (snippets.length >= 30) { toast('You have 30 snippets. Export or delete a few to make room.'); return; }
    const name = prompt('Give this snippet a name:', $('file-title').textContent.replace(/\.lisp$/, ''));
    if (name === null) return;
    if (!name.trim() || name.trim().length > 60) { toast('Use a name with 1–60 characters.'); return; }
    snippets.unshift({ name: name.trim(), code: editor.value }); write('snippets', snippets); renderSnippets(); toast('Snippet saved on this device.');
  }
  $('save-snippet').addEventListener('click', saveSnippet);
  function renderSnippets() {
    $('snippets-list').replaceChildren();
    if (!snippets.length) { empty($('snippets-list'), 'An empty shelf, for now. Save an expression from the playground to start your collection.'); return; }
    snippets.forEach((item, index) => {
      const card = node('article', 'content-card');
      card.append(node('span', 'section-label', 'PERSONAL SNIPPET'), node('h3', '', item.name), node('pre', '', item.code.slice(0, 320)));
      const actions = node('div', 'card-bottom');
      actions.append(button('Open ↗', () => { setChallenge(null); loadCode(item.code, `${item.name}.lisp`); }), button('Delete', () => {
        if (!confirm(`Delete “${item.name}” from this browser?`)) return;
        snippets.splice(index, 1); write('snippets', snippets); renderSnippets();
      }, 'quiet-button'));
      card.append(actions); $('snippets-list').append(card);
    });
  }
  $('import-trigger').addEventListener('click', () => $('import-snippets').click());
  $('export-snippets').addEventListener('click', () => {
    if (!snippets.length) { toast('Save a snippet before exporting.'); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify({ version: 1, snippets }, null, 2)], { type: 'application/json' }));
    const anchor = node('a'); anchor.href = url; anchor.download = 'lisp-lab-snippets.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000); toast('Snippet export ready.');
  });
  $('import-snippets').addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    try {
      if (file.size > 500000) throw Error('Choose a JSON file smaller than 500 KB.');
      const data = JSON.parse(await file.text());
      if (data.version !== 1 || !Array.isArray(data.snippets) || data.snippets.length > 30 ||
          !data.snippets.every(x => x && validSource(x.code) && typeof x.name === 'string' && x.name.trim().length > 0 && x.name.length <= 60)) throw Error('This is not a valid Lisp Lab snippet export.');
      const fresh = data.snippets.filter(x => !snippets.some(s => s.name === x.name && s.code === x.code)).map(x => ({ name: x.name, code: x.code }));
      if (fresh.length + snippets.length > 30) throw Error('The combined collection exceeds 30 snippets. Export or remove a few first.');
      snippets = [...snippets, ...fresh]; write('snippets', snippets); renderSnippets(); toast(`Imported ${fresh.length} snippets. Nothing was run.`);
    } catch (error) { toast(error instanceof SyntaxError ? 'That file is not valid JSON.' : error.message); }
    finally { event.target.value = ''; }
  });
  async function loadLibrary() {
    if (!privateMode) return;
    try { functions = await api('/api/functions'); renderLibrary(); }
    catch (error) { empty($('library-list'), error.message); }
  }
  function renderLibrary() {
    const query = $('library-search').value.toLowerCase();
    const items = functions.filter(x => `${x.name} ${x.body}`.toLowerCase().includes(query));
    $('library-count').textContent = `${functions.length} / 200 functions`;
    $('library-list').replaceChildren();
    if (!items.length) { empty($('library-list'), functions.length ? 'No matching functions.' : 'Your library is ready for its first function. Try square with parameter x.'); return; }
    for (const item of items) {
      const card = node('article', 'library-item');
      card.append(node('h3', '', `(${item.name}${item.parameters.length ? ' ' + item.parameters.join(' ') : ''})`), node('pre', '', item.body));
      const actions = node('div', 'button-row');
      actions.append(button('Edit', () => {
        editingName = item.name; $('function-name').value = item.name;
        $('function-parameters').value = item.parameters.join(' '); $('function-body').value = item.body;
        $('definition-heading').textContent = `Edit ${item.name}`;
        $('definition-status').textContent = 'Saving replaces the existing definition.';
        $('definition-form').scrollIntoView({ block: 'center' }); $('function-body').focus({ preventScroll: true });
      }, 'quiet-button'), button('Use in playground ↗', () => {
        setChallenge(null); loadCode(`${item.parameters.length ? '; Replace the sample arguments with your values.\n' : ''}(${item.name}${item.parameters.map(() => ' 0').join('')})`, `${item.name}.lisp`);
      }, 'quiet-button'), button('Delete', async () => {
        if (!confirm(`Delete function “${item.name}” from the server library?`)) return;
        try { await api('/api/functions/delete', { name: item.name }); await loadLibrary(); toast('Function deleted.'); }
        catch (error) { toast(error.message); }
      }, 'quiet-button'));
      card.append(actions); $('library-list').append(card);
    }
  }
  if (privateMode) {
    $('library-search').addEventListener('input', renderLibrary);
    $('reset-definition').addEventListener('click', () => {
      editingName = null; $('definition-form').reset(); $('definition-heading').textContent = 'Define a function'; $('definition-status').textContent = '';
    });
    $('definition-form').addEventListener('submit', async event => {
      event.preventDefault();
      const name = $('function-name').value.trim().toLowerCase();
      if (functions.some(x => x.name === name) && editingName !== name && !confirm(`Replace the existing function “${name}”?`)) return;
      $('define-btn').disabled = true;
      try {
        await api('/api/redefine', { name, parameters: $('function-parameters').value, body: $('function-body').value });
        editingName = name; $('definition-status').textContent = `Saved ${name}. It is ready to call in the playground.`;
        await loadLibrary(); toast('Function saved.');
      } catch (error) { $('definition-status').textContent = error.message; }
      finally { $('define-btn').disabled = false; }
    });
    loadLibrary();
  }
  function readHash() {
    if (location.hash.startsWith('#code=')) {
      try {
        const encoded = location.hash.slice(6);
        if (encoded.length > 9000) throw Error();
        const source = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
        if (!validSource(source)) throw Error();
        setChallenge(null); loadCode(source, 'shared-expression.lisp', false); toast('Shared code loaded. Review it, then press Run.');
      } catch { toast('That share link is invalid or too long.'); }
    } else if (location.hash) showView(location.hash.slice(1));
  }
  window.addEventListener('hashchange', readHash);
  async function loadCatalog() {
    try {
      catalog = await api('/api/catalog'); renderExamples(); renderLessons(); renderChallenges();
      $('primitive-list').replaceChildren(...catalog.primitives.map(x => node('code', '', x)));
    } catch (error) {
      empty($('examples-list'), error.message);
      $('examples-list').append(button('Try again', loadCatalog));
      for (const id of ['lessons-list', 'challenges-list', 'primitive-list']) empty($(id), 'Could not load the language catalog. Retry from the playground.');
      toast(error.message);
    }
  }
  syncEditor(); renderHistory(); renderSnippets(); readHash(); loadCatalog();
})();

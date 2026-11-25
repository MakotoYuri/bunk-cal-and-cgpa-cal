/* ============================================
   BUNK CALCULATOR — App Logic
   Fast, persistent, offline-ready client logic
   ============================================ */
document.addEventListener('DOMContentLoaded', () => {
  const APP_VERSION = '2.0.0';
  const $ = id => document.getElementById(id);
  const $$ = sel => document.querySelectorAll(sel);
  const html = document.documentElement;
  const isMobile = () => window.matchMedia('(max-width: 600px)').matches;

  const THEME_COLORS = {
    default: '#6366f1',
    blue: '#2563eb',
    red: '#e11d48',
    green: '#059669'
  };

  // --- Safe localStorage helpers ---
  const storage = {
    get(key, fallback = null) {
      try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
    },
    set(key, val) {
      try { localStorage.setItem(key, val); } catch {}
    },
    getJSON(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
      } catch {
        return fallback;
      }
    },
    setJSON(key, val) {
      try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
    }
  };

  // --- Toast helper ---
  const toast = (() => {
    const el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
    let timer;
    return msg => {
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(timer);
      timer = setTimeout(() => el.classList.remove('show'), 2400);
    };
  })();

  // --- Copy helper ---
  async function copyText(text, successMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      toast(successMsg);
    } catch {
      toast('Could not copy to clipboard');
    }
  }

  // ========================
  //  1. ROUTING
  // ========================
  const headerTitle = $('header-title');
  const headerSub = $('header-subtitle');
  const pages = $$('.page');
  const navLinks = $$('.nav-link');

  const routeMeta = {
    '#home':  ['Attendance Calculator', 'Know your bunk budget'],
    '#cgpa':  ['SGPA & CGPA', 'Track your academic score'],
    '#about': ['About App', 'Formulas, features & offline info']
  };

  function route(shouldScroll = false) {
    const rawHash = location.hash || '#home';
    const hash = routeMeta[rawHash] ? rawHash : '#home';
    const targetPage = $(`page-${hash.substring(1)}`);

    pages.forEach(p => p.classList.remove('active'));
    navLinks.forEach(l => {
      const isMatch = l.getAttribute('href') === hash;
      l.classList.toggle('active', isMatch);
      if (isMatch) l.setAttribute('aria-current', 'page');
      else l.removeAttribute('aria-current');
    });

    if (targetPage) targetPage.classList.add('active');
    const [title, sub] = routeMeta[hash];
    headerTitle.textContent = title;
    headerSub.textContent = sub;

    if (shouldScroll && window.scrollY > 120) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  window.addEventListener('hashchange', () => route(true));
  route(false);

  // ========================
  //  2. THEME & APPEARANCE
  // ========================
  const moonPath = '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>';
  const sunPath = '<circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>';
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  const themeSelect = $('theme-selector');
  const themeIcon = $('theme-icon');

  function syncThemeUI() {
    const isDark = html.getAttribute('data-theme') === 'dark';
    const color = html.getAttribute('data-color') || 'default';
    themeIcon.innerHTML = isDark ? sunPath : moonPath;
    themeSelect.value = color;
    if (themeMeta) {
      themeMeta.setAttribute('content', isDark ? '#0b0d17' : (THEME_COLORS[color] || THEME_COLORS.default));
    }
  }

  syncThemeUI();

  $('theme-toggle').addEventListener('click', () => {
    const isDark = html.getAttribute('data-theme') === 'dark';
    const next = isDark ? 'light' : 'dark';
    html.setAttribute('data-theme', next);
    storage.set('theme', next);
    syncThemeUI();
    toast(isDark ? 'Light mode enabled' : 'Dark mode enabled');
  });

  themeSelect.addEventListener('change', e => {
    const color = e.target.value;
    html.setAttribute('data-color', color);
    storage.set('color', color);
    syncThemeUI();
  });

  // ========================
  //  3. PWA INSTALL PROMPT
  // ========================
  let deferredPrompt = null;
  const installBtn = $('install-btn');

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    installBtn.classList.remove('hidden');
  });

  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.classList.add('hidden');
    if (outcome === 'accepted') toast('App installed!');
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installBtn.classList.add('hidden');
  });

  // ========================
  //  4. ATTENDANCE CALCULATOR
  // ========================
  const heldInput = $('classes-held');
  const attInput = $('classes-attended');
  const customWrap = $('custom-target-wrap');
  const customInput = $('custom-target-input');
  const targetBadge = $('target-badge');
  const attError = $('att-error');
  const attResults = $('results-container');
  const attPercent = $('current-percentage');
  const attFraction = $('att-fraction');
  const attStatusBadge = $('att-status-badge');
  const attProgressFill = $('att-progress-fill');
  const attTargetMarker = $('att-target-marker');
  const attMarkerLabel = $('att-marker-label');
  const reqMsg = $('required-classes-msg');
  const bunkMsg = $('bunkable-classes-msg');
  const nextPreview = $('next-class-preview');

  const savedAtt = storage.getJSON('att_state', {
    target: 75,
    isCustom: false,
    held: '',
    attended: ''
  });

  let attTarget = Number(savedAtt.target) || 75;
  let isCustomTarget = Boolean(savedAtt.isCustom);

  function saveAttState() {
    storage.setJSON('att_state', {
      target: attTarget,
      isCustom: isCustomTarget,
      held: heldInput.value,
      attended: attInput.value
    });
  }

  function setTargetChipsUI() {
    const chips = $$('#target-chips .chip');
    chips.forEach(chip => {
      const val = chip.dataset.target;
      const active = isCustomTarget ? val === 'custom' : Number(val) === attTarget;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-checked', String(active));
    });
    customWrap.classList.toggle('hidden', !isCustomTarget);
    targetBadge.textContent = `${attTarget}%`;
    attTargetMarker.style.left = `${Math.min(100, Math.max(0, attTarget))}%`;
    attMarkerLabel.textContent = `${attTarget}%`;
  }

  function setAttError(msg) {
    if (!msg) {
      attError.textContent = '';
      attError.classList.add('hidden');
    } else {
      attError.textContent = msg;
      attError.classList.remove('hidden');
    }
  }

  function computeAttendance(showValidation = false) {
    const rawH = heldInput.value.trim();
    const rawA = attInput.value.trim();

    if (rawH === '' || rawA === '') {
      setAttError(showValidation ? 'Please enter both total classes held and classes attended.' : '');
      if (rawH === '' && rawA === '') attResults.classList.add('hidden');
      return false;
    }

    const H = Number(rawH);
    const A = Number(rawA);

    if (!Number.isFinite(H) || !Number.isFinite(A) || H <= 0 || A < 0 || !Number.isInteger(H) || !Number.isInteger(A)) {
      setAttError('Enter whole numbers: total classes must be at least 1 and attended 0 or more.');
      attResults.classList.add('hidden');
      return false;
    }

    if (A > H) {
      setAttError('Classes attended cannot be greater than total classes held.');
      attResults.classList.add('hidden');
      return false;
    }

    setAttError('');

    const T = attTarget;
    const pct = (A / H) * 100;
    const metTarget = 100 * A >= T * H;

    attPercent.textContent = `${pct.toFixed(2)}%`;
    attFraction.textContent = `${A} / ${H} classes attended`;
    attResults.classList.remove('hidden');

    // Progress bar & status badge
    const clampedPct = Math.min(100, Math.max(0, pct));
    attProgressFill.style.width = `${clampedPct}%`;
    attProgressFill.classList.remove('safe', 'warn', 'danger');
    attStatusBadge.classList.remove('safe', 'warn', 'danger');
    reqMsg.classList.remove('success', 'danger');

    if (metTarget) {
      const bunk = Math.floor((100 * A - T * H) / T);
      reqMsg.textContent = `Target ${T}% achieved!`;
      reqMsg.classList.add('success');

      if (bunk > 0) {
        attProgressFill.classList.add('safe');
        attStatusBadge.classList.add('safe');
        attStatusBadge.textContent = `Safe (+${bunk})`;
        bunkMsg.textContent = `You can safely bunk ${bunk} more class${bunk > 1 ? 'es' : ''}.`;
        bunkMsg.style.display = 'block';
      } else {
        attProgressFill.classList.add('warn');
        attStatusBadge.classList.add('warn');
        attStatusBadge.textContent = 'On Edge (0 bunks)';
        bunkMsg.textContent = 'Right on target — missing the next class drops you below ' + T + '%.';
        bunkMsg.style.display = 'block';
      }
    } else {
      attProgressFill.classList.add('danger');
      attStatusBadge.classList.add('danger');
      attStatusBadge.textContent = 'Below Target';
      reqMsg.classList.add('danger');
      bunkMsg.style.display = 'none';

      if (T >= 100) {
        reqMsg.textContent = '100% attendance cannot be recovered once a class has been missed.';
      } else {
        const req = Math.ceil((T * H - 100 * A) / (100 - T));
        reqMsg.textContent = `Attend ${req} consecutive class${req > 1 ? 'es' : ''} to reach ${T}%.`;
      }
    }

    const nextAttendPct = ((A + 1) / (H + 1)) * 100;
    const nextBunkPct = (A / (H + 1)) * 100;
    nextPreview.textContent = `Next class: Attend → ${nextAttendPct.toFixed(2)}%  |  Bunk → ${nextBunkPct.toFixed(2)}%`;

    saveAttState();
    return true;
  }

  // Restore saved attendance inputs
  if (savedAtt.held !== '') heldInput.value = savedAtt.held;
  if (savedAtt.attended !== '') attInput.value = savedAtt.attended;
  if (isCustomTarget) customInput.value = attTarget;
  setTargetChipsUI();
  if (heldInput.value && attInput.value) computeAttendance(false);

  // Target chip events
  $$('#target-chips .chip').forEach(chip => {
    chip.addEventListener('click', e => {
      const val = e.currentTarget.dataset.target;
      if (val === 'custom') {
        isCustomTarget = true;
        customInput.value = attTarget;
        setTargetChipsUI();
        customInput.focus();
      } else {
        isCustomTarget = false;
        attTarget = Number(val);
        setTargetChipsUI();
        saveAttState();
        if (heldInput.value && attInput.value) computeAttendance(false);
      }
    });
  });

  customInput.addEventListener('input', () => {
    const v = Number(customInput.value);
    if (Number.isInteger(v) && v >= 1 && v <= 100) {
      attTarget = v;
      targetBadge.textContent = `${attTarget}%`;
      attTargetMarker.style.left = `${attTarget}%`;
      attMarkerLabel.textContent = `${attTarget}%`;
      saveAttState();
      if (heldInput.value && attInput.value) computeAttendance(false);
    }
  });

  customInput.addEventListener('blur', () => {
    const v = Number(customInput.value);
    if (!Number.isInteger(v) || v < 1 || v > 100) {
      customInput.value = attTarget;
    }
  });

  // Live input recalculation & Enter key (dismiss virtual keyboard on mobile)
  [heldInput, attInput].forEach(el => {
    el.addEventListener('input', () => computeAttendance(false));
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        el.blur();
        if (computeAttendance(true) && isMobile()) {
          attResults.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
    });
  });

  // Stepper buttons (- / +)
  $$('.stepper-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = $(btn.dataset.for);
      const delta = Number(btn.dataset.step);
      const min = Number(input.min || 0);
      const current = input.value === '' ? 0 : Number(input.value);
      const next = Math.max(min, Math.round(current + delta));
      input.value = next;
      computeAttendance(false);
    });
  });

  $('calc-btn').addEventListener('click', () => {
    if (document.activeElement && document.activeElement.tagName === 'INPUT') {
      document.activeElement.blur();
    }
    if (computeAttendance(true) && isMobile()) {
      attResults.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });

  $('sim-attend-btn').addEventListener('click', () => {
    const H = Number(heldInput.value || 0);
    const A = Number(attInput.value || 0);
    if (H < 0 || A < 0 || A > H) return;
    heldInput.value = H + 1;
    attInput.value = A + 1;
    computeAttendance(true);
  });

  $('sim-bunk-btn').addEventListener('click', () => {
    const H = Number(heldInput.value || 0);
    const A = Number(attInput.value || 0);
    if (H < 0 || A < 0 || A > H) return;
    heldInput.value = H + 1;
    attInput.value = A;
    computeAttendance(true);
  });

  $('reset-att-btn').addEventListener('click', () => {
    heldInput.value = '';
    attInput.value = '';
    isCustomTarget = false;
    attTarget = 75;
    setTargetChipsUI();
    setAttError('');
    attResults.classList.add('hidden');
    saveAttState();
    toast('Attendance cleared');
  });

  $('copy-att-btn').addEventListener('click', () => {
    if (attResults.classList.contains('hidden')) return;
    const summary = `Attendance: ${attPercent.textContent} (${attFraction.textContent}) | Target: ${attTarget}% — ${reqMsg.textContent}${bunkMsg.style.display !== 'none' ? ' ' + bunkMsg.textContent : ''}`;
    copyText(summary, 'Attendance summary copied!');
  });

  // ========================
  //  5. SGPA / CGPA CALCULATOR
  // ========================
  const semList = $('semester-list');
  const cgpaError = $('cgpa-error');
  const cgpaResults = $('cgpa-results');
  const finalCgpaEl = $('final-cgpa');
  const finalPctEl = $('final-percentage');
  const cgpaMetaEl = $('cgpa-meta');
  const cgpaProgressFill = $('cgpa-progress-fill');

  const savedCgpa = storage.getJSON('cgpa_state', {
    mode: 'simple',
    formula: '10',
    semesters: [{ sgpa: '', credits: '20' }]
  });

  let cgpaMode = savedCgpa.mode === 'weighted' ? 'weighted' : 'simple';
  let cgpaFormula = ['10', '9.5', 'vtu'].includes(savedCgpa.formula) ? savedCgpa.formula : '10';
  let semesters = Array.isArray(savedCgpa.semesters) && savedCgpa.semesters.length
    ? savedCgpa.semesters.map(s => ({ sgpa: s.sgpa ?? '', credits: s.credits ?? '20' }))
    : [{ sgpa: '', credits: '20' }];

  function saveCgpaState() {
    storage.setJSON('cgpa_state', { mode: cgpaMode, formula: cgpaFormula, semesters });
  }

  function setCgpaError(msg) {
    if (!msg) {
      cgpaError.textContent = '';
      cgpaError.classList.add('hidden');
    } else {
      cgpaError.textContent = msg;
      cgpaError.classList.remove('hidden');
    }
  }

  function convertCgpaToPercent(cgpa) {
    if (cgpaFormula === '9.5') return cgpa * 9.5;
    if (cgpaFormula === 'vtu') return Math.max(0, (cgpa - 0.75) * 10);
    return cgpa * 10;
  }

  function syncSegmentedButtons() {
    $$('[data-cgpa-mode]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.cgpaMode === cgpaMode);
    });
    $$('[data-formula]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.formula === cgpaFormula);
    });
  }

  function renderSemesters() {
    const frag = document.createDocumentFragment();
    semesters.forEach((sem, idx) => {
      const n = idx + 1;
      const group = document.createElement('div');
      group.className = 'input-group';

      const label = document.createElement('label');
      label.setAttribute('for', `sgpa-${n}`);
      label.textContent = cgpaMode === 'weighted'
        ? `Semester ${n} — SGPA & Credits`
        : `Semester ${n} SGPA`;

      const row = document.createElement('div');
      row.className = 'sem-row';

      const sgpaInput = document.createElement('input');
      sgpaInput.type = 'number';
      sgpaInput.id = `sgpa-${n}`;
      sgpaInput.className = 'input-plain sgpa-input';
      sgpaInput.min = '0';
      sgpaInput.max = '10';
      sgpaInput.step = '0.01';
      sgpaInput.inputMode = 'decimal';
      sgpaInput.placeholder = 'SGPA (e.g. 8.5)';
      sgpaInput.value = sem.sgpa;
      sgpaInput.addEventListener('input', e => {
        semesters[idx].sgpa = e.target.value;
        saveCgpaState();
        computeCgpa(false);
      });
      sgpaInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') submitCgpa(sgpaInput);
      });
      row.appendChild(sgpaInput);

      if (cgpaMode === 'weighted') {
        const credInput = document.createElement('input');
        credInput.type = 'number';
        credInput.id = `credits-${n}`;
        credInput.className = 'input-plain credits-input';
        credInput.min = '1';
        credInput.max = '60';
        credInput.step = '0.5';
        credInput.inputMode = 'decimal';
        credInput.placeholder = 'Credits';
        credInput.setAttribute('aria-label', `Semester ${n} credits`);
        credInput.value = sem.credits;
        credInput.addEventListener('input', e => {
          semesters[idx].credits = e.target.value;
          saveCgpaState();
          computeCgpa(false);
        });
        credInput.addEventListener('keydown', e => {
          if (e.key === 'Enter') submitCgpa(credInput);
        });
        row.appendChild(credInput);
      }

      if (semesters.length > 1) {
        const rmBtn = document.createElement('button');
        rmBtn.type = 'button';
        rmBtn.className = 'icon-btn remove-sem-btn';
        rmBtn.setAttribute('aria-label', `Remove Semester ${n}`);
        rmBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M18 6L6 18M6 6l12 12"></path></svg>';
        rmBtn.addEventListener('click', () => {
          semesters.splice(idx, 1);
          saveCgpaState();
          renderSemesters();
          computeCgpa(false);
        });
        row.appendChild(rmBtn);
      } else {
        const spacer = document.createElement('div');
        spacer.className = 'sem-spacer';
        row.appendChild(spacer);
      }

      group.appendChild(label);
      group.appendChild(row);
      frag.appendChild(group);
    });

    semList.innerHTML = '';
    semList.appendChild(frag);
  }

  function computeCgpa(showValidation = false) {
    const anyEmpty = semesters.some(s => String(s.sgpa).trim() === '');
    if (anyEmpty) {
      setCgpaError(showValidation ? 'Please enter SGPA for all semesters (or remove empty rows).' : '');
      if (!showValidation) cgpaResults.classList.add('hidden');
      return false;
    }

    let weightedSum = 0;
    let totalWeight = 0;

    for (let i = 0; i < semesters.length; i++) {
      const sgpa = Number(semesters[i].sgpa);
      if (!Number.isFinite(sgpa) || sgpa < 0 || sgpa > 10) {
        setCgpaError(`Semester ${i + 1}: SGPA must be between 0 and 10.`);
        cgpaResults.classList.add('hidden');
        return false;
      }

      if (cgpaMode === 'weighted') {
        const credits = Number(semesters[i].credits);
        if (!Number.isFinite(credits) || credits <= 0) {
          setCgpaError(`Semester ${i + 1}: Credits must be greater than 0.`);
          cgpaResults.classList.add('hidden');
          return false;
        }
        weightedSum += sgpa * credits;
        totalWeight += credits;
      } else {
        weightedSum += sgpa;
        totalWeight += 1;
      }
    }

    setCgpaError('');
    const cgpa = weightedSum / totalWeight;
    const pct = convertCgpaToPercent(cgpa);

    finalCgpaEl.textContent = cgpa.toFixed(2);
    finalPctEl.textContent = `${pct.toFixed(2)}%`;
    cgpaMetaEl.textContent = cgpaMode === 'weighted'
      ? `${semesters.length} semester${semesters.length > 1 ? 's' : ''} • ${totalWeight} credits`
      : `${semesters.length} semester${semesters.length > 1 ? 's' : ''} • / 10.0 scale`;

    cgpaProgressFill.style.width = `${Math.min(100, Math.max(0, cgpa * 10))}%`;
    cgpaProgressFill.classList.remove('safe', 'warn', 'danger');
    cgpaProgressFill.classList.add(cgpa >= 7.5 ? 'safe' : cgpa >= 5.5 ? 'warn' : 'danger');

    cgpaResults.classList.remove('hidden');
    return true;
  }

  $$('[data-cgpa-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      cgpaMode = btn.dataset.cgpaMode;
      syncSegmentedButtons();
      saveCgpaState();
      renderSemesters();
      computeCgpa(false);
    });
  });

  $$('[data-formula]').forEach(btn => {
    btn.addEventListener('click', () => {
      cgpaFormula = btn.dataset.formula;
      syncSegmentedButtons();
      saveCgpaState();
      computeCgpa(false);
    });
  });

  $('add-sem-btn').addEventListener('click', () => {
    const lastCredits = semesters[semesters.length - 1]?.credits || '20';
    semesters.push({ sgpa: '', credits: lastCredits });
    saveCgpaState();
    renderSemesters();
    cgpaResults.classList.add('hidden');
    const newest = $(`sgpa-${semesters.length}`);
    if (newest) newest.focus();
  });

  $('reset-cgpa-btn').addEventListener('click', () => {
    semesters = [{ sgpa: '', credits: '20' }];
    saveCgpaState();
    renderSemesters();
    setCgpaError('');
    cgpaResults.classList.add('hidden');
    toast('CGPA calculator cleared');
  });

  function submitCgpa(activeEl) {
    if (activeEl && typeof activeEl.blur === 'function') activeEl.blur();
    if (computeCgpa(true) && isMobile()) {
      cgpaResults.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  $('calc-cgpa-btn').addEventListener('click', () => {
    submitCgpa(document.activeElement && document.activeElement.tagName === 'INPUT' ? document.activeElement : null);
  });

  $('copy-cgpa-btn').addEventListener('click', () => {
    if (cgpaResults.classList.contains('hidden')) return;
    const summary = `CGPA: ${finalCgpaEl.textContent} (${cgpaMetaEl.textContent}) | Percentage: ${finalPctEl.textContent}`;
    copyText(summary, 'CGPA result copied!');
  });

  syncSegmentedButtons();
  renderSemesters();
  computeCgpa(false);

  // ========================
  //  6. SERVICE WORKER
  // ========================
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('service-worker.js').catch(() => {});
  }

  html.dataset.appVersion = APP_VERSION;
});

/* ===================================================================
   TRAP SIMULATOR - landing page logic
   - reveal-on-scroll
   - patch notes: fetch + render (paginated), search, type filter
   Bezpieczeństwo: opisy z patchnotes.json renderujemy przez textContent
   (NIGDY innerHTML z surowych danych) - chroni przed XSS i łamaniem HTML.
   =================================================================== */
(function () {
  'use strict';

  /* ---------- rok w stopce ---------- */
  var yearEl = document.getElementById('year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  /* ---------- reveal-on-scroll ---------- */
  (function initReveal() {
    var els = document.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window)) {
      els.forEach(function (el) { el.classList.add('in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
    els.forEach(function (el) { io.observe(el); });
  })();

  /* ===================================================================
     PATCH NOTES
     =================================================================== */
  var PAGE_SIZE = 15;

  var listEl = document.getElementById('pnList');
  var loadingEl = document.getElementById('pnLoading');   /* podmieniane przy zmianie jezyka (U6) */
  var moreBtn = document.getElementById('pnMore');
  var metaEl = document.getElementById('pnMeta');
  var searchEl = document.getElementById('pnSearch');
  var filtersEl = document.getElementById('pnFilters');

  // Czytelne polskie etykiety dla typów (klucz = surowa wartość item.t / kategorii)
  var TYPE_LABELS = {
    fix: 'Poprawka', bugfix: 'Poprawka', critical: 'Krytyczne',
    feature: 'Nowość', 'new': 'Nowość', add: 'Dodane',
    balance: 'Balans', balans: 'Balans', rebalance: 'Balans',
    content: 'Treść',
    ux: 'UX', ui: 'Interfejs', visual: 'Wizualne', polish: 'Szlif',
    system: 'System', refactor: 'Pod maską', optimization: 'Optymalizacja',
    gameplay: 'Rozgrywka', change: 'Zmiana', audit: 'Audyt', info: 'Info'
  };

  // Beta-testerzy - subtelny podpis
  var BETA_TESTERS = { Vegan: true, Amper: true };

  var ALL = [];          // wszystkie wpisy (z patchnotes.json)
  var FILTERED = [];     // po filtrach
  var shown = 0;         // ile aktualnie wyrenderowanych
  var activeFilter = ''; // '' = wszystkie
  var query = '';

  function labelFor(t) {
    if (!t) return 'Zmiana';
    var key = String(t).toLowerCase();
    return TYPE_LABELS[key] || (key.charAt(0).toUpperCase() + key.slice(1));
  }
  function tagClass(t) {
    var key = String(t || '').toLowerCase().replace(/[^a-z]/g, '');
    return 'tag tag-' + key;
  }

  /* ---------- budowa pojedynczego wpisu (bez innerHTML z danych) ---------- */
  function buildEntry(entry) {
    var art = document.createElement('article');
    art.className = 'pn-entry';

    var head = document.createElement('div');
    head.className = 'pn-entry-head';

    var ver = document.createElement('span');
    ver.className = 'pn-ver';
    ver.textContent = entry.ver || '-';
    head.appendChild(ver);

    if (entry.date) {
      var date = document.createElement('span');
      date.className = 'pn-date';
      date.textContent = entry.date;
      head.appendChild(date);
    }

    if (entry.reporter) {
      var rep = document.createElement('span');
      rep.className = 'pn-reporter';
      /* Zgloszenie #8c (2026-10-02): podpis z imieniem nie ma klucza w slowniku i18n-site.js,
         wiec jezyk wybieramy tutaj (przy zmianie jezyka lista renderuje sie od nowa). */
      var _repEn = !!(window.siteIsEn && window.siteIsEn());
      rep.textContent = BETA_TESTERS[entry.reporter]
        ? (_repEn ? 'reported by a beta tester' : 'zgłoszone przez beta-testera')
        : ((_repEn ? 'reported by ' : 'zgłoszone przez ') + entry.reporter);
      head.appendChild(rep);
    }

    art.appendChild(head);

    if (entry.title) {
      var title = document.createElement('h3');
      title.className = 'pn-title';
      title.textContent = entry.title;
      art.appendChild(title);
    }

    var items = Array.isArray(entry.items) ? entry.items : [];
    if (items.length) {
      var ul = document.createElement('ul');
      ul.className = 'pn-items';
      items.forEach(function (it) {
        if (!it) return;
        var li = document.createElement('li');
        li.className = 'pn-item';

        var tag = document.createElement('span');
        tag.className = tagClass(it.t);
        tag.textContent = labelFor(it.t);
        li.appendChild(tag);

        var p = document.createElement('p');
        p.textContent = it.d != null ? String(it.d) : '';
        li.appendChild(p);

        ul.appendChild(li);
      });
      art.appendChild(ul);
    }

    return art;
  }

  /* ---------- filtrowanie ---------- */
  function entryMatches(entry) {
    // filtr po rodzaju zmiany: wpis pasuje, jeśli jakikolwiek item ma typ o tej nazwie
    // (jedna nazwa obejmuje kilka typów z danych, np. „Poprawka” = fix i bugfix)
    if (activeFilter) {
      var has = (entry.items || []).some(function (it) {
        return it && labelFor(it.t) === activeFilter;
      });
      if (!has) return false;
    }
    // wyszukiwarka tekstowa
    if (query) {
      var hay = entry._search || '';
      if (hay.indexOf(query) === -1) return false;
    }
    return true;
  }

  function applyFilters() {
    FILTERED = ALL.filter(entryMatches);
    shown = 0;
    listEl.innerHTML = '';
    renderNextPage();
    updateMeta();
  }

  function renderNextPage() {
    var frag = document.createDocumentFragment();
    var end = Math.min(shown + PAGE_SIZE, FILTERED.length);
    for (var i = shown; i < end; i++) {
      frag.appendChild(buildEntry(FILTERED[i]));
    }
    listEl.appendChild(frag);
    shown = end;

    if (FILTERED.length === 0) {
      var empty = document.createElement('p');
      empty.className = 'pn-empty';
      empty.textContent = 'Brak wpisów pasujących do wybranych filtrów.';
      listEl.appendChild(empty);
    }
    moreBtn.hidden = shown >= FILTERED.length;
  }

  /* Zgloszenie #8c (2026-10-02): licznik sklejany z liczb nie ma klucza w slowniku i18n-site.js, wiec po
     przelaczeniu strony na EN zostawal po polsku. Zdanie budujemy od razu w jezyku strony. */
  function updateMeta() {
    var total = ALL.length;
    var f = FILTERED.length;
    // napis z liczbami skladany w calosci w jezyku strony - slownik strony tlumaczy cale napisy,
    // a sklejony „Wyświetlono 15 z 1495 aktualizacji.” nie pasowal do zadnego klucza i zostawal po polsku
    var en = window.siteLang === 'en';
    if (activeFilter || query) {
      metaEl.textContent = en
        ? 'Showing ' + Math.min(shown, f) + ' of ' + f + ' matching entries (out of ' + total + ' total).'
        : 'Wyświetlono ' + Math.min(shown, f) + ' z ' + f + ' pasujących wpisów (na ' + total + ' łącznie).';
    } else {
      metaEl.textContent = en
        ? 'Showing ' + Math.min(shown, f) + ' of ' + total + ' updates.'
        : 'Wyświetlono ' + Math.min(shown, f) + ' z ' + total + ' aktualizacji.';
    }
  }

  /* ---------- chipy filtrów ---------- */
  function buildFilters() {
    // przy ponownym wczytaniu listy (zmiana jezyka) chipy budujemy od nowa - wczesniej doklejaly sie drugi raz
    while (filtersEl.firstChild) filtersEl.removeChild(filtersEl.firstChild);
    // policz rodzaje zmian (nazwy z TYPE_LABELS) w danych, posortuj po częstości - jeden chip na nazwę,
    // a nie na surowy typ (fix i bugfix to jedna „Poprawka”, feature i new jedna „Nowość”)
    var counts = {};
    ALL.forEach(function (e) {
      (e.items || []).forEach(function (it) {
        if (it && it.t) {
          var k = labelFor(it.t);
          counts[k] = (counts[k] || 0) + 1;
        }
      });
    });
    var types = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });

    function makeChip(value, text) {
      var b = document.createElement('button');
      b.className = 'chip';
      b.type = 'button';
      b.textContent = text;
      b.setAttribute('aria-pressed', value === activeFilter ? 'true' : 'false');
      b.addEventListener('click', function () {
        activeFilter = (activeFilter === value) ? '' : value;
        Array.prototype.forEach.call(filtersEl.children, function (c) {
          c.setAttribute('aria-pressed', c === b && activeFilter === value ? 'true' : 'false');
        });
        // re-sync "Wszystkie"
        if (allChip) allChip.setAttribute('aria-pressed', activeFilter === '' ? 'true' : 'false');
        applyFilters();
      });
      return b;
    }

    /* Zgloszenie #8c (2026-10-02): zmiana jezyka wczytuje historie od nowa (sitelangchange), a chipy
       byly dokladane do starych - po kazdym przelaczeniu dwa razy wiecej. Budujemy od zera. */
    filtersEl.innerHTML = '';
    var allChip = makeChip('', 'Wszystkie');
    allChip.setAttribute('aria-pressed', activeFilter === '' ? 'true' : 'false');
    filtersEl.appendChild(allChip);

    types.forEach(function (t) {
      filtersEl.appendChild(makeChip(t, t));
    });
  }

  /* ---------- wyszukiwarka (debounce) ---------- */
  function initSearch() {
    var timer = null;
    searchEl.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () {
        query = searchEl.value.trim().toLowerCase();
        applyFilters();
      }, 180);
    });
  }

  /* ---------- przygotowanie indeksu wyszukiwania ---------- */
  function prepare(data) {
    ALL = data.map(function (e) {
      var parts = [e.ver, e.date, e.title, e.reporter];
      (e.items || []).forEach(function (it) { if (it) { parts.push(it.t); parts.push(it.d); } });
      e._search = parts.filter(Boolean).join(' ').toLowerCase();
      return e;
    });
  }

  /* ---------- start ---------- */
  /* Zgloszenie #8c (2026-10-02): licznik rosnie razem z lista (po "Pokaz wiecej" stal na 15). */
  moreBtn.addEventListener('click', function () { renderNextPage(); updateMeta(); });

  /* PDF v2.3.140 U6: po przelaczeniu strony na angielski historia aktualizacji tez ma byc
     po angielsku - plik z tlumaczeniami powstaje przy generowaniu strony z tego samego
     slownika, ktorego uzywa gra, wiec nigdy sie nie rozjedzie z trescia wpisow. */
  function _pnFile() { return (window.siteLang === 'en') ? 'patchnotes-en.json' : 'patchnotes.json'; }
  document.addEventListener('sitelangchange', function () {
    if (!listEl) return;
    listEl.innerHTML = '';
    var wait = document.createElement('p');
    wait.className = 'pn-loading';
    wait.textContent = (window.siteLang === 'en') ? 'Loading updates…' : 'Wczytywanie aktualizacji…';
    listEl.appendChild(wait);
    loadingEl = wait;
    _loadPatchNotes();
  });

  function _loadPatchNotes() {
  fetch(_pnFile(), { cache: 'no-cache' })
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      if (!Array.isArray(data)) throw new Error('Nieprawidłowy format danych');
      if (loadingEl) loadingEl.remove();
      prepare(data);
      // Dynamiczny badge wersji - zawsze najnowszy wpis (nigdy się nie zestarzeje).
      var _topVer = (data[0] && data[0].ver) ? data[0].ver : null;
      if (_topVer) { var _vb = document.querySelectorAll('.badge-ver'); for (var _i = 0; _i < _vb.length; _i++) _vb[_i].textContent = _topVer; }
      // Licznik aktualizacji w pasku statystyk - zaokrąglony w dół do setki (np. 1372 → "1300+"),
      // liczba pobierana z danych, więc nigdy się nie zestarzeje.
      var _su = document.getElementById('statUpdates');
      if (_su && data.length) {
        _su.setAttribute('data-count', String(Math.max(100, Math.floor(data.length / 100) * 100)));
        _su.removeAttribute('data-defer');
        _su.__done = false;
        _su.textContent = '0';
        if (window.__observeStat) window.__observeStat(_su); // teraz animuj do realnej liczby
      }
      buildFilters();
      if (!searchEl.__inited) { initSearch(); searchEl.__inited = true; }
      applyFilters();
    })
    .catch(function (err) {
      if (loadingEl) loadingEl.remove();
      var box = document.createElement('div');
      box.className = 'pn-error';

      var h = document.createElement('strong');
      h.textContent = 'Nie udało się wczytać listy aktualizacji.';
      box.appendChild(h);

      var p = document.createElement('p');
      // Najczęstsza przyczyna: otwarcie przez file:// blokuje fetch().
      var isFile = location.protocol === 'file:';
      p.textContent = isFile
        ? 'Strona została otwarta bezpośrednio z dysku, więc przeglądarka blokuje wczytanie danych. Uruchom ją przez serwer lub hosting.'
        : 'Spróbuj odświeżyć stronę za chwilę.';
      box.appendChild(p);

      if (isFile) {
        var tip = document.createElement('p');
        tip.style.marginTop = '.6rem';
        tip.appendChild(document.createTextNode('Szybki sposób (w folderze website): '));
        var code = document.createElement('code');
        code.textContent = 'npx --yes serve';
        tip.appendChild(code);
        tip.appendChild(document.createTextNode(' lub '));
        var code2 = document.createElement('code');
        code2.textContent = 'python -m http.server';
        tip.appendChild(code2);
        box.appendChild(tip);
      }

      // debug w konsoli, nie dla użytkownika
      if (window.console) console.warn('patchnotes load error:', err);

      listEl.appendChild(box);
      moreBtn.hidden = true;
      metaEl.textContent = '';
    });
  }
  _loadPatchNotes();
})();

/* ===================== LIGHTBOX ZRZUTOW ===================== */
(function () {
  var imgs = [
    { src: 'screeny/01-mieszkanie.png', cap: 'Mieszkanie - wnętrze traphouse' },
    { src: 'screeny/02-studio.png',     cap: 'Studio nagrań - mikser i produkcja' },
    { src: 'screeny/03-kasyno.png',     cap: 'Kasyno - piętro high-roller' },
    { src: 'screeny/04-park.png',       cap: 'Park miejski - życie ulicy' },
    { src: 'screeny/05-miasto.png',     cap: 'Miasto - sklepy i sala koncertowa' },
    { src: 'screeny/06-ulica.png',      cap: 'Ulica - usługi i kariera' },
    { src: 'screeny/07-marina.png',     cap: 'Marina Coast - nadmorska dzielnica: łodzie, jachty i imprezy na wodzie' }
  ];
  var lb = document.getElementById('lb');
  if (!lb) return;
  var lbImg = document.getElementById('lbImg'), lbCounter = document.getElementById('lbCounter');
  var cur = 0;
  function show(i) {
    cur = (i + imgs.length) % imgs.length;
    lbImg.style.backgroundImage = "url('" + imgs[cur].src + "')";
    lbImg.setAttribute('aria-label', imgs[cur].cap);
    lbCounter.textContent = (cur + 1) + ' / ' + imgs.length + ' - ' + imgs[cur].cap;
  }
  function open(i) { show(i); lb.hidden = false; lb.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden'; }
  function close() { lb.hidden = true; lb.setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; }
  document.querySelectorAll('.shot[data-i]').forEach(function (b) {
    b.addEventListener('click', function () { open(parseInt(b.getAttribute('data-i'), 10) || 0); });
  });
  document.getElementById('lbClose').addEventListener('click', close);
  document.getElementById('lbPrev').addEventListener('click', function () { show(cur - 1); });
  document.getElementById('lbNext').addEventListener('click', function () { show(cur + 1); });
  lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
  document.addEventListener('keydown', function (e) {
    if (lb.hidden) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowLeft') show(cur - 1);
    else if (e.key === 'ArrowRight') show(cur + 1);
  });
})();

/* ---------- v2.3.46: hero neon skyline (canvas) ---------- */
(function heroSkyline() {
  var cv = document.getElementById('hero-skyline');
  if (!cv || !cv.getContext) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var ctx = cv.getContext('2d'), raf = 0, t = 0, layers = [], stars = [], ember = [];
  var neon = ['#f1c40f', '#e91e8c', '#7ec8e3', '#9b59b6'], cols = ['#0a1430', '#0d1a3d', '#11224e'];
  function build() {
    cv.width = cv.offsetWidth || cv.parentElement.offsetWidth; cv.height = cv.offsetHeight || cv.parentElement.offsetHeight;
    layers = []; stars = []; ember = [];
    for (var L = 0; L < 3; L++) { var b = [], x = -60, maxH = cv.height * (0.18 + L * 0.12); while (x < cv.width + 90) { var w = 34 + Math.random() * 76, h = maxH * (0.45 + Math.random() * 0.75); b.push({ x: x, w: w, h: h, seed: Math.floor(Math.random() * 97) }); x += w + 6 + Math.random() * 16; } layers.push({ b: b, col: cols[L] }); }
    for (var i = 0; i < 60; i++) stars.push({ x: Math.random(), y: Math.random() * 0.6, s: Math.random() * 1.5 + 0.4, p: Math.random() * 6.28 });
    for (var j = 0; j < 26; j++) ember.push({ x: Math.random() * cv.width, y: Math.random() * cv.height, vy: -(0.2 + Math.random() * 0.7), r: Math.random() * 2 + 0.5, a: Math.random() });
  }
  build();
  function draw() {
    t++; var W = cv.width, H = cv.height, base = H, k, s, ly, bld, cx, cy, e;
    ctx.clearRect(0, 0, W, H);
    var g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(7,10,24,0)'); g.addColorStop(1, '#070a18'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (k = 0; k < stars.length; k++) { s = stars[k]; var tw = 0.5 + 0.5 * Math.sin(t * 0.016 + s.p); ctx.fillStyle = 'rgba(180,210,255,' + (0.1 + tw * 0.4) + ')'; ctx.fillRect(s.x * W, s.y * H, s.s, s.s); }
    for (var li = 0; li < layers.length; li++) { ly = layers[li]; for (var bi = 0; bi < ly.b.length; bi++) { bld = ly.b[bi]; ctx.fillStyle = ly.col; ctx.fillRect(bld.x, base - bld.h, bld.w, bld.h);
      var cc = Math.max(2, Math.floor(bld.w / 12)), rr = Math.max(3, Math.floor(bld.h / 16));
      for (cx = 0; cx < cc; cx++) for (cy = 0; cy < rr; cy++) { if (((cx * 7 + cy * 13 + bld.seed) % 5) === 0) { var tw2 = 0.5 + 0.5 * Math.sin(t * 0.013 + cx * 0.7 + cy * 1.3 + bld.x); ctx.fillStyle = neon[(cx + cy + bld.seed) % neon.length]; ctx.globalAlpha = 0.34 + tw2 * 0.42; ctx.fillRect(bld.x + 6 + cx * 12, base - bld.h + 8 + cy * 16, 4, 5); ctx.globalAlpha = 1; } } } }
    for (k = 0; k < ember.length; k++) { e = ember[k]; e.y += e.vy; e.a -= 0.003; if (e.y < 0 || e.a <= 0) { e.y = H + 5; e.x = Math.random() * W; e.a = 0.5 + Math.random() * 0.4; } ctx.fillStyle = 'rgba(241,196,15,' + (Math.max(0, e.a) * 0.5) + ')'; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, 6.283); ctx.fill(); }
    raf = requestAnimationFrame(draw);
  }
  draw();
  var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(build, 200); });
})();

/* Zwiastun = JEDEN plik gameplay-preview.webm z WBUDOWANĄ muzyką (obraz+dźwięk w jednym, sync wtopiony,
   realna długość → natywny loop). Sekcja: wyciszony teaser (loop). Klik → lightbox: ten sam plik odciszony.
   Zero oddzielnego audio / logiki sync / buforowania = brak desync u kogokolwiek, nawet na słabym necie. */
(function trailer() {
  var teaser = document.querySelector('.trailer-vid');
  if (teaser) { teaser.play && teaser.play().catch(function () {}); document.addEventListener('click', function () { if (teaser.paused) teaser.play().catch(function () {}); }, { once: true }); }
  var open = document.getElementById('trailerOpen'), vlb = document.getElementById('vlb');
  var vid = document.getElementById('vlbVideo'), closeBtn = document.getElementById('vlbClose');
  if (!open || !vlb || !vid) return;
  function openLb() {
    vlb.hidden = false; vlb.setAttribute('aria-hidden', 'false'); document.body.style.overflow = 'hidden';
    try { teaser && teaser.pause(); } catch (e) {}
    try { vid.currentTime = 0; } catch (e) {}
    vid.muted = false;            // odcisz - muzyka jest w pliku, więc sync jest perfekcyjny zawsze
    vid.play().catch(function () { vid.muted = true; vid.play().catch(function () {}); });
  }
  function closeLb() {
    vlb.hidden = true; vlb.setAttribute('aria-hidden', 'true'); document.body.style.overflow = '';
    try { vid.pause(); vid.muted = true; } catch (e) {}
    try { teaser && teaser.play(); } catch (e) {}
  }
  open.addEventListener('click', openLb);
  open.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLb(); } });
  closeBtn.addEventListener('click', closeLb);
  vlb.addEventListener('click', function (e) { if (e.target === vlb) closeLb(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !vlb.hidden) closeLb(); });
})();

/* ===================================================================
   v2.3.48 - efekty interaktywne (reflektor hero, count-up, tilt 3D)
   Wszystko wyłączane przy prefers-reduced-motion.
   =================================================================== */
(function interactive() {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---- Reflektor w hero podążający za kursorem ---- */
  (function heroSpotlight() {
    if (reduce) return;
    var hero = document.querySelector('.hero'), spot = document.getElementById('heroSpot');
    if (!hero || !spot) return;
    hero.addEventListener('pointermove', function (e) {
      var r = hero.getBoundingClientRect();
      spot.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%');
      spot.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
    });
  })();

  /* ---- Liczniki count-up (uruchamiane gdy wejdą w kadr) ---- */
  function animateCount(el) {
    if (el.__done) return; el.__done = true;
    var target = parseInt(el.getAttribute('data-count'), 10) || 0;
    var pre = el.getAttribute('data-prefix') || '', suf = el.getAttribute('data-suffix') || '';
    if (reduce || target === 0) { el.textContent = pre + target + suf; return; }
    var dur = 1100, start = null;
    function step(ts) {
      if (start === null) start = ts;
      var p = Math.min(1, (ts - start) / dur);
      var eased = 1 - Math.pow(1 - p, 3); // ease-out cubic
      el.textContent = pre + Math.round(target * eased) + suf;
      if (p < 1) requestAnimationFrame(step); else el.textContent = pre + target + suf;
    }
    requestAnimationFrame(step);
  }
  // Jeden obserwator; liczniki z [data-defer] (np. aktualizacje) startują dopiero gdy fetch
  // ustawi realną wartość - inaczej animowały się do 0 i blokowały na "0+".
  var statIO = null;
  function getIO() {
    if (statIO || !('IntersectionObserver' in window)) return statIO;
    statIO = new IntersectionObserver(function (ents) {
      ents.forEach(function (e) { if (e.isIntersecting) { animateCount(e.target); statIO.unobserve(e.target); } });
    }, { threshold: 0.4 });
    return statIO;
  }
  function observeStat(el) {
    if (!el) return;
    var io = getIO();
    if (!io) { animateCount(el); return; } // brak IO → od razu
    io.observe(el);
  }
  window.__observeStat = observeStat;
  window.__initStatCounters = function () {
    document.querySelectorAll('.stat-num[data-count]:not([data-defer])').forEach(observeStat);
  };
  window.__initStatCounters(); // statyczne (3/100/18); aktualizacje (deferred) doliczy fetch

  /* ---- Tilt 3D na kartach (funkcje, zrzuty, statystyki) ---- */
  (function tilt() {
    if (reduce) return;
    var els = document.querySelectorAll('.feat, .shot, .stat');
    els.forEach(function (el) {
      el.classList.add('tilt');
      el.addEventListener('pointermove', function (e) {
        if (e.pointerType === 'touch') return;
        var r = el.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5;
        var py = (e.clientY - r.top) / r.height - 0.5;
        var max = 7; // stopnie
        el.style.transform = 'perspective(720px) rotateX(' + (-py * max).toFixed(2) + 'deg) rotateY(' + (px * max).toFixed(2) + 'deg) translateY(-4px)';
      });
      el.addEventListener('pointerleave', function () { el.style.transform = ''; });
    });
  })();
})();

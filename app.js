/* =====================================================================
   مصاريف بيت الزقازيق — التطبيق
   البيانات كلها على التليفون. مفيش سيرفر ومفيش حساب.
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var VERSION = '1.0.0';
  var TRACK_URL = 'https://sayed-world.vercel.app/api/track';
  var APP_SLUG = 'zag-house';

  var DEFAULT_CATS = [
    { id: 'land', name: 'تمن الأرض', budget: null, order: 1, fixed: true },
    { id: 'permits', name: 'تراخيص', budget: null, order: 2, fixed: true },
    { id: 'materials', name: 'مواد بناء', budget: null, order: 3, fixed: true },
    { id: 'labor', name: 'عمال', budget: null, order: 4, fixed: true },
    { id: 'plaster', name: 'محارة', budget: null, order: 5, fixed: true },
    { id: 'electric', name: 'كهربا', budget: null, order: 6, fixed: true },
    { id: 'plumbing', name: 'سباكة', budget: null, order: 7, fixed: true },
    { id: 'transport', name: 'نقل', budget: null, order: 8, fixed: true },
    { id: 'other', name: 'أخرى', budget: null, order: 9, fixed: true }
  ];

  var MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  var state = {
    expenses: [], categories: [], stages: [],
    screen: 'home',
    installPrompt: null,
    voice: null,
    search: { q: '', cat: '', from: '', to: '' },
    stageFilter: '',
    revealed: false,
    revealTimer: null,
    urls: {}
  };

  /* ---------- helpers ---------- */
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function todayStr() { return Parser.ymd(new Date()); }
  function money(n) {
    n = Math.round((n || 0) * 100) / 100;
    return n.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  function arDate(d) {
    if (!d) return '';
    var p = d.split('-');
    return (+p[2]) + ' ' + (MONTHS[(+p[1]) - 1] || '') + ' ' + p[0];
  }
  function monthLabel(key) {
    if (!key) return '';
    var p = key.split('-');
    return MONTHS[(+p[1]) - 1] + ' ' + p[0];
  }
  function sum(list) { return list.reduce(function (a, e) { return a + (Number(e.amount) || 0); }, 0); }
  function catById(id) {
    for (var i = 0; i < state.categories.length; i++) if (state.categories[i].id === id) return state.categories[i];
    return null;
  }
  function catName(id) { var c = catById(id); return c ? c.name : 'غير مصنف'; }
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2800);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------- modal ---------- */
  function openModal(html, onMount) {
    var m = $('#modal');
    $('#modalCard').innerHTML = html;
    m.hidden = false;
    document.body.style.overflow = 'hidden';
    if (onMount) onMount($('#modalCard'));
  }
  function closeModal() {
    $('#modal').hidden = true;
    $('#modalCard').innerHTML = '';
    document.body.style.overflow = '';
  }

  /* ---------- boot ---------- */
  async function boot() {
    try { await Store.init(); } catch (e) { toast('التخزين مش متاح في المتصفح ده'); }
    await seed();
    await reload();
    bindGlobal();
    go('home');
    registerSW();
    trackVisit();
  }

  async function seed() {
    var cats = await Store.listCategories();
    if (!cats.length) {
      for (var i = 0; i < DEFAULT_CATS.length; i++) await Store.putCategory(DEFAULT_CATS[i]);
    }
  }

  async function reload() {
    state.expenses = await Store.listExpenses();
    state.categories = await Store.listCategories();
    state.stages = await Store.listStages();
    updateHead();
  }

  function updateHead() {
    var sub = $('#headSub');
    var n = state.expenses.length;
    if (n > 0) sub.textContent = n + ' مصروف مسجّل';
    else sub.textContent = 'كل جنيه في البيت مسجّل';
  }

  /* ---------- navigation ---------- */
  function go(screen) {
    state.screen = screen;
    ['home', 'add', 'stages', 'search', 'settings'].forEach(function (s) {
      $('#screen-' + s).hidden = (s !== screen);
    });
    $$('#tabbar .tab').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-screen') === screen);
    });
    var fb = $('#fabAdd');
    if (fb) fb.hidden = (screen === 'add');
    if (screen === 'home') renderHome();
    if (screen === 'add') renderAdd();
    if (screen === 'stages') renderStages();
    if (screen === 'search') renderSearch();
    if (screen === 'settings') renderSettings();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function bindGlobal() {
    $$('#tabbar .tab').forEach(function (b) {
      b.addEventListener('click', function () { go(b.getAttribute('data-screen')); });
    });
    var fab = $('#fabAdd');
    if (fab) fab.addEventListener('click', function () { go('add'); });
    $('#btnInstall').addEventListener('click', promptInstall);
    $('#modal').addEventListener('click', function (e) { if (e.target.id === 'modal') closeModal(); });
    $('#btnStopVoice').addEventListener('click', stopVoice);

    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      state.installPrompt = e;
      updateInstallUI();
    });
    window.addEventListener('appinstalled', function () {
      state.installPrompt = null;
      try { localStorage.setItem('zg_ib_off', '1'); } catch (err) {}
      updateInstallUI();
      var b = document.getElementById('installBanner');
      if (b) b.remove();
      toast('اتثبّت على الشاشة');
    });
    updateInstallUI();
  }

  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  }

  function updateInstallUI() {
    var btn = $('#btnInstall');
    if (!btn) return;
    btn.hidden = isStandalone();
  }

  function bannerOff() {
    try { return localStorage.getItem('zg_ib_off') === '1'; } catch (e) { return true; }
  }

  function installBannerHtml() {
    if (isStandalone() || bannerOff()) return '';
    return '<div class="install-banner" id="installBanner">' +
        '<div class="ib-ic">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v11"/><path d="m7.5 9.5 4.5 4.5 4.5-4.5"/><path d="M4 17v3h16v-3"/></svg>' +
        '</div>' +
        '<div class="ib-txt"><b>ثبّت التطبيق على تليفونك</b>يفتح من الشاشة الرئيسية زي أي تطبيق، ويشتغل من غير نت.</div>' +
        '<div class="ib-act">' +
          '<button class="btn primary sm" id="ibInstall">تثبيت</button>' +
          '<button class="ib-x" id="ibClose" title="إخفاء">✕</button>' +
        '</div>' +
      '</div>';
  }

  function bindInstallBanner() {
    var b = document.getElementById('installBanner');
    if (!b) return;
    var go2 = document.getElementById('ibInstall');
    if (go2) go2.addEventListener('click', promptInstall);
    var x = document.getElementById('ibClose');
    if (x) x.addEventListener('click', function () {
      try { localStorage.setItem('zg_ib_off', '1'); } catch (e) {}
      b.remove();
    });
  }

  /* ---------- share / install ---------- */
  async function shareApp() {
    var url = location.origin + '/';
    var data = { title: 'مصاريف بيت الزقازيق', text: 'تطبيق لمتابعة كل مصاريف بناء البيت', url: url };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(url); toast('اتنسخ لينك التطبيق'); }
    catch (e) { toast(url); }
  }

  async function promptInstall() {
    if (isStandalone()) { toast('التطبيق متثبت خلاص على الشاشة'); return; }
    if (state.installPrompt) {
      var accepted = false;
      try {
        state.installPrompt.prompt();
        var res = await state.installPrompt.userChoice;
        accepted = !!(res && res.outcome === 'accepted');
      } catch (err) { accepted = false; }
      state.installPrompt = null;
      updateInstallUI();
      if (accepted) {
        toast('بيتثبّت…');
        try { localStorage.setItem('zg_ib_off', '1'); } catch (e) {}
        return;
      }
    }
    showInstallHelp();
  }

  function showInstallHelp() {
    var ua = navigator.userAgent;
    var ios = /iPad|iPhone|iPod/.test(ua);
    var android = /Android/.test(ua);
    var steps;
    if (ios) {
      steps = '<b>من سفاري:</b><br>1) دوس على زرار المشاركة (المربع اللي فيه سهم) تحت في النص.<br>' +
              '2) انزل لتحت واختار «إضافة إلى الشاشة الرئيسية».<br>3) دوس «إضافة».';
    } else if (android) {
      steps = '<b>من كروم:</b><br>1) دوس على النقط التلاتة فوق على اليمين.<br>' +
              '2) اختار «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».<br>3) دوس «تثبيت».<br><br>' +
              'لو مش لاقي الخيار ده، اتأكد إنك فاتح اللينك من كروم مش من متصفح تاني.';
    } else {
      steps = '<b>من كروم على الكمبيوتر:</b><br>دوس على أيقونة التثبيت (شكل شاشة صغيرة) في شريط العنوان، أو من النقط التلاتة اختار «تثبيت».';
    }
    openModal(
      '<h3>تثبيت التطبيق</h3>' +
      '<div class="hint" style="font-size:13px;line-height:2">' + steps + '</div>' +
      '<button class="btn primary wide" data-close="1" style="margin-top:14px">تمام</button>',
      function (card) {
        card.querySelector('[data-close]').addEventListener('click', closeModal);
      });
  }

  /* ---------- home ---------- */
  function renderHome() {
    var s = $('#screen-home');
    var exps = state.expenses;
    var total = sum(exps);
    var mk = todayStr().slice(0, 7);
    var thisMonth = sum(exps.filter(function (e) { return String(e.date).slice(0, 7) === mk; }));
    var d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
    var pmk = Parser.ymd(d).slice(0, 7);
    var prevMonth = sum(exps.filter(function (e) { return String(e.date).slice(0, 7) === pmk; }));

    var byCat = state.categories.map(function (c) {
      return { c: c, spent: sum(exps.filter(function (e) { return e.category === c.id; })) };
    }).sort(function (a, b) { return b.spent - a.spent; });

    var top = Math.max.apply(null, byCat.map(function (x) { return x.spent; }).concat([1]));
    var bars = byCat.map(function (x) {
      var budget = Number(x.c.budget) || 0;
      var pct = budget > 0 ? Math.min(100, (x.spent / budget) * 100) : (x.spent / top) * 100;
      var over = budget > 0 && x.spent > budget;
      var meta = '';
      if (budget > 0) {
        var diff = budget - x.spent;
        meta = '<div class="cat-meta"><span>من ' + money(budget) + ' ج.م</span>' +
          (diff >= 0 ? '<span class="ok-txt">فاضل ' + money(diff) + '</span>'
                     : '<span class="over-txt">زيادة ' + money(-diff) + '</span>') + '</div>';
      } else {
        meta = '<div class="cat-meta"><span>' + (total > 0 ? Math.round((x.spent / total) * 100) : 0) + '% من المصروف</span>' +
               '<span>مفيش ميزانية</span></div>';
      }
      return '<div class="cat">' +
        '<div class="cat-top"><span class="cat-name">' + esc(x.c.name) + '</span>' +
        '<span class="cat-amt">' + money(x.spent) + ' <small>ج.م</small></span></div>' +
        '<div class="bar' + (over ? ' over' : '') + '"><i style="width:' + (x.spent > 0 ? Math.max(3, pct) : 0) + '%"></i></div>' +
        meta + '</div>';
    }).join('');

    var months = {};
    exps.forEach(function (e) {
      var k = String(e.date).slice(0, 7);
      months[k] = months[k] || { total: 0, n: 0 };
      months[k].total += Number(e.amount) || 0;
      months[k].n++;
    });
    var monthKeys = Object.keys(months).sort().reverse().slice(0, 6);
    var monthRows = monthKeys.map(function (k) {
      return '<div class="item" data-month="' + k + '"><span class="dot"></span><div class="mid">' +
        '<div class="t1">' + monthLabel(k) + '</div>' +
        '<div class="t2">' + months[k].n + ' مصروف</div></div>' +
        '<div class="amt">' + money(months[k].total) + ' <small>ج.م</small></div></div>';
    }).join('');

    var recent = exps.slice(0, 6).map(function (e) {
      return '<div class="item" data-exp="' + e.id + '">' +
        '<span class="dot"></span><div class="mid">' +
        '<div class="t1">' + esc(catName(e.category)) + '</div>' +
        '<div class="t2">' + arDate(e.date) + (e.note ? ' • ' + esc(e.note) : '') + '</div></div>' +
        '<div class="amt">' + money(e.amount) + ' <small>ج.م</small></div>' +
        '<span class="edit-ic" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
        '</span></div>';
    }).join('');

    s.innerHTML =
      installBannerHtml() +
      '<div class="card hero" id="heroTotal">' +
        '<div class="hero-l">إجمالي اللي اتصرف على البيت' +
          (state.revealed ? '' : ' <span class="tap-hint">دوس تشوف</span>') + '</div>' +
        '<div class="hero-v' + (state.revealed ? '' : ' blurred') + '">' + money(total) + '<span>ج.م</span></div>' +
        '<div class="hero-sub">' + exps.length + ' مصروف مسجّل</div>' +
        '<div class="hero-grid">' +
          '<div><b class="' + (state.revealed ? '' : 'blurred-sm') + '">' + money(thisMonth) + '</b><span>' + monthLabel(mk) + '</span></div>' +
          '<div><b class="' + (state.revealed ? '' : 'blurred-sm') + '">' + money(prevMonth) + '</b><span>' + monthLabel(pmk) + '</span></div>' +
        '</div>' +
      '</div>' +
      '<div class="card"><div class="card-h"><h2>المصاريف على البنود</h2>' +
        '<button class="lnk" id="lnkBudgets">الميزانيات</button></div>' +
        (byCat.length ? bars : '<div class="empty">لسه مفيش بنود</div>') + '</div>' +
      (monthKeys.length ? '<div class="card"><div class="card-h"><h2>بالحساب الشهري</h2></div><div class="list">' + monthRows + '</div></div>' : '') +
      '<div class="card"><div class="card-h"><h2>آخر المصاريف</h2>' +
        (exps.length ? '<button class="lnk" id="lnkAll">الكل</button>' : '') + '</div>' +
        (exps.length ? '<div class="list">' + recent + '</div>'
          : '<div class="empty"><div class="big">🏠</div>ابدأ سجّل أول مصروف للبيت<br><button class="btn primary sm" id="lnkAdd" style="margin-top:12px">سجّل مصروف</button></div>') +
      '</div>' +
      '<div class="foot">البيانات محفوظة على التليفون • نسخة ' + VERSION + '</div>';

    var hero = $('#heroTotal');
    if (hero) hero.addEventListener('click', revealTotal);
    bindInstallBanner();
    $$('#screen-home [data-exp]').forEach(function (row) {
      row.addEventListener('click', function () { openExpense(row.getAttribute('data-exp')); });
    });
    $$('#screen-home [data-month]').forEach(function (row) {
      row.addEventListener('click', function () {
        var k = row.getAttribute('data-month');
        var p = k.split('-');
        var last = new Date(+p[0], +p[1], 0).getDate();
        state.search = { q: '', cat: '', from: k + '-01', to: k + '-' + (last < 10 ? '0' + last : last) };
        go('search');
      });
    });
    var lb = $('#lnkBudgets'); if (lb) lb.addEventListener('click', function () { go('settings'); });
    var la = $('#lnkAll'); if (la) la.addEventListener('click', function () { go('search'); });
    var ladd = $('#lnkAdd'); if (ladd) ladd.addEventListener('click', function () { go('add'); });
  }

  function revealTotal() {
    state.revealed = true;
    if (state.revealTimer) clearTimeout(state.revealTimer);
    renderHome();
    state.revealTimer = setTimeout(function () {
      state.revealed = false;
      state.revealTimer = null;
      if (state.screen === 'home') renderHome();
    }, 3000);
  }

  /* ---------- add ---------- */
  function renderAdd() {
    var s = $('#screen-add');
    var opts = state.categories.map(function (c) {
      return '<option value="' + c.id + '">' + esc(c.name) + '</option>';
    }).join('');
    s.innerHTML =
      '<div class="card">' +
        '<div class="card-h"><h2>سجّل مصروف</h2><span class="hint" style="margin:0">بالكلام أو بالكتابة</span></div>' +
        '<div class="field say">' +
          '<textarea id="sayText" rows="2" placeholder="مثال: دفعت ٥٠٠٠ للنجار النهارده"></textarea>' +
          '<button class="mic" id="btnMic" title="اتكلم">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0"/><path d="M12 18v3"/></svg>' +
          '</button>' +
        '</div>' +
        '<div class="hint">اكتب المبلغ والبند والتاريخ وهما بيتظبطوا لوحدهم. تقدر تعدّل أي حاجة تحت.</div>' +
        '<div class="preview" id="preview"></div>' +
      '</div>' +
      '<div class="card">' +
        '<div class="grid2">' +
          '<div class="field"><label>المبلغ (ج.م)</label><input id="fAmount" type="number" inputmode="decimal" step="0.01" placeholder="0"/></div>' +
          '<div class="field"><label>البند</label><select id="fCat">' + opts + '</select></div>' +
        '</div>' +
        '<div class="field"><label>التاريخ</label><input id="fDate" type="date" value="' + todayStr() + '"/></div>' +
        '<div class="field"><label>ملاحظة (اختياري)</label><input id="fNote" type="text" placeholder="مثلاً: نجار الشنب — دفعة أولى"/></div>' +
        '<button class="btn primary big wide" id="btnSave">سجّل المصروف</button>' +
      '</div>';

    var say = $('#sayText');
    var timer = null;
    say.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(parseAndFill, 320);
    });
    $('#btnMic').addEventListener('click', startVoice);
    $('#btnSave').addEventListener('click', saveExpense);
  }

  function parseAndFill() {
    var say = $('#sayText');
    if (!say) return;
    var txt = say.value.trim();
    var prev = $('#preview');
    if (!txt) { prev.innerHTML = ''; return; }
    var r = Parser.parse(txt, state.categories);
    if (r.amount) $('#fAmount').value = r.amount;
    if (r.date) $('#fDate').value = r.date;
    if (r.note) $('#fNote').value = r.note;

    var sel = $('#fCat');
    var oldNew = sel.querySelector('option[data-new]');
    if (oldNew) oldNew.remove();
    if (r.categoryId) {
      sel.value = r.categoryId;
    } else if (r.newName) {
      var opt = document.createElement('option');
      opt.value = 'new:' + r.newName;
      opt.textContent = 'جديد: ' + r.newName;
      opt.setAttribute('data-new', '1');
      sel.appendChild(opt);
      sel.value = opt.value;
    }

    var pills = [];
    pills.push(r.amount
      ? '<span class="pill good">المبلغ <b>' + money(r.amount) + ' ج.م</b></span>'
      : '<span class="pill">المبلغ <b>؟</b></span>');
    var catLabel = r.categoryId ? catName(r.categoryId) : (r.newName ? 'بند جديد: ' + r.newName : 'اختار');
    pills.push('<span class="pill' + (r.categoryId ? '' : ' good') + '">البند <b>' + esc(catLabel) + '</b></span>');
    pills.push('<span class="pill">التاريخ <b>' + arDate(r.date || todayStr()) + '</b></span>');
    prev.innerHTML = pills.join('');
  }

  async function saveExpense() {
    var amount = parseFloat($('#fAmount').value || '0');
    if (!(amount > 0)) { toast('اكتب المبلغ الأول'); $('#fAmount').focus(); return; }
    var catVal = $('#fCat').value || 'other';
    var catId = catVal;
    if (catVal.indexOf('new:') === 0) {
      var nm = catVal.slice(4).trim();
      var existing = Parser.findSimilarCategory(nm, state.categories);
      if (existing) {
        catId = existing.id;
      } else {
        var nc = { id: 'c_' + uid(), name: nm, budget: null, order: 50, fixed: false };
        await Store.putCategory(nc);
        state.categories = await Store.listCategories();
        catId = nc.id;
      }
    }
    var exp = {
      id: uid(),
      amount: Math.round(amount * 100) / 100,
      category: catId,
      date: $('#fDate').value || todayStr(),
      note: ($('#fNote').value || '').trim(),
      createdAt: Date.now()
    };
    await Store.putExpense(exp);
    state.expenses.unshift(exp);
    state.expenses = await Store.listExpenses();
    updateHead();
    toast('اتسجّل: ' + money(exp.amount) + ' ج.م — ' + catName(exp.category));
    go('home');
  }

  /* ---------- voice ---------- */
  function startVoice() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('الصوت مش مدعوم هنا — اكتب عادي'); return; }
    try {
      var rec = new SR();
      rec.lang = 'ar-EG';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      state.voice = rec;
      $('#listening').hidden = false;
      $('#lisTxt').textContent = 'اتكلم دلوقتي…';
      rec.onresult = function (e) {
        var txt = '';
        for (var i = 0; i < e.results.length; i++) txt += e.results[i][0].transcript;
        $('#lisTxt').textContent = txt;
        var say = $('#sayText');
        if (say) say.value = txt;
      };
      rec.onerror = function (e) {
        $('#listening').hidden = true;
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') toast('لازم تسمح بالميكروفون من إعدادات المتصفح');
        else if (e.error === 'no-speech') toast('مسمعتش حاجة — جرّب تاني');
        else toast('الصوت مش شغال دلوقتي — اكتب عادي');
      };
      rec.onend = function () {
        $('#listening').hidden = true;
        parseAndFill();
      };
      rec.start();
    } catch (e) {
      $('#listening').hidden = true;
      toast('الصوت مش شغال — اكتب عادي');
    }
  }

  function stopVoice() {
    if (state.voice) { try { state.voice.stop(); } catch (e) {} }
    $('#listening').hidden = true;
  }

  /* ---------- expense modal ---------- */
  function openExpense(id) {
    var e = state.expenses.filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    var opts = state.categories.map(function (c) {
      return '<option value="' + c.id + '"' + (c.id === e.category ? ' selected' : '') + '>' + esc(c.name) + '</option>';
    }).join('');
    openModal(
      '<h3>تعديل المصروف</h3>' +
      '<div class="grid2">' +
        '<div class="field"><label>المبلغ (ج.م)</label><input id="mAmount" type="number" inputmode="decimal" step="0.01" value="' + e.amount + '"/></div>' +
        '<div class="field"><label>البند</label><select id="mCat">' + opts + '</select></div>' +
      '</div>' +
      '<div class="field"><label>التاريخ</label><input id="mDate" type="date" value="' + e.date + '"/></div>' +
      '<div class="field"><label>ملاحظة</label><input id="mNote" type="text" value="' + esc(e.note || '') + '"/></div>' +
      '<div class="btnrow" style="margin-top:6px">' +
        '<button class="btn primary" id="mSave" style="flex:1">حفظ</button>' +
        '<button class="btn danger" id="mDel">حذف</button>' +
      '</div>',
      function (card) {
        $('#mSave').addEventListener('click', async function () {
          var amt = parseFloat($('#mAmount').value || '0');
          if (!(amt > 0)) { toast('المبلغ غلط'); return; }
          e.amount = Math.round(amt * 100) / 100;
          e.category = $('#mCat').value;
          e.date = $('#mDate').value || e.date;
          e.note = ($('#mNote').value || '').trim();
          await Store.putExpense(e);
          state.expenses = await Store.listExpenses();
          updateHead(); closeModal(); go('home'); toast('اتعدّل');
        });
        $('#mDel').addEventListener('click', function () {
          confirmBox('تحذف المصروف ده؟', async function () {
            await Store.deleteExpense(e.id);
            state.expenses = await Store.listExpenses();
            updateHead(); closeModal(); go('home'); toast('اتحذف');
          });
        });
      });
  }

  function confirmBox(text, onYes, yesLabel) {
    openModal(
      '<h3>' + esc(text) + '</h3>' +
      '<div class="btnrow" style="margin-top:8px">' +
        '<button class="btn danger" id="cy" style="flex:1">' + esc(yesLabel || 'أيوه') + '</button>' +
        '<button class="btn ghost" id="cn" style="flex:1">إلغاء</button>' +
      '</div>',
      function () {
        $('#cy').addEventListener('click', function () { onYes(); });
        $('#cn').addEventListener('click', closeModal);
      });
  }

  /* ---------- stages ---------- */
  async function renderStages() {
    var s = $('#screen-stages');
    var names = [];
    state.stages.forEach(function (st) { if (names.indexOf(st.name) < 0) names.push(st.name); });
    var chips = ['<button class="chip' + (state.stageFilter === '' ? ' on' : '') + '" data-f="">كل المراحل</button>']
      .concat(names.map(function (n) {
        return '<button class="chip' + (state.stageFilter === n ? ' on' : '') + '" data-f="' + esc(n) + '">' + esc(n) + '</button>';
      })).join('');

    var list = state.stages.filter(function (st) { return !state.stageFilter || st.name === state.stageFilter; });

    s.innerHTML =
      '<div class="card"><div class="card-h"><h2>مراحل البيت بالصور</h2>' +
        '<button class="btn primary sm" id="btnAddStage">+ صورة مرحلة</button></div>' +
        '<div class="hint">صوّر كل مرحلة (الأساسات، الأعمدة، السقف، المحارة…) وخليها محفوظة بتاريخها.</div>' +
      '</div>' +
      (names.length ? '<div class="chips">' + chips + '</div>' : '') +
      '<div class="tl" id="tl"></div>';

    $('#btnAddStage').addEventListener('click', openStageModal);
    $$('#screen-stages .chip').forEach(function (c) {
      c.addEventListener('click', function () { state.stageFilter = c.getAttribute('data-f'); renderStages(); });
    });

    var tl = $('#tl');
    if (!list.length) {
      tl.innerHTML = '<div class="card empty"><div class="big">📷</div>لسه مفيش صور مراحل<br>' +
        '<button class="btn primary sm" id="btnAddStage2" style="margin-top:12px">أضف أول صورة</button></div>';
      $('#btnAddStage2').addEventListener('click', openStageModal);
      return;
    }
    for (var i = 0; i < list.length; i++) {
      var st = list[i];
      var url = await photoUrl(st.id);
      var card = document.createElement('div');
      card.className = 'tl-item';
      card.innerHTML = '<div class="tl-rail"></div><div class="tl-body">' +
        (url ? '<img class="tl-img" src="' + url + '" alt="' + esc(st.name) + '"/>' : '') +
        '<div class="tl-txt"><div class="t1">' + esc(st.name) + '</div>' +
        '<div class="t2">' + arDate(st.date) + (st.note ? ' • ' + esc(st.note) : '') + '</div>' +
        '<button class="tl-del" data-del="' + st.id + '">حذف</button></div></div>';
      tl.appendChild(card);
    }
    $$('#tl [data-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-del');
        confirmBox('تحذف الصورة دي؟', async function () {
          await Store.deleteStage(id);
          state.stages = await Store.listStages();
          closeModal(); renderStages(); toast('اتحذفت');
        });
      });
    });
  }

  async function photoUrl(id) {
    if (state.urls[id]) return state.urls[id];
    var blob = await Store.getPhoto(id);
    if (!blob) return '';
    var url = URL.createObjectURL(blob);
    state.urls[id] = url;
    return url;
  }

  function openStageModal() {
    var names = [];
    state.stages.forEach(function (st) { if (names.indexOf(st.name) < 0) names.push(st.name); });
    var dl = names.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');
    openModal(
      '<h3>صورة مرحلة جديدة</h3>' +
      '<div class="field"><label>المرحلة</label>' +
        '<input id="sName" type="text" list="stList" placeholder="مثلاً: صب السقف"/>' +
        '<datalist id="stList">' + dl + '</datalist></div>' +
      '<div class="field"><label>التاريخ</label><input id="sDate" type="date" value="' + todayStr() + '"/></div>' +
      '<div class="field"><label>ملاحظة</label><input id="sNote" type="text" placeholder="اختياري"/></div>' +
      '<div class="field"><label>الصورة</label><input id="sPhoto" type="file" accept="image/*" capture="environment"/></div>' +
      '<div class="btnrow"><button class="btn primary" id="sSave" style="flex:1">حفظ</button>' +
      '<button class="btn ghost" id="sCancel">إلغاء</button></div>',
      function () {
        $('#sCancel').addEventListener('click', closeModal);
        $('#sSave').addEventListener('click', async function () {
          var name = ($('#sName').value || '').trim();
          var file = $('#sPhoto').files[0];
          if (!name) { toast('اكتب اسم المرحلة'); return; }
          if (!file) { toast('اختار صورة'); return; }
          toast('بيتحفظ…');
          try {
            var blob = await compressImage(file);
            var id = uid();
            await Store.putPhoto(id, blob);
            await Store.putStage({ id: id, name: name, date: $('#sDate').value || todayStr(), note: ($('#sNote').value || '').trim(), createdAt: Date.now() });
            state.stages = await Store.listStages();
            closeModal(); renderStages(); toast('اتحفظت');
          } catch (e) { toast('الصورة كبيرة أو مش مقروءة'); }
        });
      });
  }

  function compressImage(file, max, quality) {
    max = max || 1500; quality = quality || 0.82;
    return new Promise(function (resolve, reject) {
      var img = new Image();
      var url = URL.createObjectURL(file);
      img.onload = function () {
        try {
          var scale = Math.min(1, max / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          var c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          c.toBlob(function (blob) {
            URL.revokeObjectURL(url);
            blob ? resolve(blob) : reject(new Error('blob'));
          }, 'image/jpeg', quality);
        } catch (e) { URL.revokeObjectURL(url); reject(e); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('img')); };
      img.src = url;
    });
  }

  /* ---------- search ---------- */
  function renderSearch() {
    var s = $('#screen-search');
    if (!document.getElementById('qText')) {
      var opts = ['<option value="">كل البنود</option>'].concat(state.categories.map(function (c) {
        return '<option value="' + c.id + '">' + esc(c.name) + '</option>';
      })).join('');
      s.innerHTML =
        '<div class="card">' +
          '<div class="card-h"><h2>دوّر في المصاريف</h2></div>' +
          '<div class="field"><input id="qText" type="text" placeholder="كلمة في الملاحظة… مثلاً: نجار"/></div>' +
          '<div class="grid2">' +
            '<div class="field"><label>البند</label><select id="qCat">' + opts + '</select></div>' +
            '<div class="field"><label>الشهر</label><input id="qMonth" type="month"/></div>' +
          '</div>' +
          '<div class="grid2">' +
            '<div class="field"><label>من تاريخ</label><input id="qFrom" type="date"/></div>' +
            '<div class="field"><label>لحد تاريخ</label><input id="qTo" type="date"/></div>' +
          '</div>' +
          '<button class="btn ghost sm" id="qClear">مسح الفلاتر</button>' +
        '</div>' +
        '<div class="card"><div class="card-h"><h2>النتيجة</h2><span id="qSum" class="hint" style="margin:0"></span></div>' +
          '<div id="qList"></div></div>' +
        '<div class="card"><div class="card-h"><h2>التصدير والنسخ الاحتياطي</h2></div>' +
          '<div class="btnrow">' +
            '<button class="btn" id="xExcel">تصدير Excel</button>' +
            '<button class="btn" id="xBackup">نسخة احتياطية (JSON)</button>' +
            '<button class="btn ghost" id="xRestore">استرجاع من نسخة</button>' +
          '</div>' +
          '<div class="hint">ملف Excel فيه كل المصاريف والإجماليات والمراحل. النسخة الاحتياطية فيها كل حاجة بالصور، وتقدر ترجّعها في أي وقت.</div>' +
        '</div>';

      var t = null;
      function schedule() {
        clearTimeout(t);
        t = setTimeout(function () {
          state.search.q = $('#qText').value.trim();
          state.search.cat = $('#qCat').value;
          state.search.from = $('#qFrom').value;
          state.search.to = $('#qTo').value;
          updateResults();
        }, 260);
      }
      $('#qText').addEventListener('input', schedule);
      $('#qCat').addEventListener('change', schedule);
      $('#qFrom').addEventListener('change', schedule);
      $('#qTo').addEventListener('change', schedule);
      $('#qMonth').addEventListener('change', function () {
        var v = $('#qMonth').value;
        if (v) {
          var p = v.split('-');
          var last = new Date(+p[0], +p[1], 0).getDate();
          $('#qFrom').value = v + '-01';
          $('#qTo').value = v + '-' + (last < 10 ? '0' + last : last);
        } else { $('#qFrom').value = ''; $('#qTo').value = ''; }
        schedule();
      });
      $('#qClear').addEventListener('click', function () {
        state.search = { q: '', cat: '', from: '', to: '' };
        $('#qText').value = ''; $('#qCat').value = ''; $('#qMonth').value = '';
        $('#qFrom').value = ''; $('#qTo').value = '';
        updateResults();
      });
      $('#xExcel').addEventListener('click', exportExcel);
      $('#xBackup').addEventListener('click', backupJSON);
      $('#xRestore').addEventListener('click', restoreJSON);
    }

    $('#qText').value = state.search.q;
    $('#qCat').value = state.search.cat;
    $('#qFrom').value = state.search.from;
    $('#qTo').value = state.search.to;
    $('#qMonth').value = state.search.from ? state.search.from.slice(0, 7) : '';
    updateResults();
  }

  function updateResults() {
    var res = filtered();
    var box = $('#qList');
    if (!box) return;
    $('#qSum').textContent = res.length + ' مصروف • ' + money(sum(res)) + ' ج.م';
    if (!res.length) {
      box.innerHTML = '<div class="empty">مفيش نتايج</div>';
      return;
    }
    box.innerHTML = '<div class="list">' + res.map(function (e) {
      return '<div class="item" data-exp="' + e.id + '"><span class="dot"></span><div class="mid">' +
        '<div class="t1">' + esc(catName(e.category)) + '</div>' +
        '<div class="t2">' + arDate(e.date) + (e.note ? ' • ' + esc(e.note) : '') + '</div></div>' +
        '<div class="amt">' + money(e.amount) + ' <small>ج.م</small></div>' +
        '<span class="edit-ic" aria-hidden="true">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>' +
        '</span></div>';
    }).join('') + '</div>';
    $$('#qList [data-exp]').forEach(function (row) {
      row.addEventListener('click', function () { openExpense(row.getAttribute('data-exp')); });
    });
  }

  function filtered() {
    var q = Parser.normalize(state.search.q);
    return state.expenses.filter(function (e) {
      if (state.search.cat && e.category !== state.search.cat) return false;
      if (state.search.from && e.date < state.search.from) return false;
      if (state.search.to && e.date > state.search.to) return false;
      if (q) {
        var hay = Parser.normalize((e.note || '') + ' ' + catName(e.category) + ' ' + e.amount);
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });
  }

  /* ---------- export ---------- */
  function download(blob, name) {
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  function exportExcel() {
    var exps = state.expenses.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var rows = [['التاريخ', 'البند', 'المبلغ', 'ملاحظة']];
    exps.forEach(function (e) { rows.push([e.date, catName(e.category), Number(e.amount), e.note || '']); });
    rows.push([]);
    rows.push(['الإجمالي', '', sum(exps), '']);

    var tot = [['البند', 'المصروف', 'الميزانية', 'الفارق']];
    state.categories.forEach(function (c) {
      var spent = sum(exps.filter(function (e) { return e.category === c.id; }));
      var b = Number(c.budget) || 0;
      tot.push([c.name, spent, b || '', b ? (b - spent) : '']);
    });
    tot.push([]);
    tot.push(['الإجمالي', sum(exps), '', '']);

    var byMonth = [['الشهر', 'المصروف', 'عدد المصاريف']];
    var months = {};
    exps.forEach(function (e) {
      var k = String(e.date).slice(0, 7);
      months[k] = months[k] || { total: 0, n: 0 };
      months[k].total += Number(e.amount) || 0;
      months[k].n++;
    });
    Object.keys(months).sort().forEach(function (k) {
      byMonth.push([monthLabel(k), months[k].total, months[k].n]);
    });

    var st = [['التاريخ', 'المرحلة', 'ملاحظة']];
    state.stages.forEach(function (x) { st.push([x.date, x.name, x.note || '']); });

    var blob = XLSX.build([
      { name: 'المصاريف', rows: rows },
      { name: 'البنود والميزانية', rows: tot },
      { name: 'بالشهور', rows: byMonth },
      { name: 'المراحل', rows: st }
    ]);
    download(blob, 'مصاريف-بيت-الزقازيق-' + todayStr() + '.xlsx');
    toast('ملف Excel اتنزّل');
  }

  async function backupJSON() {
    toast('بنجهّز النسخة…');
    var data = await Store.exportAllFull();
    download(new Blob([JSON.stringify(data)], { type: 'application/json' }),
      'zag-house-backup-' + todayStr() + '.json');
    toast('النسخة الاحتياطية اتنزّلت');
  }

  function restoreJSON() {
    openModal(
      '<h3>استرجاع من نسخة احتياطية</h3>' +
      '<p class="hint">اختار ملف النسخة (JSON). الاسترجاع هيمسح الموجود دلوقتي ويحط بيانات الملف.</p>' +
      '<div class="field"><input id="rFile" type="file" accept="application/json,.json"/></div>' +
      '<div class="btnrow"><button class="btn ghost" id="rCancel" style="flex:1">إلغاء</button></div>',
      function () {
        $('#rCancel').addEventListener('click', closeModal);
        $('#rFile').addEventListener('change', function () {
          var f = $('#rFile').files[0];
          if (!f) return;
          var fr = new FileReader();
          fr.onload = function () {
            var data;
            try { data = JSON.parse(fr.result); } catch (e) { toast('الملف مش صالح'); return; }
            if (!data || !Array.isArray(data.expenses)) { toast('الملف مش نسخة من التطبيق'); return; }
            confirmBox('هيتم استرجاع ' + data.expenses.length + ' مصروف. نكمل؟', async function () {
              await Store.importAll(data);
              state.urls = {};
              await reload();
              closeModal(); go('home'); toast('اترجعت البيانات');
            }, 'أيوه رجّع');
          };
          fr.readAsText(f);
        });
      });
  }

  /* ---------- settings ---------- */
  async function renderSettings() {
    var s = $('#screen-settings');
    var rows = state.categories.map(function (c) {
      return '<div class="set-row">' +
        '<span class="nm" data-rename="' + c.id + '" title="تعديل الاسم">' + esc(c.name) + '</span>' +
        '<input type="number" inputmode="numeric" min="0" step="100" placeholder="بدون" value="' + (c.budget ? c.budget : '') + '" data-budget="' + c.id + '"/>' +
        (c.fixed ? '' : '<button class="x-btn" data-delcat="' + c.id + '">✕</button>') +
        '</div>';
    }).join('');

    var est = await Store.estimate();
    var used = est && est.usage ? (est.usage / 1048576).toFixed(1) + ' م.ب' : '—';
    var opens = await Store.getMeta('opens', 0);

    s.innerHTML =
      '<div class="card"><div class="card-h"><h2>ميزانية كل بند</h2></div>' +
        '<div class="hint">اكتب المبلغ اللي ناوي تصرفه على البند. سيب الخانة فاضية لو مش عايز ميزانية.</div>' +
        rows + '</div>' +
      '<div class="card"><div class="card-h"><h2>بنود إضافية</h2></div>' +
        '<div class="field"><input id="newCat" type="text" placeholder="اسم البند… مثلاً: تشطيبات"/></div>' +
        '<button class="btn wide" id="addCat">+ ضيف البند</button></div>' +
      '<div class="card"><div class="card-h"><h2>البيانات</h2></div>' +
        '<div class="btnrow">' +
          '<button class="btn" id="sExcel">تصدير Excel</button>' +
          '<button class="btn" id="sBackup">نسخة احتياطية</button>' +
          '<button class="btn ghost" id="sRestore">استرجاع</button>' +
        '</div>' +
        '<div class="btnrow" style="margin-top:10px">' +
          '<button class="btn danger" id="sWipe">مسح كل البيانات</button>' +
        '</div>' +
        '<div class="hint">المساحة المستخدمة: ' + used + ' • البيانات على التليفون بس.</div></div>' +
      '<div class="card"><div class="card-h"><h2>عن التطبيق</h2></div>' +
        '<div class="hint">مصاريف بيت الزقازيق — نسخة ' + VERSION + '<br>' +
        'كل حاجة بتشتغل من غير نت، والعداد بيوصل لإحصائيات تطبيقاتك.<br>' +
        'مرات فتح التطبيق على الجهاز ده: ' + opens + '</div>' +
        '<div class="btnrow" style="margin-top:10px"><button class="btn" id="sInstall">تثبيت التطبيق</button>' +
        '<button class="btn ghost" id="sShare">مشاركة</button></div></div>';

    $$('#screen-settings [data-budget]').forEach(function (inp) {
      inp.addEventListener('change', async function () {
        var c = catById(inp.getAttribute('data-budget'));
        if (!c) return;
        var v = parseFloat(inp.value || '0');
        c.budget = v > 0 ? Math.round(v) : null;
        await Store.putCategory(c);
        toast('اتحفظت الميزانية');
      });
    });
    $$('#screen-settings [data-rename]').forEach(function (el) {
      el.addEventListener('click', function () {
        var c = catById(el.getAttribute('data-rename'));
        if (!c) return;
        openModal(
          '<h3>اسم البند</h3>' +
          '<div class="field"><input id="rName" type="text" value="' + esc(c.name) + '"/></div>' +
          '<div class="btnrow"><button class="btn primary" id="rSave" style="flex:1">حفظ</button>' +
          '<button class="btn ghost" id="rCancel">إلغاء</button></div>',
          function () {
            $('#rCancel').addEventListener('click', closeModal);
            $('#rSave').addEventListener('click', async function () {
              var v = ($('#rName').value || '').trim();
              if (!v) { toast('اكتب الاسم'); return; }
              c.name = v;
              await Store.putCategory(c);
              state.categories = await Store.listCategories();
              closeModal(); renderSettings(); toast('اتغيّر الاسم');
            });
          });
      });
    });
    $$('#screen-settings [data-delcat]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-delcat');
        confirmBox('تحذف البند ده؟ المصاريف المسجلة عليه هتفضل موجودة.', async function () {
          await Store.deleteCategory(id);
          state.categories = await Store.listCategories();
          closeModal(); renderSettings(); toast('اتحذف');
        });
      });
    });
    $('#addCat').addEventListener('click', async function () {
      var name = ($('#newCat').value || '').trim();
      if (!name) { toast('اكتب اسم البند'); return; }
      await Store.putCategory({ id: 'c_' + uid(), name: name, budget: null, order: 50, fixed: false });
      state.categories = await Store.listCategories();
      renderSettings(); toast('اتضاف');
    });
    $('#sExcel').addEventListener('click', exportExcel);
    $('#sBackup').addEventListener('click', backupJSON);
    $('#sRestore').addEventListener('click', restoreJSON);
    $('#sInstall').addEventListener('click', promptInstall);
    $('#sShare').addEventListener('click', shareApp);
    $('#sWipe').addEventListener('click', function () {
      confirmBox('هيتم مسح كل المصاريف والصور نهائي. متأكد؟', function () {
        confirmBox('آخر تأكيد: مفيش رجوع بعد المسح.', async function () {
          await Store.wipe();
          state.urls = {};
          await seed(); await reload();
          closeModal(); go('home'); toast('اتمسح كله');
        }, 'امسح خلاص');
      }, 'أيوه');
    });
  }

  /* ---------- pwa + counter ---------- */
  function registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(function () {});
    }
  }

  function trackVisit() {
    try {
      var v = localStorage.getItem('zg_vid');
      if (!v || !/^[a-z0-9]{6,20}$/.test(v)) {
        v = (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2)).replace(/[^a-z0-9]/g, '').slice(0, 12);
        localStorage.setItem('zg_vid', v);
      }
      Store.getMeta('opens', 0).then(function (n) { return Store.setMeta('opens', (Number(n) || 0) + 1); });
      if (/HeadlessChrome/.test(navigator.userAgent)) return;
      fetch(TRACK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ t: 'app', a: APP_SLUG, v: v }),
        keepalive: true
      }).catch(function () {});
    } catch (e) {}
  }

  document.addEventListener('DOMContentLoaded', boot);
})();

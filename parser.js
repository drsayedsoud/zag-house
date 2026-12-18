/* =====================================================================
   محلل الكلام المصري — يستخرج المبلغ والبند والتاريخ من جملة زي
   «دفعت ٥٠٠٠ للنجار النهارده». شغال أوفلاين بالكامل، ومفيش أي اتصال.
   ===================================================================== */
(function (global) {
  'use strict';

  var AR_DIGITS = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9',
                    '۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9' };

  function normalize(s) {
    s = String(s || '');
    s = s.replace(/[٠-٩۰-۹]/g, function (d) { return AR_DIGITS[d]; });
    s = s.replace(/[\u064B-\u0652\u0670\u0640]/g, '');      /* تشكيل وتطويل */
    s = s.replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
    s = s.replace(/ة/g, 'ه');
    s = s.replace(/[،؛؟«»"'’‘]/g, ' ');
    s = s.replace(/\s+/g, ' ').trim();
    return s;
  }

  var NUM_WORDS = {
    'واحد':1,'واحده':1,'اتنين':2,'اثنين':2,'تلاته':3,'ثلاثه':3,'تلات':3,'اربع':4,'اربعه':4,
    'خمسه':5,'خمس':5,'سته':6,'ست':6,'سبعه':7,'سبع':7,'تمانيه':8,'تمنيه':8,'ثمانيه':8,
    'تسعه':9,'تسع':9,'عشره':10,'عشر':10,'حداشر':11,'اتناشر':12,'تلاتاشر':13,'اربعتاشر':14,
    'خمستاشر':15,'ستاشر':16,'سبعتاشر':17,'تمنتاشر':18,'تسعتاشر':19,'عشرين':20,
    'تلاتين':30,'ثلاثين':30,'اربعين':40,'خمسين':50,'ستين':60,'سبعين':70,'تمانين':80,'تمنين':80,'تسعين':90,
    'ميه':100,'ميتين':200,'تلتميه':300,'ربعميه':400,'خمسميه':500,'ستميه':600,'سبعميه':700,
    'تمنميه':800,'تسعميه':900,'الفين':2000,'مليونين':2000000
  };
  var THOUSAND = { 'الف':1000, 'الاف':1000 };
  var MILLION = { 'مليون':1000000, 'ملايين':1000000 };

  var KEYWORDS = {
    land: ['تمن الارض','تمن ارض','الارض','ارض','قطعه ارض','شهر عقاري','الشهر العقاري','عقد الارض','مساحه الارض'],
    permits: ['تراخيص','ترخيص','رخصه','رخص','تصريح','المجمع العشري','مجمع عشري','الوحده المحليه','مجلس المدينه',
              'هندسه','رسوم','استماره','دمغه','اشغالات','تامين','حي'],
    materials: ['مواد بناء','مواد','اسمنت','سمنت','رمل','طوب','بلوك','طوبجلي','حديد','خرسانه','خرصانه','زلط',
                'سيراميك','بلاط','بورسلين','دهانات','بوهيه','معجون','خشب','الواح','عزل','سقف','اسقف','حجر','رخام','طوبه','شيكاره','كيس'],
    labor: ['عمال','عامل','نجار','نجاره','حداد','حداده','مقاول','صنايعي','مبلط','نقاش','يوميه','مصنعيه',
            'تركيب','ورشه','فني','معلم','اسطوات'],
    plaster: ['محاره','ملاط','مونه','بياض','طرطشه'],
    electric: ['كهربا','كهرباء','اسلاك','سلك','لمبات','لمبه','لوحه كهربا','عداد كهربا','مفتاح','بريزه'],
    plumbing: ['سباكه','سباك','مواسير','ماسوره','صرف','خزان','تنك','سيفون','حمام','خلاط','حوض'],
    transport: ['نقل','نقله','تريلا','عربيه','اجره','سواق','بنزين','ديزل','سولار','نولون','توصيل','لوري'],
    other: ['متفرقات','اخري','حاجه تانيه']
  };

  var PAY_WORDS = ['اضافه','دفعه','مقدم','باقي','تصفيه','سلفه','سداد','حساب','قسط','شيك'];

  var FILLER = ['دفعت','دفعنا','دفع','اشتريت','شريت','شترى','عملت','حجزت','سجلت','سجل','سددت','حولت',
                'اضافه','دفعه','مقدم','باقي','تصفيه','سلفه','سداد','قسط','شيك',
                'قيمه','مبلغ','بمبلغ','بسعر','سعر','مصاريف','مصروف','فلوس','جنيه','ج.م','ج','تم','خلصت','من','علي','في','ب','و','ال'];

  function tokens(s) {
    var out = [], re = /[^\s]+/g, m;
    while ((m = re.exec(s))) out.push({ t: m[0], i: m.index, j: m.index + m[0].length });
    return out;
  }

  function blank(s, start, end) {
    return s.slice(0, start) + new Array(Math.max(0, end - start) + 1).join(' ') + s.slice(end);
  }

  function pad(s) { return ' ' + s + ' '; }

  function cleanNumber(tok) {
    var t = tok.replace(/,/g, '');
    if (/^\d{1,3}(\.\d{3})+$/.test(tok)) t = tok.replace(/\./g, '');
    var v = parseFloat(t);
    return isFinite(v) ? v : null;
  }

  function findAmount(work) {
    var toks = tokens(work), best = null;
    for (var k = 0; k < toks.length; k++) {
      if (!/^\d[\d.,]*$/.test(toks[k].t)) continue;
      var v = cleanNumber(toks[k].t);
      if (v === null) continue;
      var end = toks[k].j, start = toks[k].i;
      var nx = toks[k + 1];
      if (nx && (THOUSAND[nx.t] || MILLION[nx.t])) {
        v = v * (THOUSAND[nx.t] || MILLION[nx.t]);
        end = nx.j;
      }
      if (best === null || v > best.value) best = { value: v, start: start, end: end };
    }
    if (best) return best;

    /* مفيش أرقام — نجرب الأرقام المكتوبة */
    for (var i = 0; i < toks.length; i++) {
      var w = toks[i].t;
      if (!(NUM_WORDS[w] !== undefined || THOUSAND[w] || MILLION[w])) continue;
      var cur = 0, total = 0, found = false, j = i, ended = toks[i].j, started = toks[i].i;
      while (j < toks.length) {
        var tw = toks[j].t;
        if (tw === 'و') { j++; continue; }
        if (THOUSAND[tw]) { total += (cur || 1) * THOUSAND[tw]; cur = 0; found = true; ended = toks[j].j; j++; continue; }
        if (MILLION[tw]) { total += (cur || 1) * MILLION[tw]; cur = 0; found = true; ended = toks[j].j; j++; continue; }
        if (NUM_WORDS[tw] !== undefined) { cur += NUM_WORDS[tw]; found = true; ended = toks[j].j; j++; continue; }
        break;
      }
      total += cur;
      if (found && total > 0) return { value: total, start: started, end: ended };
      i = j;
    }
    return null;
  }

  function ymd(d) {
    var m = d.getMonth() + 1, da = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (da < 10 ? '0' : '') + da;
  }

  function shift(days) {
    var d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() + days);
    return ymd(d);
  }

  function findDate(work) {
    var m, d;
    /* تاريخ صريح 12/5 أو 12-5-2026 */
    m = work.match(/(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{2,4}))?/);
    if (m) {
      var day = +m[1], mon = +m[2], yr = m[3] ? +m[3] : new Date().getFullYear();
      if (yr < 100) yr += 2000;
      if (day >= 1 && day <= 31 && mon >= 1 && mon <= 12) {
        d = new Date(yr, mon - 1, day, 12);
        return { start: m.index, end: m.index + m[0].length, date: ymd(d) };
      }
    }
    var rules = [
      [/اول امبارح|اول امس|قبل امبارح|قبل امس/, -2],
      [/امبارح|امس/, -1],
      [/النهارده|النهارده|اليوم|دلوقتي|حالا/, 0],
      [/الاسبوع اللي فات|الاسبوع الماضي|قبل اسبوع|من اسبوع/, -7],
      [/الشهر اللي فات|الشهر الماضي/, -30]
    ];
    for (var i = 0; i < rules.length; i++) {
      var mm = work.match(rules[i][0]);
      if (mm) return { start: mm.index, end: mm.index + mm[0].length, date: shift(rules[i][1]) };
    }
    m = work.match(/(?:قبل|من|بقالي|بقاله)\s*(\d{1,2})\s*(?:يوم|ايام)/);
    if (m) return { start: m.index, end: m.index + m[0].length, date: shift(-(+m[1])) };
    m = work.match(/من يومين|قبل يومين/);
    if (m) return { start: m.index, end: m.index + m[0].length, date: shift(-2) };
    return null;
  }

  var PREFIXES = ['وال','بال','كال','فال','لل','ال','وب','ول','بل','ل','ب','ك','ف'];

  function stripPrefix(tok) {
    for (var i = 0; i < PREFIXES.length; i++) {
      var p = PREFIXES[i];
      if (tok.length > p.length + 2 && tok.indexOf(p) === 0) return tok.slice(p.length);
    }
    return tok;
  }

  function stem(t) {
    var x = String(t || '');
    x = x.replace(/ه$/, '');
    x = x.replace(/(ات|ين|ون|ان)$/, '');
    x = x.replace(/[يا]$/, '');
    return x;
  }

  function lev1(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    var i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length > b.length) i++;
      else if (a.length < b.length) j++;
      else { i++; j++; }
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }

  function similarWord(a, b) {
    if (!a || !b) return false;
    if (a === b) return true;
    var pa = stripPrefix(a), pb = stripPrefix(b);
    if (pa === pb) return true;
    var sa = stem(pa), sb = stem(pb);
    if (sa.length >= 3 && sa === sb) return true;
    if (a.length >= 4 && b.length >= 4 && (a.indexOf(b) === 0 || b.indexOf(a) === 0)) return true;
    if (a.length >= 5 && b.length >= 5 && lev1(a, b)) return true;
    return false;
  }

  function findCategory(work, categories) {
    var toks = tokens(work);
    var map = Object.create(null);
    Object.keys(KEYWORDS).forEach(function (id) {
      KEYWORDS[id].forEach(function (kw) { map[normalize(kw)] = id; });
    });
    var catKeys = [];
    (categories || []).forEach(function (c) {
      if (!c || !c.name) return;
      var nm = normalize(c.name);
      if (!nm) return;
      map[nm] = c.id;
      catKeys.push({ key: nm, id: c.id });
      nm.split(' ').forEach(function (part) {
        if (part.length > 2) { map[part] = c.id; catKeys.push({ key: part, id: c.id }); }
        var bare = stripPrefix(part);
        if (bare.length > 2) { map[bare] = c.id; catKeys.push({ key: bare, id: c.id }); }
      });
    });
    var keys = Object.keys(map).sort(function (a, b) { return b.length - a.length; });

    var best = null;
    for (var i = 0; i < toks.length; i++) {
      for (var n = 1; n <= 3; n++) {
        if (i + n > toks.length) break;
        var parts = [];
        for (var q = 0; q < n; q++) parts.push(stripPrefix(toks[i + q].t));
        var phrase = parts.join(' ');
        var hit = map[phrase];
        if (!hit && phrase.length >= 3) {
          for (var k = 0; k < keys.length; k++) {
            if (keys[k].length >= 3 && phrase.indexOf(keys[k]) === 0) { hit = map[keys[k]]; break; }
          }
        }
        if (hit) {
          var score = phrase.length + n + 20;
          if (!best || score > best.score) {
            best = { id: hit, score: score, start: toks[i].i, end: toks[i + n - 1].j };
          }
        }
      }
    }
    if (best) return best;

    /* مطابقة تقريبية: جذور، همزات، تاء مربوطة، أخطاء كتابة بسيطة */
    for (var a = 0; a < toks.length; a++) {
      var w = stripPrefix(toks[a].t);
      if (w.length < 3) continue;
      for (var b = 0; b < catKeys.length; b++) {
        if (similarWord(w, catKeys[b].key)) {
          return { id: catKeys[b].id, score: 5, start: toks[a].i, end: toks[a].j };
        }
      }
    }
    return null;
  }

  function cleanNote(work) {
    var s = work.replace(/\s+/g, ' ').trim();
    var changed = true, guard = 0;
    while (changed && guard++ < 12) {
      changed = false;
      for (var i = 0; i < FILLER.length; i++) {
        var f = FILLER[i];
        if (s === f) { s = ''; changed = true; break; }
        if (s.indexOf(f + ' ') === 0) { s = s.slice(f.length + 1).trim(); changed = true; break; }
        if (s.length > f.length + 1 && s.slice(-(f.length + 1)) === ' ' + f) { s = s.slice(0, -(f.length + 1)).trim(); changed = true; break; }
      }
    }
    return s.replace(/\s+/g, ' ').trim();
  }

  function candidateName(work) {
    var toks = tokens(work), words = [];
    for (var i = 0; i < toks.length && words.length < 3; i++) {
      var raw = toks[i].t;
      if (/^\d+$/.test(raw)) continue;
      var w = stripPrefix(raw);
      if (w.length < 3) continue;
      if (FILLER.indexOf(w) >= 0 || PAY_WORDS.indexOf(w) >= 0) continue;
      words.push(w);
    }
    return words.join(' ');
  }

  function parse(text, categories) {
    var raw = String(text || '').trim();
    var out = { raw: raw, amount: null, categoryId: null, date: null, note: '', newName: '' };
    if (!raw) return out;
    var work = normalize(raw);

    var d = findDate(work);
    if (d) { out.date = d.date; work = blank(work, d.start, d.end); }

    var a = findAmount(work);
    if (a) { out.amount = Math.round(a.value * 100) / 100; work = blank(work, a.start, a.end); }

    var c = findCategory(work, categories);
    if (c) { out.categoryId = c.id; work = blank(work, c.start, c.end); }

    out.note = cleanNote(work);
    if (!out.categoryId) {
      out.newName = candidateName(work);
      if (out.newName && out.note) {
        var nn = normalize(out.newName), nt = normalize(out.note);
        if (nt === nn || nt.indexOf(nn) >= 0 || nn.indexOf(nt) >= 0) out.note = '';
      }
    }
    return out;
  }

  global.Parser = {
    parse: parse, normalize: normalize, ymd: ymd, shift: shift,
    similarWord: similarWord, stem: stem,
    findSimilarCategory: function (name, categories) {
      var nm = normalize(name);
      if (!nm) return null;
      var toks = nm.split(' ').filter(function (t) { return t.length > 1; });
      for (var i = 0; i < (categories || []).length; i++) {
        var c = categories[i];
        var cn = normalize(c.name);
        if (!cn) continue;
        if (cn === nm) return c;
        var ct = cn.split(' ');
        for (var a = 0; a < toks.length; a++) {
          for (var b = 0; b < ct.length; b++) {
            if (similarWord(toks[a], ct[b])) return c;
          }
        }
      }
      return null;
    }
  };
})(window);

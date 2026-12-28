/* ==========================================================================
   الفرسان — نظام الاشتراك
   ملف مشترك بين نظام المطاعم ونظام العيادات، بيتحمّل بعد cloud-config.js.
   الإعدادات بتتقرا من window.FURSAN_SUB_CFG لو موجود، وإلا القيم اللي تحت.

   توقيت القفل (زي ما الاتفق عليه):
   - يوم الانتهاء كله شغال عادي.
   - من أول اليوم اللي بعده: شغال زي ما هو + شريط أحمر «اشتراكك خلص، جدد».
   - الساعة ١٠ الصبح من نفس اليوم: القفل الفعلي (شاشة التجديد).
   ========================================================================== */
(function () {
  'use strict';

  var DAY = 86400000;
  var WARN_DAYS = 3;      /* التنبيه الأصفر قبل الانتهاء بـ ٣ أيام */

  var DEFAULTS = {
    ownerEmail: 'ah890364@gmail.com',
    /* الأرقام اللي الفلوس بتتحول عليها، وكل رقم بيتبعت عليه واتساب إثبات التحويل */
    accounts: [
      { label: 'فودافون كاش / إنستاباي', number: '01228795861', wa: '20101228795861' },
      { label: 'فودافون كاش / إنستاباي', number: '01021332453', wa: '201021332453' }
    ],
    trialDays: 30,
    plans: [
      { id: 'm1', label: 'شهر · فرع', months: 1, price: 500 },
      { id: 'm3', label: '٣ شهور · فرع', months: 3, price: 1350 },
      { id: 'y1', label: 'سنة · فرع', months: 12, price: 4000 },
      { id: 'b2', label: 'فرعين · شهر', months: 1, price: 900 },
      { id: 'b3', label: '٣ فروع · شهر', months: 1, price: 1500 }
    ]
  };

  var CFG = {};
  (function () {
    var k;
    for (k in DEFAULTS) if (Object.prototype.hasOwnProperty.call(DEFAULTS, k)) CFG[k] = DEFAULTS[k];
    var src = window.FURSAN_SUB_CFG || {};
    for (k in src) if (Object.prototype.hasOwnProperty.call(src, k) && src[k] !== undefined && src[k] !== null) CFG[k] = src[k];
    if (!Array.isArray(CFG.plans) || !CFG.plans.length) CFG.plans = DEFAULTS.plans;
  })();

  /* ---------- أدوات ---------- */
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(v) {
    var x = n(v);
    try { return x.toLocaleString('ar-EG') + ' ج'; } catch (e) { return x + ' ج'; }
  }
  function fmtDate(ts) {
    var t = n(ts);
    if (!t) return '—';
    try {
      return new Date(t).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' });
    } catch (e) { return new Date(t).toLocaleDateString(); }
  }
  function addMonths(ts, months) {
    var d = new Date(n(ts) || Date.now());
    var day = d.getDate();
    d.setMonth(d.getMonth() + n(months));
    if (d.getDate() < day) d.setDate(0);
    return d.getTime();
  }
  function startOfDay(ts) {
    var d = new Date(n(ts));
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  /* آخر يوم في الاشتراك (بداية اليوم) */
  function lastDay(sub) {
    var end = n(sub && sub.end);
    return end ? startOfDay(end) : 0;
  }
  /* LOCK10: القفل ١٠ الصبح من اليوم اللي بعد آخر يوم */
  function lockAt(sub) {
    var d = lastDay(sub);
    return d ? d + DAY + 10 * 3600000 : 0;
  }
  /* بداية التنبيه الأصفر: ٣ أيام قبل آخر يوم */
  function warnFrom(sub) {
    var d = lastDay(sub);
    return d ? d - WARN_DAYS * DAY : 0;
  }
  function todayFrom(sub) { return lastDay(sub); }
  /* LOCK10: الأحمر من أول اليوم اللي بعد آخر يوم لحد القفل */
  function lastFrom(sub) {
    var d = lastDay(sub);
    return d ? d + DAY : 0;
  }
  function planById(id) {
    for (var i = 0; i < CFG.plans.length; i++) if (CFG.plans[i].id === id) return CFG.plans[i];
    return CFG.plans[0];
  }
  /* active | warn | today | last | locked | stopped | none */
  function statusOf(sub) {
    if (!sub || !n(sub.end)) return 'none';
    if (String(sub.status || 'active') === 'stopped') return 'stopped';
    var now = Date.now();
    if (now >= lockAt(sub)) return 'locked';
    if (now >= lastFrom(sub)) return 'last';
    if (now >= todayFrom(sub)) return 'today';
    if (now >= warnFrom(sub)) return 'warn';
    return 'active';
  }
  function daysLeft(sub) {
    var end = n(sub && sub.end);
    if (!end) return 0;
    return Math.ceil((end - Date.now()) / DAY);
  }
  function trialSub() {
    var days = n(CFG.trialDays) || 7;
    return {
      plan: 'trial', planLabel: 'تجربة مجانية', status: 'active',
      start: Date.now(), end: Date.now() + days * DAY,
      lastPay: 0, lastPlan: '', amount: 0, payCount: 0, trial: true
    };
  }
  function waLink(msg, wa) {
    var phone = String(wa || (CFG.accounts && CFG.accounts[0] && CFG.accounts[0].wa) || '').replace(/\D/g, '');
    return 'https://wa.me/' + phone + '?text=' + encodeURIComponent(msg);
  }
  function copyText(t) {
    var done = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t); done = true; }
    } catch (e) { }
    if (!done) {
      try {
        var a = document.createElement('textarea');
        a.value = t; a.style.position = 'fixed'; a.style.opacity = '0';
        document.body.appendChild(a); a.select(); document.execCommand('copy'); document.body.removeChild(a);
        done = true;
      } catch (e) { }
    }
    return done;
  }

  var state = {
    sub: null, status: 'none', name: '', code: '', planId: null,
    onRetry: null, onLogout: null,
    fs: null, db: null, rid: '', uid: ''
  };

  /* ---------- التحقق ---------- */
  function check(o) {
    o = o || {};
    state.fs = o.fs || null;
    state.db = o.db || null;
    state.rid = o.rid || '';
    state.uid = o.uid || '';
    return new Promise(function (resolve) {
      var out = { ok: true, status: 'none', sub: null, name: o.fallbackName || '', bar: null, lockAt: 0, usage: null, trial: false };
      if (!o.fs || !o.db || !o.rid) { resolve(out); return; }
      Promise.resolve()
        .then(function () { return o.fs.getDoc(o.fs.doc(o.db, 'restaurants', o.rid)); })
        .then(function (snap) {
          if (snap && snap.exists && snap.exists()) {
            var d = snap.data() || {};
            out.sub = d.sub || null;
            out.usage = d.usage || null;
            out.trial = !!(d.sub && d.sub.trial);
            if (d.settings && d.settings.name) out.name = d.settings.name;
          }
        })
        .catch(function (e) {
          console.warn('sub check', e);
          var ec = (e && e.code) || '';
          var em = String((e && e.message) || e || '');
          if (ec === 'permission-denied' || em.indexOf('permission-denied') >= 0) out.denied = true;
        })
        .then(function () {
          out.status = out.denied ? 'locked' : statusOf(out.sub);
          out.ok = !out.denied && (out.status === 'active' || out.status === 'none' || out.status === 'warn' || out.status === 'today' || out.status === 'last');
          out.bar = (out.status === 'warn' || out.status === 'today' || out.status === 'last') ? out.status : null;
          out.lockAt = lockAt(out.sub);
          state.sub = out.sub;
          state.status = out.status;
          state.name = out.name || state.name;
          state.code = o.rid;
          resolve(out);
        });
    });
  }

  /* ---------- تفعيل بكود ---------- */
  function redeem(code) {
    var fs = state.fs, db = state.db, rid = state.rid;
    if (!fs || !db || !rid) return Promise.reject({ code: 'no-conn' });
    code = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return Promise.reject({ code: 'empty' });
    var cur = null;
    return fs.getDoc(fs.doc(db, 'codes', code)).then(function (snap) {
      if (!snap.exists()) throw { code: 'not-found' };
      var c = snap.data() || {};
      if (c.used) throw { code: 'used' };
      if (c.rid && c.rid !== rid) throw { code: 'wrong-account' };
      cur = c;
      return null;
    }).then(function () {
      /* LOCK10: الاشتراك بيتكتب الأول، والكود بيتعلّم مستخدم بعده —
         عشان لو الكتابة فشلت (نت قطع) العميل ميتحرقش كوده */
      var base = Math.max(n(state.sub && state.sub.end), Date.now());
      var months = n(cur.months) || 1;
      var sub = Object.assign({}, state.sub || {}, {
        plan: cur.plan || 'code',
        planLabel: cur.planLabel || (months + ' شهر'),
        status: 'active',
        start: n(state.sub && state.sub.start) || Date.now(),
        end: addMonths(base, months),
        lastPay: Date.now(),
        lastPlan: cur.planLabel || (months + ' شهر'),
        amount: 0,
        payCount: (n(state.sub && state.sub.payCount) || 0) + 1,
        trial: false, by: 'code', code: code
      });
      return fs.updateDoc(fs.doc(db, 'restaurants', rid), { sub: sub }).then(function () {
        state.sub = sub;
        state.status = statusOf(sub);
        return fs.updateDoc(fs.doc(db, 'codes', code), { used: true, usedBy: rid, usedByUid: state.uid || '', usedAt: Date.now() })
          .catch(function (e) { console.warn('code mark', e); })
          .then(function () { return sub; });
      });
    });
  }

  /* ---------- شريط التجديد ---------- */
  function barText(level, sub) {
    if (level === 'warn') return 'اشتراكك هيخلص يوم ' + fmtDate(sub && sub.end);
    if (level === 'today') return 'اشتراكك بيخلص النهاردة';
    if (level === 'last') {
      var h = Math.ceil(Math.max(0, lockAt(sub) - Date.now()) / 3600000);
      return h <= 0 ? 'اشتراكك خلص — بيقفل حالًا' : 'باقي ' + h + ' ساعة ويقفل';
    }
    return 'اشتراكك خلص — جدد';
  }
  function banner(level, o) {
    o = o || {};
    injectCss();
    level = level || 'warn';
    var el = document.getElementById('fslBar');
    if (!el) {
      el = document.createElement('div');
      el.id = 'fslBar';
      document.body.appendChild(el);
    }
    el.className = 'fsl-bar ' + level;
    el.innerHTML = '<span class="tx">' + esc(barText(level, state.sub)) + '</span><button id="fslBarBtn">جدد</button>';
    document.body.style.paddingTop = '46px';
    var b = document.getElementById('fslBarBtn');
    if (b) b.addEventListener('click', function () {
      lock({
        name: state.name, code: state.rid, sub: state.sub, status: 'locked',
        closable: true, mode: 'owner', onRetry: state.onRetry, onLogout: state.onLogout
      });
    });
  }
  function hideBanner() {
    var el = document.getElementById('fslBar');
    if (el) el.parentNode.removeChild(el);
    document.body.style.paddingTop = '';
  }

  /* ---------- الواجهة ---------- */
  var CSS = [
    '#fslWrap{position:fixed;inset:0;z-index:100000;overflow:auto;direction:rtl;padding:16px 12px 30px;',
    'display:flex;align-items:flex-start;justify-content:center;',
    'background:radial-gradient(circle at 50% -10%,#2a2110 0%,#121008 42%,#000 100%);',
    'font-family:system-ui,-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;color:#f4e8ca;',
    '-webkit-tap-highlight-color:transparent}',
    '#fslWrap.hide{display:none}',
    '#fslWrap *{box-sizing:border-box}',
    '.fsl-card{width:100%;max-width:440px;border:1px solid rgba(217,178,95,.34);border-radius:22px;',
    'background:linear-gradient(180deg,rgba(26,22,14,.97),rgba(9,9,9,.99));',
    'box-shadow:0 24px 70px rgba(0,0,0,.65),inset 0 1px 0 rgba(246,223,160,.14);padding:18px 15px 20px;text-align:center}',
    '.fsl-crest{width:76px;height:auto;display:block;margin:2px auto 8px;filter:drop-shadow(0 6px 14px rgba(0,0,0,.5))}',
    '.fsl-kicker{font-size:11px;letter-spacing:3px;color:#a87f2c;font-weight:800}',
    '.fsl-title{font-size:25px;line-height:1.25;margin:6px 0 6px;color:#f6dfa0;font-weight:900}',
    '.fsl-lead{font-size:14px;line-height:1.7;color:#d9cba8;margin:0 6px 10px}',
    '.fsl-code{display:inline-block;font-size:12.5px;color:#f6dfa0;background:rgba(217,178,95,.10);',
    'border:1px dashed rgba(217,178,95,.4);border-radius:99px;padding:5px 12px;margin-bottom:6px}',
    '.fsl-sec{font-size:12px;font-weight:800;color:#a87f2c;letter-spacing:1px;margin:16px 2px 8px;text-align:right}',
    '.fsl-plans{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}',
    '.fsl-plan{cursor:pointer;border:1px solid rgba(217,178,95,.28);border-radius:15px;padding:11px 6px 10px;',
    'background:rgba(255,255,255,.03);color:#efe2c2;font:inherit;transition:.15s}',
    '.fsl-plan b{display:block;font-size:13.5px;font-weight:900;margin-bottom:5px}',
    '.fsl-plan span{display:block;font-size:15px;font-weight:900;color:#f6dfa0}',
    '.fsl-plan small{display:block;font-size:10.5px;color:#9d8f70;margin-top:4px}',
    '.fsl-plan.on{border-color:#d9b25f;background:linear-gradient(180deg,rgba(246,223,160,.20),rgba(217,178,95,.10));',
    'box-shadow:0 0 0 2px rgba(217,178,95,.22)}',
    '.fsl-pay{display:flex;flex-direction:column;gap:8px}',
    '.fsl-row{display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.04);',
    'border:1px solid rgba(217,178,95,.2);border-radius:13px;padding:10px 12px}',
    '.fsl-num{flex:1;text-align:right;min-width:0}',
    '.fsl-num .lbl{display:block;font-size:11px;color:#c9bb99;margin-bottom:2px}',
    '.fsl-num .val{font-size:15.5px;font-weight:900;color:#fff;letter-spacing:.5px;direction:ltr;display:block}',
    '.fsl-row button,.fsl-row a{font:inherit;font-size:11.5px;font-weight:800;color:#f6dfa0;background:transparent;',
    'border:1px solid rgba(217,178,95,.45);border-radius:9px;padding:7px 10px;cursor:pointer;text-decoration:none;white-space:nowrap}',
    '.fsl-row a.wa-mini{background:linear-gradient(180deg,#25d366,#128c3f);color:#04180c;border-color:#128c3f}',
    '.fsl-hint{font-size:12.5px;line-height:1.75;color:#b7a986;margin:12px 4px 12px}',
    '.fsl-hint b{color:#f6dfa0}',
    '.fsl-coderow{display:flex;gap:8px}',
    '.fsl-coderow input{flex:1;min-width:0;background:#0c0b08;border:1px solid rgba(217,178,95,.35);border-radius:12px;',
    'padding:13px 12px;color:#fff;font:inherit;font-size:15px;letter-spacing:1px;text-align:center;direction:ltr}',
    '.fsl-coderow input:focus{outline:0;border-color:#d9b25f}',
    '.fsl-coderow button{font:inherit;font-size:13.5px;font-weight:900;padding:0 16px;border-radius:12px;cursor:pointer;',
    'background:linear-gradient(180deg,#f6dfa0,#d9b25f);color:#151009;border:0;white-space:nowrap}',
    '.fsl-msg{font-size:12.5px;line-height:1.7;margin-top:8px;min-height:18px}',
    '.fsl-msg.ok{color:#8ff0b3}',
    '.fsl-msg.bad{color:#ff9b8a}',
    '.fsl-btn{display:block;width:100%;border:0;border-radius:14px;padding:14px 12px;font:inherit;',
    'font-size:15px;font-weight:900;cursor:pointer;margin-top:9px;text-decoration:none;text-align:center}',
    '.fsl-btn.check{background:linear-gradient(180deg,#f6dfa0,#d9b25f);color:#151009}',
    '.fsl-btn.out{background:transparent;color:#a89b7c;border:1px solid rgba(217,178,95,.25);font-size:13px;padding:11px}',
    '.fsl-foot{font-size:11.5px;color:#8d8064;margin-top:14px}',
    '.fsl-toast{position:fixed;bottom:20px;right:50%;transform:translateX(50%);background:#f6dfa0;color:#151009;',
    'font-size:12.5px;font-weight:800;padding:9px 16px;border-radius:99px;z-index:100001;opacity:0;transition:.2s}',
    '.fsl-toast.on{opacity:1}',
    '.fsl-bar{position:fixed;top:0;left:0;right:0;z-index:99999;height:46px;display:flex;align-items:center;',
    'justify-content:center;gap:12px;direction:rtl;color:#fff;',
    'font-family:system-ui,-apple-system,"Segoe UI",Tahoma,Arial,sans-serif;font-size:13.5px;font-weight:900;',
    'box-shadow:0 4px 16px rgba(0,0,0,.35)}',
    '.fsl-bar .tx{letter-spacing:.2px}',
    '.fsl-bar.warn{background:linear-gradient(180deg,#e0a91f,#b8840f)}',
    '.fsl-bar.today{background:linear-gradient(180deg,#e07b1f,#b3560f)}',
    '.fsl-bar.last{background:linear-gradient(180deg,#c0392b,#8e1f16)}',
    '.fsl-bar button{font:inherit;font-size:12.5px;font-weight:900;background:#fff;color:#5a3a06;border:0;',
    'border-radius:99px;padding:7px 14px;cursor:pointer}'
  ].join('');

  function injectCss() {
    if (document.getElementById('fslCss')) return;
    var st = document.createElement('style');
    st.id = 'fslCss';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  function toast(txt) {
    var t = document.getElementById('fslToast');
    if (!t) { t = document.createElement('div'); t.id = 'fslToast'; t.className = 'fsl-toast'; document.body.appendChild(t); }
    t.textContent = txt;
    t.className = 'fsl-toast on';
    setTimeout(function () { t.className = 'fsl-toast'; }, 1600);
  }

  function waMessage() {
    var plan = planById(state.planId);
    return 'السلام عليكم، أنا ' + (state.name || '') + (state.code ? ' (' + state.code + ')' : '') +
      '. عايز أجدّد اشتراك ' + plan.label + ' بمبلغ ' + money(plan.price) + '. ده إثبات التحويل.';
  }

  function renderWorker(w) {
    w.innerHTML =
      '<div class="fsl-card">' +
      '<img class="fsl-crest" src="crest-header.webp" alt="">' +
      '<div class="fsl-kicker">الفـرسـان</div>' +
      '<h2 class="fsl-title">الحساب متوقف</h2>' +
      '<p class="fsl-lead">برجاء الاشتراك لتفعيل الخدمة.</p>' +
      (state.code ? '<div class="fsl-code">كود الحساب: <b dir="ltr">' + esc(state.code) + '</b></div>' : '') +
      '<button class="fsl-btn out" id="fslOut">تسجيل الخروج</button>' +
      '</div>';
    var out = document.getElementById('fslOut');
    if (out) out.addEventListener('click', function () { if (state.onLogout) state.onLogout(); });
  }

  function render() {
    var w = document.getElementById('fslWrap');
    if (!w) return;
    if (state.mode === 'worker') { renderWorker(w); return; }
    var stopped = state.status === 'stopped';
    var trialEnd = state.reason === 'trial-end';
    var title = trialEnd ? 'التجربة خلصت' : (stopped ? 'الاشتراك موقوف' : 'اشتراكك خلص');
    var lead = trialEnd
      ? 'التجربة المجانية خلصت. عايز تكمّل «' + (state.name || 'النشاط') + '»؟ فعّل بكود أو حوّل، ونرجعك على طول.'
      : (stopped
        ? 'جدّد الباقة أو فعّل كود عشان ترجع تستخدم «' + (state.name || 'النشاط') + '».'
        : 'آخر يوم في اشتراك «' + (state.name || 'النشاط') + '» كان ' + fmtDate(state.sub && state.sub.end) + '.');
    var plan = planById(state.planId);
    var plansHtml = CFG.plans.map(function (p) {
      return '<button class="fsl-plan' + (p.id === plan.id ? ' on' : '') + '" data-plan="' + esc(p.id) + '">' +
        '<b>' + esc(p.label) + '</b><span>' + money(p.price) + '</span></button>';
    }).join('');

    w.innerHTML =
      '<div class="fsl-card">' +
      '<img class="fsl-crest" src="crest-header.webp" alt="">' +
      '<div class="fsl-kicker">الفـرسـان</div>' +
      '<h2 class="fsl-title">' + title + '</h2>' +
      '<p class="fsl-lead">' + esc(lead) + '</p>' +
      (state.code ? '<div class="fsl-code">كود الحساب: <b dir="ltr">' + esc(state.code) + '</b></div>' : '') +
      '<div class="fsl-sec">عندك كود تفعيل؟</div>' +
      '<div class="fsl-coderow"><input id="fslCodeIn" placeholder="FRS-XXXXXX" autocomplete="off" autocapitalize="characters">' +
      '<button id="fslCodeBtn">تفعيل</button></div>' +
      '<div class="fsl-msg" id="fslMsg"></div>' +
      '<div class="fsl-sec">أو جدّد بالتحويل</div>' +
      '<div class="fsl-plans">' + plansHtml + '</div>' +
      '<div class="fsl-sec">حوّل على أي رقم من الاتنين</div>' +
      '<div class="fsl-pay">' + CFG.accounts.map(function (a) {
        return '<div class="fsl-row">' +
          '<div class="fsl-num"><span class="lbl">' + esc(a.label) + '</span><b class="val" dir="ltr">' + esc(a.number) + '</b></div>' +
          '<button data-copy="' + esc(String(a.number).replace(/\s/g, '')) + '">نسخ</button>' +
          '<a class="wa-mini" href="' + esc(waLink(waMessage(), a.wa)) + '" target="_blank" rel="noopener">واتساب</a>' +
          '</div>';
      }).join('') + '</div>' +
      '<p class="fsl-hint">حوّل <b>' + money(plan.price) + '</b> على أي رقم من الاتنين، وبعدها دوس «واتساب» جنب نفس الرقم وابعت صورة التحويل. الاشتراك بيتفعّل في نفس اليوم.</p>' +
      '<button class="fsl-btn check" id="fslCheck">تحقّق من التجديد</button>' +
      (state.closable ? '<button class="fsl-btn out" id="fslBack">رجوع للنظام</button>' : '') +
      '<button class="fsl-btn out" id="fslOut">تسجيل الخروج</button>' +
      '<div class="fsl-foot">محتاج مساعدة؟ كلّمنا على نفس الأرقام.</div>' +
      '</div>';

    var plans = w.querySelectorAll('[data-plan]');
    for (var i = 0; i < plans.length; i++) {
      plans[i].addEventListener('click', function () {
        state.planId = this.getAttribute('data-plan');
        render();
      });
    }
    var copies = w.querySelectorAll('[data-copy]');
    for (var j = 0; j < copies.length; j++) {
      copies[j].addEventListener('click', function () {
        toast(copyText(this.getAttribute('data-copy')) ? 'اتنسخ' : 'مش عارف أنسخ — اكتبه بإيدك');
      });
    }
    var msg = document.getElementById('fslMsg');
    function say(txt, ok) { if (msg) { msg.textContent = txt; msg.className = 'fsl-msg ' + (ok ? 'ok' : 'bad'); } }

    var cbtn = document.getElementById('fslCodeBtn');
    var cin = document.getElementById('fslCodeIn');
    function doRedeem() {
      if (!cin) return;
      var v = cin.value || '';
      if (!v.trim()) { say('اكتب الكود الأول', false); return; }
      cbtn.disabled = true; cbtn.textContent = '…';
      say('بنتحقق من الكود…', true);
      redeem(v).then(function (sub) {
        say('تم التفعيل — الاشتراك لحد ' + fmtDate(sub.end), true);
        hideBanner();
        setTimeout(function () { if (state.onRetry) state.onRetry(); }, 700);
      }).catch(function (e) {
        var c = (e && e.code) || '';
        var t = c === 'not-found' ? 'الكود غلط أو مش موجود'
          : c === 'used' ? 'الكود ده اتستخدم قبل كده'
            : c === 'wrong-account' ? 'الكود ده لحساب تاني'
              : c === 'no-conn' ? 'مش قادر أوصل للسيرفر — جرّب تاني'
                : 'مش تم التفعيل: ' + (c || 'خطأ');
        say(t, false);
      }).then(function () {
        cbtn.disabled = false; cbtn.textContent = 'تفعيل';
      });
    }
    if (cbtn) cbtn.addEventListener('click', doRedeem);
    if (cin) cin.addEventListener('keydown', function (e) { if (e.key === 'Enter') doRedeem(); });

    var chk = document.getElementById('fslCheck');
    if (chk) chk.addEventListener('click', function () {
      chk.textContent = 'بنتحقق…';
      Promise.resolve(state.onRetry ? state.onRetry() : null).then(function () {
        var c = document.getElementById('fslCheck');
        if (c) c.textContent = 'تحقّق من التجديد';
      }, function () {
        var c = document.getElementById('fslCheck');
        if (c) c.textContent = 'تحقّق من التجديد';
      });
    });
    var back = document.getElementById('fslBack');
    if (back) back.addEventListener('click', function () { hide(); });
    var out = document.getElementById('fslOut');
    if (out) out.addEventListener('click', function () { if (state.onLogout) state.onLogout(); });
  }

  function lock(o) {
    o = o || {};
    state.sub = o.sub || null;
    state.status = o.status || statusOf(state.sub);
    state.name = o.name || '';
    state.code = o.code || '';
    state.closable = !!o.closable;
    state.mode = o.mode || 'owner';
    state.reason = o.reason || '';
    state.kindLabel = o.kindLabel || 'المطعم';
    state.onRetry = o.onRetry || null;
    state.onLogout = o.onLogout || null;
    if (!state.planId) state.planId = CFG.plans[0].id;
    injectCss();
    var w = document.getElementById('fslWrap');
    if (!w) {
      w = document.createElement('div');
      w.id = 'fslWrap';
      document.body.appendChild(w);
    }
    w.className = '';
    render();
  }

  function hide() {
    var w = document.getElementById('fslWrap');
    if (w) w.className = 'hide';
  }

  window.FURSAN_SUB = {
    cfg: CFG,
    plans: CFG.plans,
    statusOf: statusOf,
    daysLeft: daysLeft,
    lastDay: lastDay,
    lockAt: lockAt,
    warnFrom: warnFrom,
    lastFrom: lastFrom,
    trialSub: trialSub,
    addMonths: addMonths,
    fmtDate: fmtDate,
    money: money,
    waLink: waLink,
    check: check,
    redeem: redeem,
    lock: lock,
    banner: banner,
    hideBanner: hideBanner,
    hide: hide
  };
})();

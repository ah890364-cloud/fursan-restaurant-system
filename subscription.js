/* ==========================================================================
   الفرسان — نظام الاشتراك
   ملف مشترك بين نظام المطاعم ونظام العيادات، بيتحمّل بعد cloud-config.js.
   الإعدادات بتتقرا من window.FURSAN_SUB_CFG لو موجود، وإلا القيم اللي تحت.
   ========================================================================== */
(function () {
  'use strict';

  var DAY = 86400000;

  var DEFAULTS = {
    ownerEmail: 'ah890364@gmail.com',
    /* الأرقام اللي الفلوس بتتحول عليها، وكل رقم بيتبعت عليه واتساب إثبات التحويل */
    accounts: [
      { label: 'فودافون كاش / إنستاباي', number: '01228795861', wa: '20101228795861' },
      { label: 'فودافون كاش / إنستاباي', number: '01021332453', wa: '201021332453' }
    ],
    trialDays: 7,
    plans: [
      { id: 'm1', label: 'شهر', months: 1, price: 500 },
      { id: 'm3', label: '٣ شهور', months: 3, price: 1350 },
      { id: 'y1', label: 'سنة', months: 12, price: 4800 }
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
  function planById(id) {
    for (var i = 0; i < CFG.plans.length; i++) if (CFG.plans[i].id === id) return CFG.plans[i];
    return CFG.plans[0];
  }
  function statusOf(sub) {
    if (!sub || !n(sub.end)) return 'none';
    if (String(sub.status || 'active') === 'stopped') return 'stopped';
    if (n(sub.end) <= Date.now()) return 'expired';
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
      plan: 'trial', planLabel: 'تجربة ' + days + ' أيام', status: 'active',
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
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(t);
        done = true;
      }
    } catch (e) { }
    if (!done) {
      try {
        var a = document.createElement('textarea');
        a.value = t;
        a.style.position = 'fixed';
        a.style.opacity = '0';
        document.body.appendChild(a);
        a.select();
        document.execCommand('copy');
        document.body.removeChild(a);
        done = true;
      } catch (e) { }
    }
    return done;
  }

  /* ---------- التحقق من الاشتراك ---------- */
  function check(o) {
    o = o || {};
    return new Promise(function (resolve) {
      var out = { ok: true, status: 'none', sub: null, name: o.fallbackName || '' };
      if (!o.fs || !o.db || !o.rid) { resolve(out); return; }
      Promise.resolve()
        .then(function () { return o.fs.getDoc(o.fs.doc(o.db, 'restaurants', o.rid)); })
        .then(function (snap) {
          if (snap && snap.exists && snap.exists()) {
            var d = snap.data() || {};
            out.sub = d.sub || null;
            if (d.settings && d.settings.name) out.name = d.settings.name;
          }
        })
        .catch(function (e) { console.warn('sub check', e); })
        .then(function () {
          out.status = statusOf(out.sub);
          out.ok = (out.status === 'active' || out.status === 'none');
          resolve(out);
        });
    });
  }

  /* ---------- شاشة القفل ---------- */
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
    '.fsl-btn{display:block;width:100%;border:0;border-radius:14px;padding:14px 12px;font:inherit;',
    'font-size:15px;font-weight:900;cursor:pointer;margin-top:9px;text-decoration:none;text-align:center}',
    '.fsl-btn.wa{background:linear-gradient(180deg,#25d366,#128c3f);color:#04180c}',
    '.fsl-btn.check{background:linear-gradient(180deg,#f6dfa0,#d9b25f);color:#151009}',
    '.fsl-btn.out{background:transparent;color:#a89b7c;border:1px solid rgba(217,178,95,.25);font-size:13px;padding:11px}',
    '.fsl-foot{font-size:11.5px;color:#8d8064;margin-top:14px}',
    '.fsl-toast{position:fixed;bottom:20px;right:50%;transform:translateX(50%);background:#f6dfa0;color:#151009;',
    'font-size:12.5px;font-weight:800;padding:9px 16px;border-radius:99px;z-index:100001;opacity:0;transition:.2s}',
    '.fsl-toast.on{opacity:1}'
  ].join('');

  var state = { sub: null, status: 'none', name: '', code: '', planId: null, onRetry: null, onLogout: null };
  var busy = false;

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

  function render() {
    var w = document.getElementById('fslWrap');
    if (!w) return;
    var stopped = state.status === 'stopped';
    var title = stopped ? 'الاشتراك موقوف' : 'اشتراكك خلص';
    var lead = stopped
      ? 'اشتراك «' + (state.name || 'النشاط') + '» متوقف. جدّد الباقة عشان ترجع تستخدم النظام.'
      : 'آخر يوم في اشتراك «' + (state.name || 'النشاط') + '» كان ' + fmtDate(state.sub && state.sub.end) + '.';
    var plan = planById(state.planId);
    var plansHtml = CFG.plans.map(function (p) {
      return '<button class="fsl-plan' + (p.id === plan.id ? ' on' : '') + '" data-plan="' + esc(p.id) + '">' +
        '<b>' + esc(p.label) + '</b><span>' + money(p.price) + '</span>' +
        (p.months > 1 ? '<small>بدل ' + money(p.price) : '') + '</button>';
    }).join('');

    w.innerHTML =
      '<div class="fsl-card">' +
      '<img class="fsl-crest" src="crest-header.webp" alt="">' +
      '<div class="fsl-kicker">الفـرسـان</div>' +
      '<h2 class="fsl-title">' + title + '</h2>' +
      '<p class="fsl-lead">' + esc(lead) + '</p>' +
      (state.code ? '<div class="fsl-code">كود الحساب: <b dir="ltr">' + esc(state.code) + '</b></div>' : '') +
      '<div class="fsl-sec">اختار الباقة</div>' +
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
    var chk = document.getElementById('fslCheck');
    if (chk) chk.addEventListener('click', function () {
      if (busy) return;
      busy = true;
      chk.textContent = 'بنتحقق…';
      Promise.resolve(state.onRetry ? state.onRetry() : null).then(function () {
        busy = false;
        var c = document.getElementById('fslCheck');
        if (c) c.textContent = 'تحقّق من التجديد';
      }, function () {
        busy = false;
        var c = document.getElementById('fslCheck');
        if (c) c.textContent = 'تحقّق من التجديد';
      });
    });
    var out = document.getElementById('fslOut');
    if (out) out.addEventListener('click', function () {
      if (state.onLogout) state.onLogout();
    });
  }

  function lock(o) {
    o = o || {};
    state.sub = o.sub || null;
    state.status = o.status || statusOf(state.sub);
    state.name = o.name || '';
    state.code = o.code || '';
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
    trialSub: trialSub,
    addMonths: addMonths,
    fmtDate: fmtDate,
    money: money,
    waLink: waLink,
    check: check,
    lock: lock,
    hide: hide
  };
})();

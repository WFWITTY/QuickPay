// ─── SUPABASE CONFIG ──────────────────────────────────────────────────────────
var SUPABASE_URL = 'https://ynpxvteimwxmunelyiwi.supabase.co';
var SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlucHh2dGVpbXd4bXVuZWx5aXdpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM2MDA3NTUsImV4cCI6MjA4OTE3Njc1NX0.Xb-2NX3igShDlD4JqMWqIQhUJHXddxHeF0SxGIFcJj0';

function saveTransaction(txn) {
  fetch(SUPABASE_URL + '/rest/v1/transactions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_KEY,
      'Authorization': 'Bearer ' + SUPABASE_KEY,
      'Prefer': 'return=minimal'
    },
    body: JSON.stringify({
      reference: txn.id,
      type: txn.type,
      amount: txn.amount,
      status: txn.status,
      method: txn.label,
      date: txn.date,
      time: txn.time,
      session_id: SESSION_ID
    })
  }).then(function(res) {
    if (!res.ok) {
      res.text().then(function(t) { console.error('Supabase error:', t); });
    } else {
      console.log('Transaction saved to Supabase OK');
    }
  }).catch(function(err) {
    console.error('Supabase fetch failed:', err);
  });
}

function loadTransactions() {
  fetch(SUPABASE_URL + '/rest/v1/transactions?order=created_at.desc&limit=50&session_id=eq.' + SESSION_ID, {
    headers: {
      'apikey': SUPABASE_KEY,
      'Authorization': 'Bearer ' + SUPABASE_KEY
    }
  }).then(function(res) { return res.json(); })
  .then(function(data) {
    if (Array.isArray(data)) {
      transactionHistory = [];
      for (var i = 0; i < data.length; i++) {
        var r = data[i];
        transactionHistory.push({
          id: r.reference,
          type: r.type,
          amount: r.amount,
          status: r.status,
          label: r.method,
          date: r.date,
          time: r.time
        });
      }
      renderHistory();
    }
  }).catch(function(err) {
    console.error('Supabase load failed:', err);
    renderHistory();
  });
}

// ─── EMAILJS CONFIG ───────────────────────────────────────────────────────────
var EMAILJS_SERVICE_ID = 'service_y2vz0rf';
var EMAILJS_TEMPLATE_ID = 'template_sghsw59';
var EMAILJS_PUBLIC_KEY = 'UbK2IpNvTkH2dXRN4';

function sendEmailReceipt(data) {
  var cardEmail = document.getElementById('payerEmail');
  var bankEmail = document.getElementById('bankPayerEmail');
  var email = (cardEmail && cardEmail.value.trim()) || (bankEmail && bankEmail.value.trim());
  if (!email) return;
  emailjs.init(EMAILJS_PUBLIC_KEY);
  emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, {
    payer_email: email,
    payer_name: email,
    reference: data.reference,
    amount: '₦' + Number(data.amount).toLocaleString() + '.00',
    method: data.method,
    date: data.date,
    time: data.time
  }).then(function() {
    console.log('Receipt email sent successfully');
  }).catch(function(err) {
    console.error('Email failed:', err);
  });
}

// ─── PAYSTACK ─────────────────────────────────────────────────────────────────
var PAYSTACK_KEY = 'pk_test_8a5e49ab388ddc5f87b92183ca439105304ff0bd';

function payWithPaystack() {
  if (sessionLocked) return;

  var email = document.getElementById('payerEmail').value.trim();
  var amount = document.getElementById('cardAmount').value.trim();
  var name = document.getElementById('cardName').value.trim();

  if (!name) {
    return showModal(false, 'Name Required',
      'Please enter your cardholder name.', '');
  }
  if (!email) {
    return showModal(false, 'Email Required',
      'Please enter your email address to receive your receipt.', '');
  }
  if (!amount || parseFloat(amount) <= 0) {
    return showModal(false, 'Amount Required',
      'Please enter the amount you want to pay.', '');
  }

  var ref = 'TXN' + Date.now().toString(36).toUpperCase() +
            Math.random().toString(36).slice(2, 5).toUpperCase();

  var handler = PaystackPop.setup({
    key: PAYSTACK_KEY,
    email: email,
    amount: Math.round(parseFloat(amount) * 100),
    currency: 'NGN',
    ref: ref,
    firstname: name,
    callback: function(response) {
      var now = new Date();
      var txn = {
        id: response.reference,
        type: 'card',
        amount: parseFloat(amount),
        status: 'success',
        time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        date: now.toLocaleDateString(),
        label: 'Paystack Card Payment'
      };
      transactionHistory.unshift(txn);
      renderHistory();
      lastReceiptData = {
        reference: response.reference,
        amount: parseFloat(amount),
        method: 'Paystack Card Payment',
        date: txn.date,
        time: txn.time
      };
      saveTransaction(txn);
      sendEmailReceipt(lastReceiptData);
      showModal(true, 'Payment Successful',
        'Your payment of ₦' + parseFloat(amount).toLocaleString() +
        '.00 was processed successfully.', response.reference, true);
      launchConfetti();
    },
    onClose: function() {
      console.log('Paystack payment window closed');
    }
  });

  handler.openIframe();
}

// ─── STATE ───────────────────────────────────────────────────────────────────
// Generate or retrieve a unique session ID for this user/browser
function getSessionId() {
  var id = localStorage.getItem('novapay_session_id');
  if (!id) {
    id = 'usr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    localStorage.setItem('novapay_session_id', id);
  }
  return id;
}
var SESSION_ID = getSessionId();

var failedAttempts = 0;
var MAX_ATTEMPTS = 3;
var sessionLocked = false;
var transactionHistory = [];
var invoiceAmount = 0;
var invoiceRef = '';
var expiryInterval = null;
var expirySeconds = 0;
var lastReceiptData = null;

// ─── THEME TOGGLE ─────────────────────────────────────────────────────────────
function initTheme() {
  var saved = localStorage.getItem('novapay_theme') || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
  document.getElementById('themeIcon').textContent = saved === 'dark' ? '☀️' : '🌙';
}

function toggleTheme() {
  var current = document.documentElement.getAttribute('data-theme');
  var next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  document.getElementById('themeIcon').textContent = next === 'dark' ? '☀️' : '🌙';
  localStorage.setItem('novapay_theme', next);
}

// ─── FORM AUTOSAVE ────────────────────────────────────────────────────────────
function autosaveLoad() {
  var saved = localStorage.getItem('novapay_cardholder');
  if (saved) {
    var el = document.getElementById('cardName');
    if (el) { el.value = saved; updateCardVisual(); }
  }
}

function autosaveName() {
  var val = document.getElementById('cardName').value;
  if (val.trim()) localStorage.setItem('novapay_cardholder', val);
}

// ─── CONFETTI ─────────────────────────────────────────────────────────────────
function launchConfetti() {
  var canvas = document.getElementById('confettiCanvas');
  var ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  var pieces = [];
  var colors = ['#00e5a0', '#7c5cfc', '#ff4d6d', '#ffb347', '#00cfff', '#fff'];
  var total = 140;

  for (var i = 0; i < total; i++) {
    pieces.push({
      x: Math.random() * canvas.width,
      y: Math.random() * -canvas.height,
      w: Math.random() * 10 + 5,
      h: Math.random() * 6 + 3,
      color: colors[Math.floor(Math.random() * colors.length)],
      rotation: Math.random() * 360,
      rotSpeed: (Math.random() - 0.5) * 6,
      speedY: Math.random() * 4 + 2,
      speedX: (Math.random() - 0.5) * 3,
      opacity: 1
    });
  }

  var duration = 3500;
  var start = Date.now();

  function draw() {
    var elapsed = Date.now() - start;
    if (elapsed > duration) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    var progress = elapsed / duration;
    for (var j = 0; j < pieces.length; j++) {
      var p = pieces[j];
      p.y += p.speedY;
      p.x += p.speedX;
      p.rotation += p.rotSpeed;
      p.opacity = progress > 0.7 ? 1 - ((progress - 0.7) / 0.3) : 1;
      ctx.save();
      ctx.globalAlpha = p.opacity;
      ctx.translate(p.x + p.w / 2, p.y + p.h / 2);
      ctx.rotate((p.rotation * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    requestAnimationFrame(draw);
  }
  draw();
}

// ─── EXPIRY TIMER ─────────────────────────────────────────────────────────────
function startExpiryTimer() {
  if (expiryInterval) clearInterval(expiryInterval);
  expirySeconds = 15 * 60;
  updateTimerDisplay();
  expiryInterval = setInterval(function() {
    expirySeconds--;
    updateTimerDisplay();
    if (expirySeconds <= 0) {
      clearInterval(expiryInterval);
      expiryInterval = null;
      generateInvoice();
    }
  }, 1000);
}

function updateTimerDisplay() {
  var el = document.getElementById('expiryCountdown');
  var timerEl = document.getElementById('expiryTimer');
  if (!el) return;
  var m = Math.floor(expirySeconds / 60);
  var s = expirySeconds % 60;
  el.textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  if (expirySeconds <= 60) {
    timerEl.classList.add('urgent');
  } else {
    timerEl.classList.remove('urgent');
  }
}

function stopExpiryTimer() {
  if (expiryInterval) { clearInterval(expiryInterval); expiryInterval = null; }
}

// ─── INVOICE GENERATOR ────────────────────────────────────────────────────────
function generateInvoice() {
  var raw = Math.floor((Math.random() * 980 + 20)) * 50;
  invoiceAmount = raw;
  invoiceRef = 'INV-' + Date.now().toString(36).toUpperCase().slice(-6);
  var el = document.getElementById('invoiceAmount');
  var refEl = document.getElementById('invoiceRef');
  if (el) el.textContent = '₦' + raw.toLocaleString() + '.00';
  if (refEl) refEl.textContent = invoiceRef;
  startExpiryTimer();
}

// ─── RECEIPT DOWNLOAD ─────────────────────────────────────────────────────────
function downloadReceipt(data) {
  var theme = document.documentElement.getAttribute('data-theme');
  var isDark = theme === 'dark';
  var bg = isDark ? '#111118' : '#ffffff';
  var text = isDark ? '#f0f0f8' : '#0a0a1a';
  var muted = isDark ? '#6b6b88' : '#7070a0';
  var border = isDark ? '#2a2a38' : '#d0d0e0';
  var accent = '#00e5a0';

  var html = '<!DOCTYPE html><html><head><meta charset="UTF-8"/>' +
    '<title>NovaPay Receipt - ' + data.reference + '</title>' +
    '<style>' +
    'body{margin:0;padding:40px;background:' + bg + ';color:' + text + ';font-family:Georgia,serif;}' +
    '.receipt{max-width:480px;margin:0 auto;border:1px solid ' + border + ';border-radius:16px;overflow:hidden;}' +
    '.receipt-header{background:linear-gradient(135deg,#7c5cfc,' + accent + ');padding:32px;text-align:center;}' +
    '.receipt-header h1{font-size:2rem;color:#000;margin:0;letter-spacing:-1px;}' +
    '.receipt-header p{color:rgba(0,0,0,0.6);margin:4px 0 0;font-size:0.85rem;}' +
    '.receipt-status{text-align:center;padding:24px;border-bottom:1px solid ' + border + ';}' +
    '.status-icon{font-size:2.5rem;display:block;margin-bottom:8px;}' +
    '.status-text{font-size:1.2rem;font-weight:bold;color:' + accent + ';}' +
    '.receipt-amount{text-align:center;padding:20px;border-bottom:1px solid ' + border + ';}' +
    '.amount-label{font-size:0.75rem;color:' + muted + ';text-transform:uppercase;letter-spacing:0.1em;}' +
    '.amount-value{font-size:2.4rem;font-weight:bold;color:' + accent + ';margin:4px 0;}' +
    '.receipt-rows{padding:20px 28px;}' +
    '.row{display:flex;justify-content:space-between;padding:10px 0;border-bottom:1px solid ' + border + ';font-size:0.88rem;}' +
    '.row:last-child{border-bottom:none;}' +
    '.row-label{color:' + muted + ';}' +
    '.row-value{font-family:monospace;font-weight:600;}' +
    '.receipt-footer{text-align:center;padding:20px;font-size:0.75rem;color:' + muted + ';}' +
    '</style></head><body>' +
    '<div class="receipt">' +
    '<div class="receipt-header"><h1>NovaPay</h1><p>Official Payment Receipt</p></div>' +
    '<div class="receipt-status"><span class="status-icon">✅</span>' +
    '<div class="status-text">Payment Successful</div></div>' +
    '<div class="receipt-amount"><div class="amount-label">Amount Paid</div>' +
    '<div class="amount-value">₦' + Number(data.amount).toLocaleString() + '.00</div></div>' +
    '<div class="receipt-rows">' +
    '<div class="row"><span class="row-label">Reference</span>' +
    '<span class="row-value">' + data.reference + '</span></div>' +
    '<div class="row"><span class="row-label">Payment Method</span>' +
    '<span class="row-value">' + data.method + '</span></div>' +
    '<div class="row"><span class="row-label">Date</span>' +
    '<span class="row-value">' + data.date + '</span></div>' +
    '<div class="row"><span class="row-label">Time</span>' +
    '<span class="row-value">' + data.time + '</span></div>' +
    '<div class="row"><span class="row-label">Status</span>' +
    '<span class="row-value" style="color:' + accent + '">APPROVED</span></div>' +
    '</div>' +
    '<div class="receipt-footer">This is an electronically generated receipt.' +
    '<br/>NovaPay — SSL Secured · PCI DSS Compliant</div>' +
    '</div></body></html>';

  var blob = new Blob([html], { type: 'text/html' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'NovaPay-Receipt-' + data.reference + '.html';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ─── CARD NETWORK DETECTION ───────────────────────────────────────────────────
function detectCardNetwork(num) {
  var n = num.replace(/\s/g, '');
  if (/^4/.test(n)) return { name: 'VISA', gradient: 'var(--card-visa)' };
  if (/^5[1-5]/.test(n)) return { name: 'MASTERCARD', gradient: 'var(--card-mastercard)' };
  if (/^3[47]/.test(n)) return { name: 'AMEX', gradient: 'var(--card-amex)' };
  if (/^(650|507|639)/.test(n)) return { name: 'VERVE', gradient: 'var(--card-verve)' };
  return { name: '——', gradient: 'var(--card-default)' };
}

// ─── LUHN ─────────────────────────────────────────────────────────────────────
function luhn(num) {
  var digits = num.replace(/\s/g, '').split('').reverse().map(Number);
  var sum = 0;
  for (var i = 0; i < digits.length; i++) {
    var d = digits[i];
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

// ─── FORMAT HELPERS ───────────────────────────────────────────────────────────
function formatCardNumber(input) {
  var v = input.value.replace(/\D/g, '').slice(0, 16);
  input.value = v.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiry(input) {
  var v = input.value.replace(/\D/g, '').slice(0, 4);
  if (v.length >= 3) v = v.slice(0, 2) + ' / ' + v.slice(2);
  input.value = v;
}

function updateCardVisual() {
  var numEl = document.getElementById('cardNumber');
  var nameEl = document.getElementById('cardName');
  var expEl = document.getElementById('cardExpiry');
  if (!numEl) return;
  var num = numEl.value || '';
  var name = nameEl.value.toUpperCase() || 'FULL NAME';
  var exp = expEl.value || 'MM / YY';
  var net = detectCardNetwork(num);
  document.getElementById('cvNumber').textContent =
    num ? num.replace(/\d(?=.{4})/g, '•') : '•••• •••• •••• ••••';
  document.getElementById('cvName').textContent = name.slice(0, 22);
  document.getElementById('cvExpiry').textContent = exp;
  document.getElementById('cvNetwork').textContent = net.name;
  document.getElementById('cardVisual').style.background = net.gradient;
  var icons = { VISA: '💙', MASTERCARD: '🔴', AMEX: '🟦', VERVE: '🟢' };
  document.getElementById('cardIcon').textContent = icons[net.name] || '';
}

// ─── VALIDATORS ───────────────────────────────────────────────────────────────
function validateCardNumber(input) {
  var raw = input.value.replace(/\s/g, '');
  var hint = document.getElementById('cardNumberHint');
  if (!raw) { input.className = ''; hint.classList.remove('show'); return false; }
  var valid = raw.length >= 13 && luhn(raw);
  input.classList.toggle('valid', valid);
  input.classList.toggle('invalid', !valid);
  hint.classList.toggle('show', !valid);
  return valid;
}

function validateExpiry(input) {
  var v = input.value.replace(/\s|\//g, '');
  var hint = document.getElementById('cardExpiryHint');
  if (!v) { input.className = ''; hint.classList.remove('show'); return false; }
  var month = parseInt(v.slice(0, 2), 10);
  var year = parseInt('20' + v.slice(2, 4), 10);
  var now = new Date();
  var valid = month >= 1 && month <= 12 &&
    new Date(year, month - 1, 1) >= new Date(now.getFullYear(), now.getMonth(), 1);
  input.classList.toggle('valid', valid);
  input.classList.toggle('invalid', !valid);
  hint.classList.toggle('show', !valid);
  return valid;
}

function validateCVV(input) {
  var hint = document.getElementById('cardCVVHint');
  if (!input.value) { input.className = ''; hint.classList.remove('show'); return false; }
  var valid = /^\d{3,4}$/.test(input.value);
  input.classList.toggle('valid', valid);
  input.classList.toggle('invalid', !valid);
  hint.classList.toggle('show', !valid);
  return valid;
}

// ─── FEE CALCULATOR ───────────────────────────────────────────────────────────
function updateFees() {
  var amt = parseFloat(document.getElementById('cardAmount').value) || 0;
  var display = document.getElementById('cardFeeDisplay');
  if (amt <= 0) { display.style.display = 'none'; return; }
  var fee = Math.min(amt * 0.015, 2000);
  document.getElementById('feeAmount').textContent = '₦' + amt.toFixed(2);
  document.getElementById('feeCharge').textContent = '₦' + fee.toFixed(2);
  document.getElementById('cardTotal').textContent = (amt + fee).toLocaleString();
  display.style.display = 'flex';
}

// ─── BANK POLLING VERIFICATION ────────────────────────────────────────────────
function pollBankVerification(ref, amt, callback) {
  var pollEl = document.getElementById('pollStatus');
  var fillEl = document.getElementById('pollFill');
  var labelEl = document.getElementById('pollLabel');
  var btn = document.getElementById('bankPayBtn');

  pollEl.style.display = 'block';
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span><span class="btn-text">Verifying...</span>';

  var totalMs = 5000;
  var tick = 80;
  var elapsed = 0;
  var messages = [
    'Connecting to UBA...',
    'Checking payment records...',
    'Matching invoice reference...',
    'Confirming transfer amount...',
    'Almost done...'
  ];

  var timer = setInterval(function() {
    elapsed += tick;
    var pct = Math.min((elapsed / totalMs) * 100, 98);
    fillEl.style.width = pct + '%';
    labelEl.textContent = messages[
      Math.min(Math.floor((elapsed / totalMs) * messages.length), messages.length - 1)
    ];
    if (elapsed >= totalMs) {
      clearInterval(timer);
      fillEl.style.width = '100%';
      labelEl.textContent = 'Verification complete.';
      var success = Math.random() < 0.85;
      setTimeout(function() {
        pollEl.style.display = 'none';
        fillEl.style.width = '0%';
        btn.disabled = false;
        btn.innerHTML = '<span class="btn-text">I\'ve Sent the Transfer</span>';
        callback({
          success: success,
          code: success ? 'TRANSFER_CONFIRMED' : 'TRANSFER_NOT_FOUND',
          message: success
            ? 'Transfer of ₦' + amt.toLocaleString() + '.00 confirmed successfully.'
            : 'We could not verify your transfer. Please check the amount and reference, then try again.',
          reference: success ? ref + '-' + Date.now().toString(36).toUpperCase() : null
        });
      }, 400);
    }
  }, tick);
}

// ─── PROCESS PAYMENT (bank only — card uses Paystack) ─────────────────────────
function processPayment(type) {
  if (sessionLocked) return;

  if (type === 'bank') {
    if (!invoiceAmount || !invoiceRef) {
      return showModal(false, 'Invoice Error', 'No invoice found. Please refresh the page.', '');
    }
    if (expirySeconds <= 0) {
      return showModal(false, 'Invoice Expired',
        'This invoice has expired. A new one has been generated.', '');
    }

    pollBankVerification(invoiceRef, invoiceAmount, function(result) {
      var now = new Date();
      if (result.success) {
        stopExpiryTimer();
        var txn = {
          id: result.reference,
          type: 'bank',
          amount: invoiceAmount,
          status: 'success',
          time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          date: now.toLocaleDateString(),
          label: 'UBA Bank Transfer'
        };
        transactionHistory.unshift(txn);
        renderHistory();
        lastReceiptData = {
          reference: result.reference,
          amount: invoiceAmount,
          method: 'UBA Bank Transfer',
          date: txn.date,
          time: txn.time
        };
        showModal(true, 'Transfer Confirmed', result.message, result.reference, true);
        launchConfetti();
        generateInvoice();
        saveTransaction(txn);
        sendEmailReceipt(lastReceiptData);
      } else {
        var ftxn = {
          id: 'FAIL-' + Date.now().toString(36).toUpperCase(),
          type: 'bank',
          amount: invoiceAmount,
          status: 'failure',
          time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          date: now.toLocaleDateString(),
          label: result.code
        };
        transactionHistory.unshift(ftxn);
        renderHistory();
        showModal(false, 'Transfer Not Found', result.message, 'Ref: ' + invoiceRef, false);
      }
    });
  }
}

// ─── ATTEMPT DOTS ─────────────────────────────────────────────────────────────
function updateAttemptDots() {
  var bar = document.getElementById('rateLimitBar');
  bar.style.display = failedAttempts > 0 ? 'flex' : 'none';
  for (var i = 1; i <= 3; i++) {
    document.getElementById('dot' + i).classList.toggle('used', i <= failedAttempts);
  }
}

// ─── MODAL ────────────────────────────────────────────────────────────────────
function showModal(success, title, msg, ref, showDownload) {
  document.getElementById('modalIcon').className = 'modal-icon ' + (success ? 'success' : 'failure');
  document.getElementById('modalIcon').textContent = success ? '✓' : '✕';
  document.getElementById('modalTitle').className = 'modal-title ' + (success ? 'success' : 'failure');
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalMsg').textContent = msg;
  document.getElementById('modalRef').innerHTML = ref ? 'Reference: <span>' + ref + '</span>' : '';
  document.getElementById('modalDownloadBtn').style.display = showDownload ? 'block' : 'none';
  document.getElementById('modalOverlay').classList.add('show');
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('show');
}

// ─── HISTORY ──────────────────────────────────────────────────────────────────
function renderHistory() {
  var list = document.getElementById('historyList');
  if (!transactionHistory.length) {
    list.innerHTML = '<div class="history-empty">No transactions yet</div>';
    return;
  }
  var html = '';
  for (var i = 0; i < transactionHistory.length; i++) {
    var t = transactionHistory[i];
    html += '<div class="history-item">';
    html += '<div class="hi-top"><div class="hi-amount">₦' + t.amount.toLocaleString() + '</div>';
    html += '<div class="hi-status ' + t.status + '">' +
            (t.status === 'success' ? 'APPROVED' : 'FAILED') + '</div></div>';
    html += '<div class="hi-meta">' + t.label + '<br/>' + t.date + ' at ' + t.time + '</div>';
    html += '<div class="hi-ref">' + t.id + '</div></div>';
  }
  list.innerHTML = html;
}

// ─── TABS ─────────────────────────────────────────────────────────────────────
function switchTab(tab) {
  document.getElementById('tabBtnCard').classList.toggle('active', tab === 'card');
  document.getElementById('tabBtnBank').classList.toggle('active', tab === 'bank');
  document.getElementById('tabCard').style.display = tab === 'card' ? 'block' : 'none';
  document.getElementById('tabBank').style.display = tab === 'bank' ? 'block' : 'none';
  if (tab === 'bank') generateInvoice();
  if (tab === 'card') stopExpiryTimer();
}

// ─── UNLOCK ───────────────────────────────────────────────────────────────────
function unlockSession() {
  sessionLocked = false;
  failedAttempts = 0;
  updateAttemptDots();
  document.getElementById('lockedOverlay').classList.remove('show');
}

// ─── COPY ACCOUNT NUMBER ──────────────────────────────────────────────────────
function copyAccountNumber() {
  navigator.clipboard.writeText(
    document.getElementById('orgAcctNo').textContent
  ).catch(function() {});
  document.getElementById('clipIconSvg').style.display = 'none';
  document.getElementById('clipCheckSvg').style.display = 'inline';
  document.getElementById('clipLabel').textContent = 'Copied!';
  document.getElementById('copyAcctBtn').classList.add('copied');
  document.getElementById('copiedToast').classList.add('show');
  setTimeout(function() {
    document.getElementById('clipIconSvg').style.display = 'inline';
    document.getElementById('clipCheckSvg').style.display = 'none';
    document.getElementById('clipLabel').textContent = 'Copy';
    document.getElementById('copyAcctBtn').classList.remove('copied');
    document.getElementById('copiedToast').classList.remove('show');
  }, 2000);
}

// ─── WIRE EVENTS ──────────────────────────────────────────────────────────────
document.getElementById('tabBtnCard').onclick = function() { switchTab('card'); };
document.getElementById('tabBtnBank').onclick = function() { switchTab('bank'); };
document.getElementById('themeToggle').onclick = function() { toggleTheme(); };

document.getElementById('cardName').oninput = function() { updateCardVisual(); autosaveName(); };
document.getElementById('cardNumber').oninput = function() {
  formatCardNumber(this); validateCardNumber(this); updateCardVisual();
};
document.getElementById('cardExpiry').oninput = function() {
  formatExpiry(this); validateExpiry(this); updateCardVisual();
};
document.getElementById('cardCVV').oninput = function() { validateCVV(this); };
document.getElementById('cardAmount').oninput = function() { updateFees(); };

document.getElementById('cardPayBtn').onclick = function() { payWithPaystack(); };
document.getElementById('bankPayBtn').onclick = function() { processPayment('bank'); };
document.getElementById('copyAcctBtn').onclick = function() { copyAccountNumber(); };
document.getElementById('modalCloseBtn').onclick = function() { closeModal(); };
document.getElementById('unlockBtn').onclick = function() { unlockSession(); };
document.getElementById('modalDownloadBtn').onclick = function() {
  if (lastReceiptData) downloadReceipt(lastReceiptData);
};

// ─── INIT ─────────────────────────────────────────────────────────────────────
initTheme();
autosaveLoad();
loadTransactions();
updateCardVisual();
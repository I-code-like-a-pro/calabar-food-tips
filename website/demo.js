// Cort "Book a demo" page: shows the food Cort predicts, and sends the form.
// No inline scripts: the server sends a strict Content-Security-Policy.
(function () {
  'use strict';

  // Foods the team collects prices for in Calabar. A trusted food outside this
  // list (for example maize) is skipped, because families would get no tip on it.
  var COLLECTED = ['rice', 'garri', 'beans', 'yam', 'onions'];
  var NEUTRAL = "We start with the food our model predicts best. We'll tell you which one when you join.";
  var SEND_FAILED = "We couldn't send that. Please try again in a minute.";

  // ---- Which food ----

  function getJson(url) {
    return fetch(url, { headers: { Accept: 'application/json' }, cache: 'no-cache' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  function loadModel() {
    return getJson('/model/model.json').catch(function () {
      return getJson('../model/model.json');
    });
  }

  // Returns { food, right, tries } for the trusted, collected food with the best
  // record, or null.
  function bestFood(model) {
    if (!model || !Array.isArray(model.trusted) || !model.record || typeof model.record !== 'object') return null;
    var best = null;
    model.trusted.forEach(function (name) {
      var food = String(name).toLowerCase();
      if (COLLECTED.indexOf(food) === -1) return;
      var rec = model.record[food];
      if (!rec) return;
      var right = Number(rec.right);
      var tries = Number(rec.tries);
      if (!isFinite(right) || !isFinite(tries) || tries <= 0 || right < 0 || right > tries) return;
      var score = right / tries;
      if (!best || score > best.score) best = { food: food, right: right, tries: tries, score: score };
    });
    return best;
  }

  function capitalise(word) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function showFood(model) {
    var box = document.getElementById('food');
    if (!box) return;
    box.textContent = '';
    var best = bestFood(model);
    if (!best) {
      box.appendChild(el('p', 'food-neutral', NEUTRAL));
      return;
    }
    var outOfTen = Math.floor((best.right / best.tries) * 10);
    var headline = el('p', 'food-name');
    headline.appendChild(document.createTextNode('We are starting with '));
    headline.appendChild(el('strong', null, capitalise(best.food)));
    box.appendChild(headline);

    var facts = el('ul', 'food-facts');
    facts.appendChild(el('li', null, 'Right ' + outOfTen + ' times in 10 when tested on past prices'));
    var months = Number(model.monthsAhead);
    if (isFinite(months) && months > 0) {
      facts.appendChild(el('li', null, 'Predicts about ' + months + ' month' + (months === 1 ? '' : 's') + ' ahead'));
    }
    box.appendChild(facts);
    box.appendChild(el('p', 'food-note', 'Every prediction can be wrong. We always say so.'));
  }

  // ---- Form ----

  function cleanName(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function checkName(name) {
    if (!name) return 'Please type your name.';
    if (name.length < 2) return 'Your name looks too short. Please type at least 2 letters.';
    if (name.length > 80) return 'Your name is too long. Please use 80 letters or fewer.';
    return '';
  }

  // Accepts 0803 123 4567, 08031234567, +234 803 123 4567, 2348031234567
  // (also with dashes, dots or brackets). Returns +234XXXXXXXXXX or null.
  function normalisePhone(value) {
    var raw = String(value || '').trim();
    if (!/^\+?[\d\s().-]+$/.test(raw)) return null;
    var digits = raw.replace(/\D/g, '');
    var national;
    if (/^234/.test(digits)) {
      national = digits.slice(3);
      if (national.length === 11 && national.charAt(0) === '0') national = national.slice(1);
    } else if (digits.length === 11 && digits.charAt(0) === '0') {
      national = digits.slice(1);
    } else {
      return null;
    }
    // Nigerian mobile numbers: 10 digits after +234, starting 70, 71, 80, 81, 90 or 91.
    if (!/^[789][01]\d{8}$/.test(national)) return null;
    return '+234' + national;
  }

  function checkPhone(raw) {
    if (!String(raw || '').trim()) return 'Please type your phone number.';
    if (!normalisePhone(raw)) return 'That does not look like a Nigerian mobile number. Try it like this: 0803 123 4567.';
    return '';
  }

  function setError(input, errorEl, message) {
    errorEl.textContent = message;
    if (message) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  function setupForm() {
    var form = document.getElementById('demo-form');
    if (!form) return;
    var nameInput = document.getElementById('name');
    var phoneInput = document.getElementById('phone');
    var nameError = document.getElementById('name-error');
    var phoneError = document.getElementById('phone-error');
    var button = document.getElementById('submit');
    var status = document.getElementById('form-status');
    var thanks = document.getElementById('thanks');
    var thanksText = document.getElementById('thanks-text');
    var sending = false;

    // Re-check a field once the visitor leaves it, and clear errors as they fix it.
    nameInput.addEventListener('blur', function () {
      if (nameInput.value) setError(nameInput, nameError, checkName(cleanName(nameInput.value)));
    });
    phoneInput.addEventListener('blur', function () {
      if (phoneInput.value) setError(phoneInput, phoneError, checkPhone(phoneInput.value));
    });
    nameInput.addEventListener('input', function () {
      if (nameError.textContent && !checkName(cleanName(nameInput.value))) setError(nameInput, nameError, '');
    });
    phoneInput.addEventListener('input', function () {
      if (phoneError.textContent && !checkPhone(phoneInput.value)) setError(phoneInput, phoneError, '');
    });

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      if (sending) return;
      status.textContent = '';
      status.classList.remove('is-error');

      var name = cleanName(nameInput.value);
      var nameMsg = checkName(name);
      var phoneMsg = checkPhone(phoneInput.value);
      setError(nameInput, nameError, nameMsg);
      setError(phoneInput, phoneError, phoneMsg);
      if (nameMsg) { nameInput.focus(); return; }
      if (phoneMsg) { phoneInput.focus(); return; }

      var phone = normalisePhone(phoneInput.value);
      sending = true;
      button.disabled = true;
      button.textContent = 'Sending…';

      fetch('/api/book-demo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name: name, phone: phone })
      }).then(function (res) {
        if (res.ok) {
          var firstName = name.split(' ')[0];
          thanksText.textContent = 'Thanks, ' + firstName + ". We'll message you on WhatsApp soon.";
          form.hidden = true;
          thanks.hidden = false;
          thanks.focus();
          return;
        }
        var type = res.headers.get('Content-Type') || '';
        if (res.status === 400 && type.indexOf('application/json') !== -1) {
          return res.json().then(function (body) {
            var msg = body && typeof body.error === 'string' && body.error.trim() ? body.error.trim() : SEND_FAILED;
            fail(msg);
          }, function () { fail(SEND_FAILED); });
        }
        fail(SEND_FAILED);
      }).catch(function () {
        fail(SEND_FAILED);
      });
    });

    function fail(message) {
      status.textContent = message;
      status.classList.add('is-error');
      done();
    }

    function done() {
      sending = false;
      button.disabled = false;
      button.textContent = 'Book my demo';
    }
  }

  function start() {
    setupForm();
    loadModel().then(showFood).catch(function () { showFood(null); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();

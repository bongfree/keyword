(function () {
  var trending = { google: null, realtime: null };
  var currentTab = 'realtime';
  var box = document.getElementById('trendingBox');
  var sourceEl = document.getElementById('trendingSource');
  var textarea = document.getElementById('keywords');
  var countEl = document.getElementById('kwCount');
  var chipsEl = document.getElementById('kwChips');
  var clearBtn = document.getElementById('clearKeywords');
  var savePresetBtn = document.getElementById('savePreset');
  var presetListEl = document.getElementById('presetList');
  var MAX_KEYWORDS = 20;
  var PRESET_KEY = 'keyword.oglab.presets.v1';
  var sourceNotes = {
    realtime: '출처: 시그널(signal.bz) · 네이버 검색어 기반 실시간 집계',
    google: '출처: Google Trends 한국 일간 급상승 검색어 RSS'
  };

  // Cloudflare Pages Functions는 요청당 서브요청 수와 시간이 제한되어 있어
  // 키워드를 4개씩 끊어 순차 요청합니다.
  var BATCH_SIZE = 4;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function parseKeywords(value) {
    return String(value == null ? '' : value).split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function currentKeywords() {
    return parseKeywords(textarea.value);
  }
  function renderKeywordUI() {
    var list = currentKeywords();
    if (countEl) {
      countEl.textContent = list.length + ' / ' + MAX_KEYWORDS;
      countEl.classList.toggle('over', list.length > MAX_KEYWORDS);
      countEl.title = list.length > MAX_KEYWORDS
        ? '키워드는 최대 ' + MAX_KEYWORDS + '개까지 조회됩니다. 앞의 ' + MAX_KEYWORDS + '개만 조회됩니다.'
        : '';
    }
    if (clearBtn) clearBtn.disabled = textarea.value === '';
    if (chipsEl) {
      chipsEl.innerHTML = list.map(function (kw, i) {
        return '<span class="kw-chip"><span class="kw-chip-text">' + esc(kw) + '</span>'
          + '<button type="button" data-index="' + i + '" aria-label="' + esc(kw) + ' 삭제" title="삭제">×</button></span>';
      }).join('');
    }
  }
  function syncInput() {
    renderKeywordUI();
    renderTrending();
  }
  function removeKeywordAt(index) {
    var list = currentKeywords();
    if (index < 0 || index >= list.length) return;
    list.splice(index, 1);
    textarea.value = list.join('\n');
    syncInput();
  }
  function toggleKeyword(kw) {
    var list = currentKeywords();
    var i = list.indexOf(kw);
    if (i >= 0) list.splice(i, 1);
    else { if (list.length >= MAX_KEYWORDS) { alert('키워드는 최대 ' + MAX_KEYWORDS + '개까지 넣을 수 있습니다.'); return; } list.push(kw); }
    textarea.value = list.join('\n');
    syncInput();
  }
  function renderTrending() {
    if (sourceEl) sourceEl.textContent = sourceNotes[currentTab] || '';
    var items = trending[currentTab];
    if (!items) { box.innerHTML = '<p class="empty">이 목록을 가져오지 못했습니다. 새로고침을 눌러 주세요.</p>'; return; }
    var selected = currentKeywords();
    var html = '<ol class="trend-list">';
    items.forEach(function (item, idx) {
      html += '<li class="trend-item"><span class="rank">' + (idx + 1) + '</span><div>'
        + '<button type="button" class="kw' + (selected.indexOf(item.keyword) >= 0 ? ' selected' : '')
        + '" data-kw="' + esc(item.keyword) + '">' + esc(item.keyword) + '</button>';
      if (item.traffic) html += '<span class="traffic">검색 ' + esc(item.traffic) + '</span>';
      if (item.state) html += '<span class="traffic">' + esc(item.state) + '</span>';
      (item.news || []).forEach(function (n) {
        html += '<div class="news"><a href="' + esc(n.url) + '" target="_blank" rel="noopener">'
          + esc(n.title) + '</a>' + (n.source ? ' · ' + esc(n.source) : '') + '</div>';
      });
      html += '</div></li>';
    });
    box.innerHTML = html + '</ol>';
    Array.prototype.forEach.call(box.querySelectorAll('.kw'), function (btn) {
      btn.addEventListener('click', function () { toggleKeyword(btn.getAttribute('data-kw')); });
    });
  }
  function loadTrending() {
    box.innerHTML = '<p class="loading">불러오는 중…</p>';
    fetch('/api?action=trending')
      .then(function (r) { return r.json(); })
      .then(function (data) {
        trending.google = data.google;
        trending.realtime = data.realtime;
        renderTrending();
      })
      .catch(function () {
        box.innerHTML = '<p class="empty">인기 키워드를 가져오지 못했습니다. 새로고침을 눌러 주세요.</p>';
      });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (tab) {
    tab.addEventListener('click', function () {
      document.querySelectorAll('.tab').forEach(function (t) { t.classList.remove('active'); });
      tab.classList.add('active');
      currentTab = tab.getAttribute('data-tab');
      renderTrending();
    });
  });
  document.getElementById('refreshTrending').addEventListener('click', loadTrending);
  document.getElementById('addTop5').addEventListener('click', function () {
    var items = trending[currentTab] || [];
    var list = currentKeywords();
    items.slice(0, 5).forEach(function (item) {
      if (list.indexOf(item.keyword) < 0 && list.length < MAX_KEYWORDS) list.push(item.keyword);
    });
    textarea.value = list.join('\n');
    syncInput();
  });
  textarea.addEventListener('input', syncInput);
  renderKeywordUI();
  loadTrending();
  setInterval(loadTrending, 10 * 60 * 1000);

  var notes = {
    youtube: '수요 지표: 기간 필터를 적용한 검색 첫 페이지 상위 노출 영상의 조회수 합계입니다. 콘텐츠 개수는 그 표본 영상 수입니다.',
    naver: '수요 지표: 네이버 자동완성 순위입니다. 콘텐츠 개수는 기간 내 블로그 검색결과 건수입니다.',
    instagram: '인스타그램은 공개 API가 없어 자동 조회가 되지 않습니다. 해시태그 링크로 직접 확인해 주세요.'
  };
  var platformSel = document.getElementById('platform');
  var noteEl = document.getElementById('demandNote');
  function updateNote() { noteEl.textContent = notes[platformSel.value]; }
  platformSel.addEventListener('change', updateNote);
  updateNote();

  var resultBox = document.getElementById('resultBox');

  function renderResults(results, errorMessage) {
    if (!results.length) {
      resultBox.innerHTML = '<p class="empty">' + esc(errorMessage || '조회에 실패했습니다.') + '</p>';
      return;
    }
    var rows = results.slice().sort(function (a, b) { return (b.demand || 0) - (a.demand || 0); });
    var html = '<div class="table-wrap"><table><thead><tr><th scope="col">키워드</th><th scope="col">콘텐츠 개수</th><th scope="col">검색 수요 지표</th><th scope="col">연관 키워드</th></tr></thead><tbody>';
    rows.forEach(function (r) {
      html += '<tr><td data-label="키워드"><strong>' + esc(r.keyword) + '</strong>'
        + (r.link ? ' <a href="' + esc(r.link) + '" target="_blank" rel="noopener">열기</a>' : '')
        + (r.note ? '<div class="note">' + esc(r.note) + '</div>' : '')
        + (r.error ? '<div class="note">' + esc(r.error) + '</div>' : '');
      (r.top || []).forEach(function (v) {
        html += '<div class="top-video"><a href="' + esc(v.url) + '" target="_blank" rel="noopener">'
          + esc(v.title) + '</a>' + (v.views ? ' · ' + esc(v.views) : '') + '</div>';
      });
      html += '</td>'
        + '<td data-label="콘텐츠 개수">' + (r.content_count == null ? '확인 불가' : Number(r.content_count).toLocaleString('ko-KR')) + '</td>'
        + '<td data-label="검색 수요">' + esc(r.demand_label || '-') + '</td>'
        + '<td data-label="연관 키워드" class="related">'
        + (r.related && r.related.length
            ? r.related.map(function (k) { return '<button type="button" data-kw="' + esc(k) + '">' + esc(k) + '</button>'; }).join('')
            : '-')
        + '</td></tr>';
    });
    html += '</tbody></table></div>';
    if (errorMessage) html += '<p class="note">' + esc(errorMessage) + '</p>';
    resultBox.innerHTML = html;
    Array.prototype.forEach.call(resultBox.querySelectorAll('.related button'), function (b) {
      b.addEventListener('click', function () { toggleKeyword(b.getAttribute('data-kw')); });
    });
  }

  function requestBatch(keywords) {
    var body = new URLSearchParams({
      platform: platformSel.value,
      period: document.getElementById('period').value,
      keywords: keywords.join('\n')
    });
    return fetch('/api?action=lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: body
    }).then(function (r) {
      if (!r.ok) throw new Error('조회 서버가 응답하지 않았습니다. (HTTP ' + r.status + ')');
      return r.json();
    }).then(function (data) {
      if (!data.ok) throw new Error(data.error || '조회에 실패했습니다.');
      return data.results || [];
    });
  }

  document.getElementById('runLookup').addEventListener('click', function () {
    var btn = this;
    var allKeywords = currentKeywords();
    if (!allKeywords.length) { alert('키워드를 1개 이상 입력해 주세요.'); return; }
    if (btn.disabled) return;
    btn.disabled = true;

    var total = allKeywords.length;
    var results = [];
    var failure = '';
    var index = 0;

    function next() {
      if (index >= total) {
        renderResults(results, failure);
        btn.disabled = false;
        btn.textContent = '조회하기';
        return;
      }
      btn.textContent = '조회 중… (' + index + '/' + total + ')';
      var chunk = allKeywords.slice(index, index + BATCH_SIZE);
      index += chunk.length;
      requestBatch(chunk)
        .then(function (batchResults) {
          results = results.concat(batchResults);
          renderResults(results);
          next();
        })
        .catch(function (err) {
          failure = '일부 키워드를 조회하지 못했습니다: ' + (err && err.message ? err.message : '알 수 없는 오류');
          renderResults(results, failure);
          btn.disabled = false;
          btn.textContent = '조회하기';
        });
    }
    next();
  });

  // --- 입력창 도구: 전체 비우기 · 키워드 칩 삭제 · 프리셋(localStorage) ---
  if (chipsEl) {
    chipsEl.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('button[data-index]') : null;
      if (!btn) return;
      removeKeywordAt(Number(btn.getAttribute('data-index')));
    });
  }
  if (clearBtn) {
    clearBtn.addEventListener('click', function () {
      if (textarea.value === '') return;
      textarea.value = '';
      syncInput();
      textarea.focus();
    });
  }

  function loadPresets() {
    try {
      var raw = localStorage.getItem(PRESET_KEY);
      if (!raw) return [];
      var data = JSON.parse(raw);
      if (!Array.isArray(data)) return [];
      return data.filter(function (p) { return p && typeof p.name === 'string' && Array.isArray(p.keywords); })
        .map(function (p, i) {
          return {
            id: String(p.id || ('p' + i)),
            name: p.name,
            keywords: p.keywords.map(function (k) { return String(k).trim(); }).filter(Boolean)
          };
        });
    } catch (e) { return []; }
  }
  function savePresets(list) {
    try { localStorage.setItem(PRESET_KEY, JSON.stringify(list)); return true; }
    catch (e) { alert('프리셋을 저장하지 못했습니다. 브라우저 저장 공간을 확인해 주세요.'); return false; }
  }
  var presets = loadPresets();
  function renderPresets() {
    if (!presetListEl) return;
    presetListEl.innerHTML = presets.map(function (p) {
      return '<span class="preset-chip">'
        + '<button type="button" class="preset-load" data-preset="' + esc(p.id) + '" title="이 프리셋을 입력창에 불러오기">' + esc(p.name) + '<span class="preset-n">' + p.keywords.length + '개</span></button>'
        + '<button type="button" class="preset-del" data-del="' + esc(p.id) + '" aria-label="' + esc(p.name) + ' 프리셋 삭제" title="프리셋 삭제">×</button>'
        + '</span>';
    }).join('');
  }
  if (presetListEl) {
    presetListEl.addEventListener('click', function (e) {
      var del = e.target && e.target.closest ? e.target.closest('button[data-del]') : null;
      if (del) {
        var did = del.getAttribute('data-del');
        var target = presets.filter(function (p) { return p.id === did; })[0];
        if (!target) return;
        if (window.confirm('‘' + target.name + '’ 프리셋을 삭제할까요?')) {
          presets = presets.filter(function (p) { return p.id !== did; });
          if (savePresets(presets)) renderPresets();
        }
        return;
      }
      var load = e.target && e.target.closest ? e.target.closest('button[data-preset]') : null;
      if (!load) return;
      var pid = load.getAttribute('data-preset');
      var preset = presets.filter(function (p) { return p.id === pid; })[0];
      if (!preset) return;
      textarea.value = preset.keywords.join('\n');
      syncInput();
    });
  }
  if (savePresetBtn) {
    savePresetBtn.addEventListener('click', function () {
      var list = currentKeywords();
      if (!list.length) { alert('먼저 키워드를 입력해 주세요.'); return; }
      var defaultName = list[0] + (list.length > 1 ? ' 외 ' + (list.length - 1) + '개' : '');
      var name = window.prompt('프리셋 이름을 입력해 주세요. (' + list.length + '개 키워드)', defaultName);
      if (name === null) return;
      name = name.trim();
      if (!name) { alert('프리셋 이름을 입력해 주세요.'); return; }
      if (name.length > 40) name = name.slice(0, 40);
      var existing = presets.filter(function (p) { return p.name === name; })[0];
      if (existing) {
        if (!window.confirm('‘' + name + '’ 프리셋이 이미 있습니다. 새 키워드로 덮어쓸까요?')) return;
        existing.keywords = list.slice();
      } else {
        presets.push({
          id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          name: name,
          keywords: list.slice()
        });
      }
      if (savePresets(presets)) renderPresets();
    });
  }
  renderPresets();
})();

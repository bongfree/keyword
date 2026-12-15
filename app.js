(function () {
  var trending = { google: null, realtime: null };
  var currentTab = 'google';
  var box = document.getElementById('trendingBox');
  var textarea = document.getElementById('keywords');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function currentKeywords() {
    return textarea.value.split(/[\n,]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function toggleKeyword(kw) {
    var list = currentKeywords();
    var i = list.indexOf(kw);
    if (i >= 0) list.splice(i, 1);
    else { if (list.length >= 20) { alert('키워드는 최대 20개까지 넣을 수 있습니다.'); return; } list.push(kw); }
    textarea.value = list.join('\n');
    renderTrending();
  }
  function renderTrending() {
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
    fetch('api.php?action=trending')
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
      if (list.indexOf(item.keyword) < 0 && list.length < 20) list.push(item.keyword);
    });
    textarea.value = list.join('\n');
    renderTrending();
  });
  textarea.addEventListener('input', renderTrending);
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

  document.getElementById('runLookup').addEventListener('click', function () {
    var btn = this;
    var resultBox = document.getElementById('resultBox');
    if (!currentKeywords().length) { alert('키워드를 1개 이상 입력해 주세요.'); return; }
    btn.disabled = true;
    btn.textContent = '조회 중… (키워드 수에 따라 시간이 걸립니다)';
    var body = new URLSearchParams({
      platform: platformSel.value,
      period: document.getElementById('period').value,
      keywords: textarea.value
    });
    fetch('api.php?action=lookup', { method: 'POST', body: body })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data.ok) { resultBox.innerHTML = '<p class="empty">' + esc(data.error || '조회에 실패했습니다.') + '</p>'; return; }
        var rows = data.results.slice().sort(function (a, b) { return (b.demand || 0) - (a.demand || 0); });
        var html = '<table><thead><tr><th>키워드</th><th>콘텐츠 개수</th><th>검색 수요 지표</th><th>연관 키워드</th></tr></thead><tbody>';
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
        resultBox.innerHTML = html + '</tbody></table>';
        Array.prototype.forEach.call(resultBox.querySelectorAll('.related button'), function (b) {
          b.addEventListener('click', function () { toggleKeyword(b.getAttribute('data-kw')); });
        });
      })
      .catch(function () {
        resultBox.innerHTML = '<p class="empty">조회 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.</p>';
      })
      .then(function () { btn.disabled = false; btn.textContent = '조회하기'; });
  });
})();

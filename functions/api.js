// Cloudflare Pages Function — /api
// 기존 api.php(카페24 PHP 호스팅용)를 Workers 런타임(Web Standard API)으로 옮긴 구현입니다.
// 절대 검색량은 플랫폼이 공개하지 않으므로, 수요 지표는 화면에 정의를 명시한 추정/표본 지표입니다.

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
const CACHE_TTL = 600; // 인기 키워드 10분 캐시
const MAX_KEYWORDS = 20;

/* ---------- 공통 ---------- */

// 숫자 표기 (런타임 로케일 데이터가 없어도 동작하도록)
function formatNumber(n) {
  try {
    return Number(n).toLocaleString('ko-KR');
  } catch (e) {
    return String(n);
  }
}

function jsonResponse(data, extraHeaders) {
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: Object.assign(
      {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
      extraHeaders || {}
    ),
  });
}

// 한국 시간(KST) 기준 'YYYY-MM-DD'
function kstDate(offsetDays) {
  const days = offsetDays || 0;
  const t = Date.now() + 9 * 3600 * 1000 + days * 86400 * 1000;
  return new Date(t).toISOString().slice(0, 10);
}

// 한국 시간(KST) 기준 'YYYY-MM-DD HH:MM:SS'
function kstTimestamp() {
  const t = Date.now() + 9 * 3600 * 1000;
  return new Date(t).toISOString().slice(0, 19).replace('T', ' ');
}

// PHP의 http_get() 대응: 타임아웃·리다이렉트·UA·Accept-Language 처리, 실패 시 null
async function httpGet(url, options) {
  const opts = options || {};
  const timeout = opts.timeout || 12000;
  const controller = new AbortController();
  const timer = setTimeout(function () {
    controller.abort();
  }, timeout);
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: Object.assign(
        {
          'User-Agent': UA,
          'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.5',
          Accept: '*/*',
        },
        opts.headers || {}
      ),
    });
    if (!res.ok) return null;
    return await res.text();
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// 네이버 섹션 블로그는 간헐적으로 첫 요청이 늘어지는 경우가 있어 한 번만 다시 시도합니다.
async function httpGetWithRetry(url, options) {
  const first = await httpGet(url, options);
  if (first !== null) return first;
  const second = Object.assign({}, options, { timeout: 5000 });
  return httpGet(url, second);
}

/* ---------- XML / entity 처리 (Workers에는 DOMParser가 없음) ---------- */

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  middot: '·',
  hellip: '…',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201C',
  rdquo: '\u201D',
  copy: '\u00A9',
  trade: '\u2122',
  deg: '\u00B0',
  times: '\u00D7',
  '#39': "'",
};

function decodeEntities(input) {
  let s = String(input == null ? '' : input);
  // CDATA는 내용만 남깁니다.
  s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  // 숫자 엔티티 (10진/16진)
  s = s.replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) {
    const code = parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  });
  s = s.replace(/&#(\d+);/g, function (_, dec) {
    const code = parseInt(dec, 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  });
  // 이름 엔티티 (모르는 것은 그대로 둡니다)
  s = s.replace(/&([a-zA-Z][a-zA-Z0-9]*|#39);/g, function (whole, name) {
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name) ? NAMED_ENTITIES[name] : whole;
  });
  // RSS 제목에 섞여 들어온 태그 제거
  s = s.replace(/<[^>]+>/g, '');
  return s.trim();
}

// 특정 태그의 첫 번째 내용을 꺼냅니다.
function pickTag(xml, tag) {
  const re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'i');
  const m = re.exec(xml);
  return m ? decodeEntities(m[1]) : '';
}

// 특정 태그 블록 전체를 꺼냅니다.
function pickBlocks(xml, tag) {
  const re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)<\\/' + tag + '>', 'gi');
  const out = [];
  let m;
  while ((m = re.exec(xml)) !== null) out.push(m[1]);
  return out;
}

/* ---------- 오늘 인기 키워드 ---------- */

// 구글 트렌드 한국 급상승 RSS (ht: 네임스페이스 태그를 문자열 파싱)
async function googleTrending() {
  const xmlText = await httpGet('https://trends.google.com/trending/rss?geo=KR', { timeout: 10000 });
  if (xmlText === null) return null;
  const itemBlocks = pickBlocks(xmlText, 'item');
  if (!itemBlocks.length) return null;
  const items = [];
  for (const block of itemBlocks) {
    const keyword = pickTag(block, 'title');
    if (!keyword) continue;
    const traffic = pickTag(block, 'ht:approx_traffic');
    const news = [];
    for (const newsBlock of pickBlocks(block, 'ht:news_item')) {
      news.push({
        title: pickTag(newsBlock, 'ht:news_item_title'),
        url: pickTag(newsBlock, 'ht:news_item_url'),
        source: pickTag(newsBlock, 'ht:news_item_source'),
      });
      if (news.length >= 2) break;
    }
    items.push({ keyword: keyword, traffic: traffic, news: news });
    if (items.length >= 10) break;
  }
  return items.length ? items : null;
}

// signal.bz 공개 집계 (네이버앱 실시간 검색어 기반)
async function realtimeKeywords() {
  const body = await httpGet('https://api.signal.bz/news/realtime', { timeout: 10000 });
  if (body === null) return null;
  let data;
  try {
    data = JSON.parse(body);
  } catch (e) {
    return null;
  }
  if (!data || !Array.isArray(data.top10) || !data.top10.length) return null;
  const items = [];
  for (const row of data.top10) {
    if (!row || typeof row !== 'object') continue;
    items.push({
      keyword: typeof row.keyword === 'string' ? row.keyword : '',
      state: typeof row.state === 'string' ? row.state : '',
    });
    if (items.length >= 10) break;
  }
  return items.length ? items : null;
}

async function handleTrending(context) {
  const origin = new URL(context.request.url).origin;
  const cacheKey = new Request(origin + '/api?action=trending', { method: 'GET' });

  let cache = null;
  try {
    cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  } catch (e) {
    cache = null;
  }

  if (cache) {
    try {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const cached = await hit.json();
        if (cached && cached.ok) return jsonResponse(Object.assign({}, cached, { cached: true }));
      }
    } catch (e) {
      /* 캐시 조회 실패는 무시하고 새로 가져옵니다. */
    }
  }

  const [google, realtime] = await Promise.all([googleTrending(), realtimeKeywords()]);
  const result = {
    ok: true,
    google: google,
    realtime: realtime,
    fetched_at: kstTimestamp(),
  };

  if (google === null && realtime === null) {
    result.ok = false;
    result.error = '인기 키워드를 가져오지 못했습니다. 잠시 후 새로고침해 주세요.';
    return jsonResponse(result);
  }

  if (cache) {
    try {
      await cache.put(
        cacheKey,
        new Response(JSON.stringify(result), {
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=' + CACHE_TTL,
          },
        })
      );
    } catch (e) {
      /* 캐시 저장 실패는 무시합니다. */
    }
  }

  return jsonResponse(result, { 'Cache-Control': 'public, max-age=' + CACHE_TTL });
}

/* ---------- 연관 키워드 (자동완성) ---------- */

async function youtubeSuggest(q) {
  const url =
    'https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&hl=ko&q=' + encodeURIComponent(q);
  const body = await httpGet(url, { timeout: 8000 });
  if (body === null) return [];
  // 응답 형식: window.google.ac.h(["키워드",[["연관어",0],...],...])
  const text = body.trim();
  const start = text.indexOf('(');
  const end = text.lastIndexOf(')');
  if (start < 0 || end <= start) return [];
  let data;
  try {
    data = JSON.parse(text.slice(start + 1, end));
  } catch (e) {
    return [];
  }
  if (!Array.isArray(data) || !Array.isArray(data[1])) return [];
  const out = [];
  for (const row of data[1]) {
    if (Array.isArray(row) && typeof row[0] === 'string') out.push(row[0]);
    if (out.length >= 8) break;
  }
  return out;
}

async function naverSuggest(q) {
  const url =
    'https://ac.search.naver.com/nx/ac?q=' + encodeURIComponent(q) +
    '&con=0&frm=nv&ans=2&r_format=json&r_enc=UTF-8&r_unicode=0&t_koreng=1&run=2&rev=4&q_enc=UTF-8&st=100';
  const body = await httpGet(url, { timeout: 8000 });
  if (body === null) return { list: [], rank: null };
  let data;
  try {
    data = JSON.parse(body);
  } catch (e) {
    return { list: [], rank: null };
  }
  const list = [];
  let rank = null;
  // 네이버 자동완성은 "부산 맛집"처럼 띄어쓰기를 바꿔 돌려주므로 공백을 무시하고 비교합니다.
  const target = String(q).replace(/\s+/g, '').toLowerCase();
  if (data && Array.isArray(data.items) && Array.isArray(data.items[0])) {
    data.items[0].forEach(function (row, i) {
      if (Array.isArray(row) && typeof row[0] === 'string') {
        list.push(row[0]);
        if (rank === null && row[0].replace(/\s+/g, '').toLowerCase() === target) rank = i + 1;
      }
    });
  }
  return { list: list.slice(0, 8), rank: rank };
}

/* ---------- 유튜브 조회 ---------- */

// "조회수 12만회", "조회수 1.2천회", "1.2M views", "조회수 3,456회" 등
function parseViews(text) {
  const s = String(text == null ? '' : text).replace(/,/g, '');
  const m = /([0-9]+(?:\.[0-9]+)?)\s*(억|만|천|백|[KMB])?/i.exec(s);
  if (!m) return 0;
  let num = parseFloat(m[1]);
  const unit = m[2] ? m[2].toUpperCase() : '';
  if (unit === '억') num *= 100000000;
  else if (unit === '만') num *= 10000;
  else if (unit === '천') num *= 1000;
  else if (unit === '백') num *= 100;
  else if (unit === 'K') num *= 1000;
  else if (unit === 'M') num *= 1000000;
  else if (unit === 'B') num *= 1000000000;
  return Math.round(num);
}

// 마커 뒤의 JSON 객체를 문자열 상태를 고려해 중괄호 짝으로 잘라냅니다.
function extractJsonAfter(html, marker) {
  const at = html.indexOf(marker);
  if (at < 0) return null;
  const start = html.indexOf('{', at);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let p = start; p < html.length; p++) {
    const c = html[p];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
    } else if (c === '"') {
      inString = true;
    } else if (c === '{') {
      depth++;
    } else if (c === '}') {
      depth--;
      if (depth === 0) return html.slice(start, p + 1);
    }
  }
  return null;
}

async function youtubeLookup(q, period) {
  // sp: 업로드 기간 필터 (오늘/이번 주/이번 달/올해)
  const spMap = {
    today: 'EgIIAg%3D%3D',
    week: 'EgIIAw%3D%3D',
    month: 'EgIIBA%3D%3D',
    year: 'EgIIBQ%3D%3D',
    all: '',
  };
  const sp = Object.prototype.hasOwnProperty.call(spMap, period) ? spMap[period] : spMap.today;
  const url =
    'https://www.youtube.com/results?search_query=' + encodeURIComponent(q) + '&hl=ko&gl=KR' + (sp !== '' ? '&sp=' + sp : '');

  const [html, related] = await Promise.all([httpGet(url, { timeout: 12000 }), youtubeSuggest(q)]);

  if (html === null) {
    return {
      keyword: q,
      ok: false,
      error: '유튜브 결과를 가져오지 못했습니다.',
      related: related,
      link: url,
    };
  }

  let count = 0;
  let views = 0;
  const top = [];
  const raw = extractJsonAfter(html, 'ytInitialData');
  if (raw) {
    let data = null;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      data = null;
    }
    if (data) {
      // 문서 순서를 지키도록 자식을 역순으로 쌓아 pop 시 정순 방문
      const stack = [data];
      while (stack.length) {
        const node = stack.pop();
        if (!node || typeof node !== 'object') continue;
        if (!Array.isArray(node) && node.videoRenderer && typeof node.videoRenderer === 'object') {
          const v = node.videoRenderer;
          count++;
          let viewText = '';
          if (v.viewCountText && typeof v.viewCountText.simpleText === 'string') viewText = v.viewCountText.simpleText;
          else if (v.shortViewCountText && typeof v.shortViewCountText.simpleText === 'string')
            viewText = v.shortViewCountText.simpleText;
          views += parseViews(viewText);
          if (top.length < 3 && v.title && Array.isArray(v.title.runs) && v.title.runs[0] && typeof v.title.runs[0].text === 'string' && typeof v.videoId === 'string') {
            top.push({
              title: v.title.runs[0].text,
              url: 'https://www.youtube.com/watch?v=' + v.videoId,
              views: viewText,
            });
          }
        }
        const children = Array.isArray(node) ? node : Object.values(node);
        for (let i = children.length - 1; i >= 0; i--) {
          const child = children[i];
          if (child && typeof child === 'object') stack.push(child);
        }
      }
    }
  }

  return {
    keyword: q,
    ok: true,
    content_count: count, // 첫 페이지 상위 노출 영상 수 (표본)
    demand: views, // 상위 노출 영상 조회수 합계 (추정)
    demand_label: '상위 영상 조회수 합계 ' + formatNumber(views),
    related: related,
    top: top,
    link: url,
  };
}

/* ---------- 네이버 조회 ---------- */

async function naverLookup(q, period) {
  const daysMap = { today: 0, week: 6, month: 29, year: 364, all: null };
  const days = Object.prototype.hasOwnProperty.call(daysMap, period) ? daysMap[period] : 0;
  const end = kstDate(0);
  const start = days === null ? '' : kstDate(-days);
  const apiUrl =
    'https://section.blog.naver.com/ajax/SearchList.naver?countPerPage=1&currentPage=1' +
    '&startDate=' + start + '&endDate=' + (days === null ? '' : end) +
    '&keyword=' + encodeURIComponent(q) + '&orderBy=sim&type=post';
  const url = 'https://section.blog.naver.com/Search/Post.naver?pageNo=1&rangeType=ALL&orderBy=sim&keyword=' + encodeURIComponent(q);

  const [body, suggest] = await Promise.all([
    httpGetWithRetry(apiUrl, {
      timeout: 9000,
      headers: {
        // 네이버는 이 헤더가 없으면 ajax 요청을 거절합니다.
        Referer: 'https://section.blog.naver.com/',
        Accept: 'application/json, text/plain, */*',
      },
    }),
    naverSuggest(q),
  ]);

  let count = null;
  let capped = false;
  if (body !== null) {
    // 응답은 ")]}',\n{...}" 형태의 JSON 보호 접두사로 시작합니다.
    const jsonText = body.trim().replace(/^\)\]\}',\s*/, '');
    try {
      const data = JSON.parse(jsonText);
      if (data && data.result && data.result.totalCount != null) {
        count = parseInt(data.result.totalCount, 10);
        if (!Number.isFinite(count)) count = null;
        else capped = count >= 1000; // 네이버 표시는 최대 1,000건까지
      }
    } catch (e) {
      count = null;
    }
  }

  const rank = suggest.rank;
  return {
    keyword: q,
    ok: true,
    content_count: count, // 기간 내 블로그 글 수 (검색결과 건수, 실패 시 null)
    demand: rank === null ? 0 : 11 - Math.min(rank, 10),
    demand_label: rank === null ? '자동완성 순위 밖' : '자동완성 ' + rank + '위',
    related: suggest.list,
    top: [],
    link: url,
    note:
      count === null
        ? '콘텐츠 개수를 가져오지 못했습니다.'
        : capped
        ? '네이버 표시는 최대 1,000건까지라 실제 글 수는 더 많을 수 있습니다.'
        : '',
  };
}

/* ---------- 인스타그램 (공개 API 없음: 가짜 숫자 금지) ---------- */

function instagramLookup(q) {
  const tag = String(q).trim().replace(/^#+/, '').replace(/\s+/g, '');
  return {
    keyword: q,
    ok: true,
    content_count: null,
    demand: 0,
    demand_label: '표본 조회 불가',
    related: [],
    top: [],
    link: 'https://www.instagram.com/explore/tags/' + encodeURIComponent(tag) + '/',
    note: '인스타그램은 공개 API가 없어 게시물 수를 자동으로 셀 수 없습니다. 링크를 눌러 해시태그 페이지에서 직접 확인해 주세요.',
  };
}

/* ---------- 조회 라우팅 ---------- */

async function handleLookup(request) {
  const text = await request.text();
  const params = new URLSearchParams(text);

  const platformRaw = params.get('platform') || 'youtube';
  const periodRaw = params.get('period') || 'today';
  const raw = params.get('keywords') || '';

  const keywords = [];
  for (const part of String(raw).split(/[\r\n,]+/)) {
    const kw = part.trim();
    if (kw !== '' && keywords.indexOf(kw) < 0) keywords.push(kw);
    if (keywords.length >= MAX_KEYWORDS) break;
  }
  if (!keywords.length) return jsonResponse({ ok: false, error: '키워드를 1개 이상 입력해 주세요.' });

  const platform = ['youtube', 'naver', 'instagram'].indexOf(platformRaw) >= 0 ? platformRaw : 'youtube';
  const period = ['today', 'week', 'month', 'year', 'all'].indexOf(periodRaw) >= 0 ? periodRaw : 'today';

  const results = [];
  if (platform === 'instagram') {
    for (const kw of keywords) results.push(instagramLookup(kw));
  } else {
    // 무료 플랜의 동시 연결/서브요청 한도를 넘지 않도록 2개씩 병렬 조회합니다.
    for (let i = 0; i < keywords.length; i += 2) {
      const slice = keywords.slice(i, i + 2);
      const batch = await Promise.all(
        slice.map(function (kw) {
          return platform === 'youtube' ? youtubeLookup(kw, period) : naverLookup(kw, period);
        })
      );
      for (const r of batch) results.push(r);
    }
  }

  return jsonResponse({ ok: true, platform: platform, period: period, results: results });
}

/* ---------- 엔트리 ---------- */

export async function onRequest(context) {
  const request = context.request;
  let action = '';
  try {
    action = new URL(request.url).searchParams.get('action') || '';
  } catch (e) {
    action = '';
  }

  try {
    if (action === 'trending') return await handleTrending(context);
    if (action === 'lookup') return await handleLookup(request);
    return jsonResponse({ ok: false, error: '알 수 없는 요청입니다.' });
  } catch (e) {
    return jsonResponse({ ok: false, error: '요청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.' });
  }
}

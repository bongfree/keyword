<?php
// 키워드 대량 조회 API (카페24 PHP 웹호스팅용, composer 불필요)
// 절대 검색량은 플랫폼이 공개하지 않으므로, 수요 지표는 화면에 정의를 명시한 추정/표본 지표입니다.
header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function http_get($url, $timeout = 12, $extraHeaders = array()) {
    $ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
    $headers = array_merge(array('Accept-Language: ko-KR,ko;q=0.9,en;q=0.5'), $extraHeaders);
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, array(
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => true,
            CURLOPT_MAXREDIRS => 5,
            CURLOPT_CONNECTTIMEOUT => 6,
            CURLOPT_TIMEOUT => $timeout,
            CURLOPT_USERAGENT => $ua,
            CURLOPT_HTTPHEADER => $headers,
            CURLOPT_ENCODING => '',
        ));
        $body = curl_exec($ch);
        $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($body === false || $code < 200 || $code >= 400) return null;
        return $body;
    }
    $headerStr = "User-Agent: $ua\r\n" . implode("\r\n", $headers) . "\r\n";
    $ctx = stream_context_create(array('http' => array(
        'timeout' => $timeout,
        'header' => $headerStr,
        'ignore_errors' => true,
    )));
    $body = @file_get_contents($url, false, $ctx);
    return ($body === false || $body === '') ? null : $body;
}

function cache_get($key, $ttl) {
    $file = sys_get_temp_dir() . '/kw_' . md5($key) . '.json';
    if (is_readable($file) && (time() - filemtime($file) < $ttl)) {
        $data = json_decode(file_get_contents($file), true);
        if (is_array($data)) return $data;
    }
    return null;
}
function cache_set($key, $data) {
    $file = sys_get_temp_dir() . '/kw_' . md5($key) . '.json';
    @file_put_contents($file, json_encode($data, JSON_UNESCAPED_UNICODE));
}

function out($data) {
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

/* ---------- 오늘 인기 키워드 ---------- */
function google_trending() {
    $xmlText = http_get('https://trends.google.com/trending/rss?geo=KR');
    if ($xmlText === null) return null;
    $prev = libxml_use_internal_errors(true);
    $xml = simplexml_load_string($xmlText);
    libxml_use_internal_errors($prev);
    if ($xml === false || !isset($xml->channel->item)) return null;
    $items = array();
    foreach ($xml->channel->item as $item) {
        $ht = $item->children('https://trends.google.com/trending/rss');
        $traffic = isset($ht->approx_traffic) ? trim((string)$ht->approx_traffic) : '';
        $news = array();
        if (isset($ht->news_item)) {
            foreach ($ht->news_item as $n) {
                $news[] = array(
                    'title' => trim((string)$n->news_item_title),
                    'url'   => trim((string)$n->news_item_url),
                    'source'=> trim((string)$n->news_item_source),
                );
                if (count($news) >= 2) break;
            }
        }
        $items[] = array(
            'keyword' => trim((string)$item->title),
            'traffic' => $traffic,
            'news' => $news,
        );
        if (count($items) >= 10) break;
    }
    return $items ? $items : null;
}

function realtime_keywords() {
    // signal.bz 공개 집계 (네이버앱 실시간 검색어 기반)
    $json = http_get('https://api.signal.bz/news/realtime');
    if ($json === null) return null;
    $data = json_decode($json, true);
    if (!is_array($data) || empty($data['top10'])) return null;
    $items = array();
    foreach ($data['top10'] as $row) {
        $items[] = array(
            'keyword' => isset($row['keyword']) ? $row['keyword'] : '',
            'state'   => isset($row['state']) ? $row['state'] : '',
        );
        if (count($items) >= 10) break;
    }
    return $items ? $items : null;
}

function handle_trending() {
    $cached = cache_get('trending', 600);
    if ($cached !== null) { $cached['cached'] = true; out($cached); }
    $result = array(
        'ok' => true,
        'google' => google_trending(),
        'realtime' => realtime_keywords(),
        'fetched_at' => date('Y-m-d H:i:s'),
    );
    if ($result['google'] === null && $result['realtime'] === null) {
        $result['ok'] = false;
        $result['error'] = '인기 키워드를 가져오지 못했습니다. 잠시 후 새로고침해 주세요.';
    } else {
        cache_set('trending', $result);
    }
    out($result);
}

/* ---------- 연관 키워드 (자동완성) ---------- */
function youtube_suggest($q) {
    $url = 'https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&hl=ko&q=' . urlencode($q);
    $body = http_get($url, 8);
    if ($body === null) return array();
    // 응답 형식: window.google.ac.h(["키워드",[["연관어",0],...],...])
    if (preg_match('/\((.*)\)\s*$/s', trim($body), $m)) {
        $data = json_decode($m[1], true);
        if (is_array($data) && isset($data[1]) && is_array($data[1])) {
            $out = array();
            foreach ($data[1] as $row) {
                if (is_array($row) && isset($row[0])) $out[] = $row[0];
            }
            return array_slice($out, 0, 8);
        }
    }
    return array();
}

function naver_suggest($q) {
    $url = 'https://ac.search.naver.com/nx/ac?q=' . urlencode($q)
        . '&con=0&frm=nv&ans=2&r_format=json&r_enc=UTF-8&r_unicode=0&t_koreng=1&run=2&rev=4&q_enc=UTF-8&st=100';
    $body = http_get($url, 8);
    if ($body === null) return array('list' => array(), 'rank' => null);
    $data = json_decode($body, true);
    $list = array(); $rank = null;
    if (is_array($data) && isset($data['items'][0]) && is_array($data['items'][0])) {
        foreach ($data['items'][0] as $i => $row) {
            if (is_array($row) && isset($row[0])) {
                $list[] = $row[0];
                if ($rank === null && mb_strtolower(trim($row[0])) === mb_strtolower(trim($q))) {
                    $rank = $i + 1;
                }
            }
        }
    }
    return array('list' => array_slice($list, 0, 8), 'rank' => $rank);
}

/* ---------- 유튜브 조회 ---------- */
function parse_views($text) {
    // "조회수 12만회", "조회수 1.2천회", "1.2M views", "조회수 3,456회" 등
    $text = str_replace(',', '', $text);
    if (preg_match('/([0-9]+(?:\.[0-9]+)?)\s*(억|만|천|백)?/', $text, $m)) {
        $num = floatval($m[1]);
        $unit = isset($m[2]) ? $m[2] : '';
        if ($unit === '억') $num *= 100000000;
        elseif ($unit === '만') $num *= 10000;
        elseif ($unit === '천') $num *= 1000;
        elseif ($unit === '백') $num *= 100;
        return (int)round($num);
    }
    if (preg_match('/([0-9]+(?:\.[0-9]+)?)\s*([KMB])/i', $text, $m)) {
        $num = floatval($m[1]);
        $u = strtoupper($m[2]);
        if ($u === 'K') $num *= 1000;
        elseif ($u === 'M') $num *= 1000000;
        elseif ($u === 'B') $num *= 1000000000;
        return (int)round($num);
    }
    return 0;
}

function youtube_lookup($q, $period) {
    // sp: 업로드 기간 필터 (오늘/이번 주/이번 달/올해)
    $spMap = array(
        'today' => 'EgIIAg%3D%3D',
        'week'  => 'EgIIAw%3D%3D',
        'month' => 'EgIIBA%3D%3D',
        'year'  => 'EgIIBQ%3D%3D',
        'all'   => '',
    );
    $sp = isset($spMap[$period]) ? $spMap[$period] : $spMap['today'];
    $url = 'https://www.youtube.com/results?search_query=' . urlencode($q) . '&hl=ko&gl=KR'
        . ($sp !== '' ? '&sp=' . $sp : '');
    $html = http_get($url, 15);
    $related = youtube_suggest($q);
    if ($html === null) {
        return array('keyword' => $q, 'ok' => false, 'error' => '유튜브 결과를 가져오지 못했습니다.',
                     'related' => $related, 'link' => $url);
    }
    $count = 0; $views = 0; $top = array();
    if (preg_match('/var ytInitialData = (\{.*?\});<\/script>/s', $html, $m)) {
        $data = json_decode($m[1], true);
        $stack = array($data);
        while ($stack) {
            $node = array_pop($stack);
            if (!is_array($node)) continue;
            if (isset($node['videoRenderer']) && is_array($node['videoRenderer'])) {
                $v = $node['videoRenderer'];
                $count++;
                $viewText = '';
                if (isset($v['viewCountText']['simpleText'])) $viewText = $v['viewCountText']['simpleText'];
                elseif (isset($v['shortViewCountText']['simpleText'])) $viewText = $v['shortViewCountText']['simpleText'];
                $views += parse_views($viewText);
                if (count($top) < 3 && isset($v['title']['runs'][0]['text'], $v['videoId'])) {
                    $top[] = array(
                        'title' => $v['title']['runs'][0]['text'],
                        'url' => 'https://www.youtube.com/watch?v=' . $v['videoId'],
                        'views' => $viewText,
                    );
                }
            }
            foreach ($node as $child) {
                if (is_array($child)) $stack[] = $child;
            }
        }
    }
    return array(
        'keyword' => $q, 'ok' => true,
        'content_count' => $count,           // 첫 페이지 상위 노출 영상 수 (표본)
        'demand' => $views,                  // 상위 노출 영상 조회수 합계 (추정)
        'demand_label' => '상위 영상 조회수 합계 ' . number_format($views),
        'related' => $related,
        'top' => $top,
        'link' => $url,
    );
}

/* ---------- 네이버 조회 ---------- */
function naver_lookup($q, $period) {
    $suggest = naver_suggest($q);
    // 블로그 검색: section.blog.naver.com ajax, 기간은 startDate/endDate
    $daysMap = array('today' => 0, 'week' => 6, 'month' => 29, 'year' => 364, 'all' => null);
    $days = array_key_exists($period, $daysMap) ? $daysMap[$period] : 0;
    $end = date('Y-m-d');
    $start = ($days === null) ? '' : date('Y-m-d', strtotime('-' . $days . ' days'));
    $apiUrl = 'https://section.blog.naver.com/ajax/SearchList.naver?countPerPage=1&currentPage=1'
        . '&startDate=' . $start . '&endDate=' . ($days === null ? '' : $end)
        . '&keyword=' . urlencode($q) . '&orderBy=sim&type=post';
    $url = 'https://section.blog.naver.com/Search/Post.naver?pageNo=1&rangeType=ALL&orderBy=sim&keyword=' . urlencode($q);
    $body = http_get($apiUrl, 15, array('Referer: https://section.blog.naver.com/'));
    $count = null; $capped = false;
    if ($body !== null) {
        $jsonText = preg_replace("/^\)\]\}',\s*/", '', trim($body));
        $data = json_decode($jsonText, true);
        if (is_array($data) && isset($data['result']['totalCount'])) {
            $count = (int)$data['result']['totalCount'];
            $capped = ($count >= 1000); // 네이버 표시는 최대 1,000건까지
        }
    }
    $rank = $suggest['rank'];
    return array(
        'keyword' => $q, 'ok' => true,
        'content_count' => $count,           // 기간 내 블로그 글 수 (검색결과 건수, 실패 시 null)
        'demand' => ($rank === null ? 0 : (11 - min($rank, 10))),
        'demand_label' => ($rank === null ? '자동완성 순위 밖' : '자동완성 ' . $rank . '위'),
        'related' => $suggest['list'],
        'top' => array(),
        'link' => $url,
        'note' => ($count === null ? '콘텐츠 개수를 가져오지 못했습니다.'
            : ($capped ? '네이버 표시는 최대 1,000건까지라 실제 글 수는 더 많을 수 있습니다.' : '')),
    );
}

/* ---------- 인스타그램 (공개 API 없음: 가짜 숫자 금지) ---------- */
function instagram_lookup($q) {
    $tag = preg_replace('/\s+/u', '', ltrim(trim($q), '#'));
    return array(
        'keyword' => $q, 'ok' => true,
        'content_count' => null,
        'demand' => 0,
        'demand_label' => '표본 조회 불가',
        'related' => array(),
        'top' => array(),
        'link' => 'https://www.instagram.com/explore/tags/' . urlencode($tag) . '/',
        'note' => '인스타그램은 공개 API가 없어 게시물 수를 자동으로 셀 수 없습니다. 링크를 눌러 해시태그 페이지에서 직접 확인해 주세요.',
    );
}

/* ---------- 라우팅 ---------- */
$action = isset($_GET['action']) ? $_GET['action'] : '';
if ($action === 'trending') {
    handle_trending();
} elseif ($action === 'lookup') {
    @set_time_limit(90);
    $platform = isset($_POST['platform']) ? $_POST['platform'] : 'youtube';
    $period = isset($_POST['period']) ? $_POST['period'] : 'today';
    $raw = isset($_POST['keywords']) ? $_POST['keywords'] : '';
    $parts = preg_split('/[\r\n,]+/u', $raw);
    $keywords = array();
    foreach ($parts as $part) {
        $kw = trim($part);
        if ($kw !== '' && !in_array($kw, $keywords, true)) $keywords[] = $kw;
        if (count($keywords) >= 20) break;
    }
    if (!$keywords) out(array('ok' => false, 'error' => '키워드를 1개 이상 입력해 주세요.'));
    if (!in_array($platform, array('youtube', 'naver', 'instagram'), true)) $platform = 'youtube';
    if (!in_array($period, array('today', 'week', 'month', 'year', 'all'), true)) $period = 'today';

    $results = array();
    foreach ($keywords as $kw) {
        if ($platform === 'youtube') $results[] = youtube_lookup($kw, $period);
        elseif ($platform === 'naver') $results[] = naver_lookup($kw, $period);
        else $results[] = instagram_lookup($kw);
    }
    out(array('ok' => true, 'platform' => $platform, 'period' => $period, 'results' => $results));
} else {
    out(array('ok' => false, 'error' => '알 수 없는 요청입니다.'));
}

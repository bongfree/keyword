<?php /* 키워드 대량 조회 - 카페24 PHP 웹호스팅용 */ ?>
<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>키워드 대량 조회</title>
<link rel="stylesheet" href="style.css">
</head>
<body>
<header>
  <h1>키워드 대량 조회</h1>
  <p class="sub">오늘 사람들이 많이 검색하는 키워드와, 플랫폼별 키워드 수요를 한 번에 확인하세요.</p>
</header>

<main>
  <section class="card">
    <div class="card-head">
      <h2>오늘 인기 키워드</h2>
      <button type="button" id="refreshTrending" class="btn small">새로고침</button>
    </div>
    <div class="tabs" role="tablist">
      <button type="button" class="tab active" data-tab="google">구글 트렌드 · 오늘</button>
      <button type="button" class="tab" data-tab="realtime">실시간 인기</button>
    </div>
    <p class="hint">키워드를 누르면 아래 조회 입력창에 추가됩니다. 다시 누르면 빠집니다.</p>
    <div id="trendingBox"><p class="loading">불러오는 중…</p></div>
    <button type="button" id="addTop5" class="btn">상위 5개 입력에 넣기</button>
  </section>

  <section class="card">
    <h2>키워드 조회</h2>
    <div class="row">
      <label>플랫폼
        <select id="platform">
          <option value="youtube">유튜브</option>
          <option value="naver">네이버</option>
          <option value="instagram">인스타그램</option>
        </select>
      </label>
      <label>기간
        <select id="period">
          <option value="today" selected>오늘</option>
          <option value="week">최근 7일</option>
          <option value="month">최근 30일</option>
          <option value="year">최근 1년</option>
          <option value="all">전체</option>
        </select>
      </label>
    </div>
    <label class="block">키워드 (줄바꿈 또는 쉼표로 구분, 최대 20개)
      <textarea id="keywords" rows="6" placeholder="예:&#10;삼국시대&#10;성산일출봉&#10;연말정산"></textarea>
    </label>
    <button type="button" id="runLookup" class="btn primary">조회하기</button>
    <p class="hint" id="demandNote"></p>
    <div id="resultBox"></div>
  </section>
</main>

<footer>
  <p>절대 검색량은 유튜브·네이버·인스타그램 모두 공개하지 않습니다. 이 사이트의 수요 지표는 아래 정의에 따른 비교용 추정/표본 지표입니다.</p>
  <ul>
    <li>유튜브: 기간 필터를 적용한 검색 첫 페이지 상위 노출 영상의 개수와 조회수 합계</li>
    <li>네이버: 자동완성 순위(수요)와 기간 내 블로그 검색결과 건수(콘텐츠 개수)</li>
    <li>인스타그램: 공개 API가 없어 자동 조회 불가 — 해시태그 링크로 직접 확인</li>
  </ul>
</footer>
<script src="app.js"></script>
</body>
</html>

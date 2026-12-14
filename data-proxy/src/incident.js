const clock = time => new Date(+new Date(time)+9*3600000).toISOString().slice(5,16).replace('T',' ');
const clean = text => String(text).replace(/[\[\]\r\n]/g,' ').trim().slice(0,90);
const labels = {
  'valuation-history':'월별 점수 자료',
  'valuation-state-recovery':'전략 상태 복원',
  'indicator-history-or-common-session':'지표 이력 또는 공통 거래일',
  BAA10Y:'BAA10Y 신용 스프레드',
};

export function incidentReport(payload) {
  const blocked = payload.evaluations.filter(item=>item.evaluation_status==='BLOCKED');
  const lines = [];
  const tickers = [...new Set(blocked.flatMap(item=>item.blocking_tickers || []))].sort();
  for (const ticker of tickers.slice(0,6)) {
    const data = payload.price_freshness?.[ticker];
    const code = String(data?.last_error || '').match(/(?:returned |HTTP )(\d{3})\b/i)?.[1];
    lines.push('• '+ (labels[ticker] || clean(ticker)) + (code ? ' · HTTP '+code : ''));
    if (!data) continue;
    lines.push('  보유 '+(data.latest_session || '없음')+' / 필요 '+data.expected_session);
    if (data.fetched_at) lines.push('  최근 수집 시도 '+clock(data.fetched_at)+' · 재시도 '+(data.retry_count || 0)+'회');
    if (data.next_refresh_at) lines.push('  서버 재수집 가능 '+clock(data.next_refresh_at)+' 이후');
  }
  if(tickers.length>6)lines.push('외 '+(tickers.length-6)+'개');
  const items = blocked.length ? blocked : payload.evaluations;
  return {blocked:!!blocked.length, ids:payload.evaluations.map(item=>item.strategy_id),
    details:lines.join('\n'), strategies:items.map(item=>'• '+clean(item.strategy_name||item.strategy_id)+' · '+(item.market_data_at||'미확인')).join('\n').slice(0,1450)};
}

export function noticeHtml(text) {
  return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/\[\[B\]\]([\s\S]*?)\[\[\/B\]\]/g,'<b>$1</b>')
    .replace(/\[\[C\]\]([\s\S]*?)\[\[\/C\]\]/g,'<code>$1</code>');
}

// Called serially by the client's recovery object. Persist only confirmed sends.
export async function updateNotice(storage, report, deliver, now=Date.now()) {
  const prior = await storage.get('incident');
  if (!prior && !report.blocked) return;
  if (prior && report.background && prior.ids.some(id=>!report.ids.includes(id))) return;
  const since = prior?.since || now;
  const duration = Math.floor((now-since)/60000);
  const status = report.failure || '최신 평가 대기';
  const problem = [status,report.details,report.strategies].filter(Boolean).join('\n');
  if(report.blocked && prior?.problem===problem) return;
  const timing = '최초 감지 '+clock(since)+' · '+(report.blocked?'갱신 ':'복구 ')+clock(now)+' (한국시간)';
  const text = report.blocked
    ? ['[투자 전략 오류]', '[[B]]'+status+'[[/B]]',timing,report.details,
      report.strategies && '[[B]]영향 전략 · 마지막 평가일[[/B]]',report.strategies,
      report.failure ? '자동 재시도 중입니다.' : '자동 복구 중입니다. 해당 전략의 새 신호는 아직 확인할 수 없습니다.'].filter(Boolean).join('\n')
    : ['[투자 전략 복구]','[[B]]평가 정상화[[/B]] · '+duration+'분 경과',timing,
      '[[B]]현재 평가 기준일[[/B]]',report.strategies,'전략 신호는 별도 알림으로 안내합니다.'].join('\n');
  if (!report.blocked) {
    await deliver(text);
    await storage.delete('incident');
    try { await deliver(text,prior.messageId); } catch { /* The original may have been deleted. */ }
    return;
  }
  let messageId = prior?.messageId;
  try {
    messageId = await deliver(text,messageId) || messageId;
  } catch(error) {
    if (!messageId || !error.missing) throw error;
    messageId = await deliver(text);
  }
  await storage.put('incident',{since,problem,messageId,ids:report.ids.length ? report.ids : prior?.ids || []});
}

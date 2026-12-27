/** Investment Strategy notification controller for a bound Google Sheet. */
const SHEETS = {SUBSCRIPTIONS: '알림 전략', PERSONAL: '개인 전략', EVENTS: '알림 이력', LOG: '실행 로그'};
const LEGACY_PRIVATE_SHEET = '비공개 전략';
const KST = 'Asia/Seoul';
const KOREAN_HOLIDAY_CALENDAR_ID = 'ko.south_korea#holiday@group.v.calendar.google.com';
const NOTIFICATION_WINDOW_START_MINUTE = 8 * 60;
const NOTIFICATION_WINDOW_END_MINUTE = 9 * 60;
let koreanHolidayCalendarCache_ = null;
const koreanHolidayCache_ = {};
let customKrxClosedDatesCache_ = null;

function spreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  return id ? SpreadsheetApp.openById(id) : null;
}

function requireSpreadsheet_() {
  const spreadsheet = spreadsheet_();
  if (!spreadsheet) throw new Error('스프레드시트에 바인딩하거나 Script Properties에 SPREADSHEET_ID를 설정하세요.');
  return spreadsheet;
}

function setupSpreadsheet() {
  const spreadsheet = requireSpreadsheet_();
  const legacy = spreadsheet.getSheetByName(LEGACY_PRIVATE_SHEET);
  if (legacy && !spreadsheet.getSheetByName(SHEETS.PERSONAL)) legacy.setName(SHEETS.PERSONAL);
  ensureSheet_(spreadsheet, SHEETS.SUBSCRIPTIONS,
    ['알림', '전략 ID', '전략명', '마지막 평가일', '상태']);
  ensureSheet_(spreadsheet, SHEETS.PERSONAL,
    ['전략 ID', '전략 YAML']);
  ensureSheet_(spreadsheet, SHEETS.EVENTS,
    ['발송 시각', '이벤트 키', '시장 기준일', '전략 ID', '전략명', '상태', '사유', '실행 일수', '목표 비중', '결과', '알림 유형', '시장 요약']);
  ensureSheet_(spreadsheet, SHEETS.LOG,
    ['실행 시각', '평가 전략 수', '발송 건수', '결과', '상세']);
  const subscriptions = spreadsheet.getSheetByName(SHEETS.SUBSCRIPTIONS);
  subscriptions.getRange('A2:A').insertCheckboxes();
  subscriptions.setFrozenRows(1);
  Object.values(SHEETS).forEach(name => spreadsheet.getSheetByName(name).setFrozenRows(1));
}

function installTriggers() {
  ensureKoreanHolidayCalendar_();
  ScriptApp.getProjectTriggers()
    .filter(trigger => trigger.getHandlerFunction() === 'runNotificationCheck')
    .forEach(trigger => ScriptApp.deleteTrigger(trigger));
  ScriptApp.newTrigger('runNotificationCheck').timeBased().everyMinutes(10).create();
}

function previewFredRecovery() {
  const items = requestEvaluations_(enabledSubscriptions_(), true);
  Logger.log('FRED_PREVIEW ' + JSON.stringify(items.map(item => ({
    id:item.strategy_id, date:item.market_data_at, status:item.evaluation_status,
    blocked:item.blocking_tickers, alerts:(item.alerts || []).map(event => event.type)
  }))));
}

function fetchBaaCsv_(now) {
  try {
    const source = UrlFetchApp.fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?id=BAA10Y', {muteHttpExceptions:true});
    if (source.getResponseCode() !== 200) throw Error('FRED HTTP ' + source.getResponseCode());
    const csv = source.getContentText().trim();
    if (!/^observation_date,BAA10Y\r?\n/.test(csv)) throw Error('Invalid BAA10Y CSV');
    return csv;
  } catch (error) {
    // ALFRED publishes a dated vintage of the same St. Louis Fed series.
    const vintage = Utilities.formatDate(now, 'America/Chicago', 'yyyy-MM-dd');
    const url = 'https://alfred.stlouisfed.org/graph/alfredgraph.csv?id=BAA10Y&vintage_date=' + vintage;
    const backup = UrlFetchApp.fetch(url, {muteHttpExceptions:true});
    if (backup.getResponseCode() !== 200) throw Error(error.message + ', ALFRED HTTP ' + backup.getResponseCode());
    const csv = backup.getContentText().trim();
    const header = 'observation_date,BAA10Y_' + vintage.replace(/-/g,'');
    if (csv.split(/\r?\n/,1)[0] !== header) throw Error('Invalid ALFRED BAA10Y vintage');
    return 'observation_date,BAA10Y' + csv.slice(header.length);
  }
}

function syncFredBaa10y() {
  const settings = PropertiesService.getScriptProperties();
  const day = kstDateKey_(new Date());
  if (settings.getProperty('FRED_SYNC_DAY') === day) return;
  try {
    const url = requiredProperty_(settings, 'EVALUATION_API_URL').replace(/\/notification-evaluations$/, '/notification-fred');
    if (!url.endsWith('/notification-fred')) throw Error('Invalid evaluation URL');
    const csv = fetchBaaCsv_(new Date());
    const reply = UrlFetchApp.fetch(url, {
      method:'post', contentType:'text/csv', muteHttpExceptions:true, followRedirects:false,
      headers:{Authorization:'Bearer ' + requiredProperty_(settings, 'EVALUATION_API_KEY')}, payload:csv
    });
    const result = JSON.parse(reply.getContentText());
    if (reply.getResponseCode() !== 200 || result.status !== 'fresh' || !result.session || !result.observation)
      throw Error('Relay HTTP ' + reply.getResponseCode() + ' ' + String(result.error || '').slice(0,120));
    settings.setProperty('FRED_SYNC_DAY', day);
    logRun_(0, 0, 'FRED_SYNCED', 'BAA10Y ' + result.observation + ' -> ' + result.session);
  } catch (error) {
    logRun_(0, 0, 'FRED_PENDING', safeError_(error));
  }
}

function runNotificationCheck() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) { Logger.log('SKIPPED_LOCKED'); return; }
  try {
    const now = new Date();
    // Keep the US series current even on a KRX holiday or an empty subscription list.
    if (withinNotificationWindow_(now) || withinRecoveryWindow_(now)) syncFredBaa10y();
    const subscriptions = enabledSubscriptions_();
    if (!subscriptions.length) {
      pauseRecovery_();
      logRun_(0,0,'SKIPPED_NO_SUBSCRIPTIONS','알림 전략 선택이 없어 자동 복구도 중지했습니다.');
      return;
    }
    if (!withinNotificationWindow_(now) && !withinRecoveryWindow_(now)) {
      logRun_(0, 0, 'SKIPPED_OUTSIDE_WINDOW', '설정된 알림 시간대 밖입니다.');
      return;
    }
    if (!isKrxTradingDay_(now)) {
      logRun_(0, 0, 'SKIPPED_KRX_CLOSED', '한국거래소 휴장일이므로 시장 평가를 다음 거래일로 미룹니다.');
      return;
    }
    const evaluations = requestEvaluations_(subscriptions);
    const pendingAlerts = [];
    const decisions = [];
    const owner = typeof Utilities.getUuid === 'function' ? Utilities.getUuid() : `run-${Date.now()}`;
    evaluations.forEach(evaluation => {
      updateSubscription_(evaluation);
      let alerts = evaluationAlerts_(evaluation);
      const receivedAlerts = alerts.length;
      alerts = alerts.filter(alert => {
        if (!eventAlreadySent_(eventKey_(alert))) return true;
        if (alert.event_id) {
          const claimed = deliveryRequest_('/notification-claims', [alert], owner).claimed || [];
          if (claimed.includes(alert.event_id)) deliveryRequest_('/notification-acks', [alert], owner);
        }
        return false;
      });
      const summary = evaluation.evaluation_status === 'BLOCKED' ? null : scheduledSummaryDue_(evaluation.scheduled_summary, now);
      const summaryDuplicate = Boolean(summary && eventAlreadySent_(eventKey_(summary)));
      const decision = {
        strategy_id: evaluation.strategy_id, market_data_at: evaluation.market_data_at,
        blocking: evaluation.failureDetails, notice_pending: evaluations.noticePending,
        received_alerts: receivedAlerts, duplicate_alerts: receivedAlerts - alerts.length,
        summary_schedule: evaluation.scheduled_summary?.summary_schedule || null,
        summary_status: !evaluation.scheduled_summary ? 'MISSING' : !summary ? 'NOT_DUE' : summaryDuplicate ? 'DUPLICATE' : 'INCLUDED',
      };
      if (summary && !summaryDuplicate) {
        const sameDate = alerts.slice().reverse().find(alert => alert.market_data_at === summary.market_data_at);
        if (sameDate) {
          sameDate.includes_summary = true;
          sameDate.coalesced_summary = summary;
          decision.summary_status = 'COALESCED';
        } else {
          alerts.push(summary);
        }
      }
      alerts.forEach(alert => {
        const datedAlert = {...alert, execution_market_date: kstDateKey_(now)};
        pendingAlerts.push(datedAlert);
      });
      decisions.push(decision);
    });
    pendingAlerts.sort((left, right) => String(left.market_data_at).localeCompare(String(right.market_data_at)));
    notificationBatches_(pendingAlerts).forEach(batch => {
      const persistent = batch.filter(event => event.event_id);
      const claimed = persistent.length ? new Set(deliveryRequest_('/notification-claims', persistent, owner).claimed || []) : new Set();
      batch = batch.filter(event => !event.event_id || claimed.has(event.event_id));
      if (!batch.length) return;
      const messageId = sendTelegram_(batch.map(event => messageFor_(event)).join('\n\n────────\n\n'));
      if (batch.some(event => event.event_id)) deliveryRequest_('/notification-acks', batch.filter(event => event.event_id), owner, messageId);
      batch.forEach(event => {
        recordEvent_(event, 'SENT');
        if (event.coalesced_summary) recordEvent_(event.coalesced_summary, 'COALESCED');
      });
    });
    const blocked = evaluations.filter(evaluation => evaluation.evaluation_status === 'BLOCKED');
    if (blocked.length && !evaluations.noticeManaged) {
      notifyFailure_('최신 평가 대기\n' + blocked.map(item => (item.strategy_name || item.strategy_id) + ' · 마지막 ' + item.market_data_at + ' · ' + (item.blocking_tickers || []).join(', ')).join('\n'));
    } else if (!blocked.length && !evaluations.noticePending) {
      notifyFailure_(null);
    }
    logRun_(subscriptions.length, pendingAlerts.length, blocked.length ? 'RECOVERING' : 'SUCCESS', JSON.stringify(decisions));
  } catch (error) {
    try { notifyFailure_('알림 평가 또는 전송을 완료하지 못했습니다.'); } catch {}
    logRun_(0, 0, 'FAILED', safeError_(error));
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function evaluationAlerts_(evaluation) {
  if (Array.isArray(evaluation.alerts)) return evaluation.alerts.slice();
  return evaluation.rebalance_required ? [{...evaluation, type: 'REBALANCE'}] : [];
}

function notificationBatches_(events) {
  const batches = [];
  let batch = [], length = 0;
  events.forEach(event => {
    const nextLength = messageFor_(event).length + (batch.length ? 6 : 0);
    // Leave room for Telegram HTML entities added by sendTelegram_.
    if (batch.length && length + nextLength > 3500) {
      batches.push(batch);
      batch = [];
      length = 0;
    }
    batch.push(event);
    length += messageFor_(event).length + (batch.length > 1 ? 6 : 0);
  });
  if (batch.length) batches.push(batch);
  return batches;
}

function sendTestMessage() {
  try {
    sendTelegram_('[투자 전략] Telegram 알림 연결을 확인했습니다.');
    logRun_(0, 1, 'TEST_SUCCESS', 'Telegram 테스트 메시지를 전송했습니다.');
    Logger.log('Telegram 테스트 메시지 전송 성공');
  } catch (error) {
    logRun_(0, 0, 'TEST_FAILED', error.message || String(error));
    Logger.log(`Telegram 테스트 메시지 전송 실패: ${error.message || String(error)}`);
    throw error;
  }
}

// Sends the current market briefing layout immediately, without changing the
// Worker-side notification snapshot or waiting for the configured schedule.
function sendScheduledSummaryTest() {
  try {
    const subscriptions = enabledSubscriptions_();
    if (!subscriptions.length) throw new Error('알림 전략 시트에서 테스트할 전략을 하나 이상 선택하세요.');
    const evaluations = requestPreviewWithSeed_(subscriptions);
    let sent = 0;
    evaluations.forEach(evaluation => {
      const summary = evaluation.scheduled_summary;
      if (!summary) return;
      sendTelegram_(messageFor_({...summary, test: true}));
      recordEvent_({...summary, test: true}, 'TEST');
      sent++;
    });
    if (!sent) throw new Error('테스트할 시장 브리핑을 만들지 못했습니다.');
    logRun_(subscriptions.length, sent, 'SUMMARY_TEST_SUCCESS', '현재 시장 기준의 정기 브리핑 테스트 전송');
  } catch (error) {
    logRun_(0, 0, 'SUMMARY_TEST_FAILED', error.message || String(error));
    throw error;
  }
}

function requestPreviewWithSeed_(subscriptions) {
  try {
    return requestEvaluations_(subscriptions, true);
  } catch (error) {
    const message = String(error?.message || error);
    if (!message.includes('notification seed is required:')) throw error;
    const missing = message.match(/notification seed is required:\s*([^"}]+)/);
    if (!missing) throw error;
    initializeNotificationStates(missing[1].split(',').map(id=>id.trim()));
    return requestEvaluations_(subscriptions, true);
  }
}

function initializeNotificationStates(onlyIds) {
  const subscriptions = enabledSubscriptions_().filter(item=>!Array.isArray(onlyIds)||onlyIds.includes(item.strategyId));
  if (!subscriptions.length) throw new Error('알림 전략 시트에서 초기화할 전략을 체크하세요.');
  const settings = PropertiesService.getScriptProperties();
  const url = requiredProperty_(settings, 'EVALUATION_API_URL').replace(/\/notification-evaluations$/, '/notification-bootstrap');
  const key = requiredProperty_(settings, 'EVALUATION_API_KEY');
  const privateYamlById = new Map(privateStrategies_(subscriptions).map(item => [item.strategy_id, item.yaml]));
  const seeded = [], failed = [];
  subscriptions.forEach(item => {
    const response = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: {Authorization: `Bearer ${key}`},
      payload: JSON.stringify({strategy_ids: [item.strategyId], client_id:notificationClientId_(), private_strategies: privateYamlById.has(item.strategyId) ? [{strategy_id: item.strategyId, yaml: privateYamlById.get(item.strategyId)}] : []}),
    });
    if (response.getResponseCode() === 200) seeded.push(...(JSON.parse(response.getContentText()).seeded || []));
    else failed.push(`${item.strategyId}: ${response.getContentText()}`);
  });
  seeded.forEach(item => updateSubscription_({strategy_id: item.strategy_id, market_data_at: item.seeded_at}));
  logRun_(subscriptions.length, 0, failed.length ? 'INITIALIZED_WITH_ERRORS' : 'INITIALIZED', [...seeded.map(item => `${item.strategy_id}: ${item.seeded_at}`), ...failed].join(', '));
  if (failed.length) throw new Error(`일부 전략 초기화에 실패했습니다. ${failed.join(' | ')}`);
}

function withinNotificationWindow_(date) {
  const parts = Utilities.formatDate(date || new Date(), KST, 'H,m').split(',').map(Number);
  const minute = parts[0] * 60 + parts[1];
  return minute >= NOTIFICATION_WINDOW_START_MINUTE && minute < NOTIFICATION_WINDOW_END_MINUTE;
}

function withinRecoveryWindow_(date) {
  const hour = Number(Utilities.formatDate(date, KST, 'H,m').split(',')[0]);
  return hour >= 9 && hour < 16;
}

function notificationClientId_() {
  return typeof ScriptApp !== 'undefined' && typeof ScriptApp.getScriptId === 'function' ? ScriptApp.getScriptId() : 'legacy';
}

function pauseRecovery_() {
  const settings=PropertiesService.getScriptProperties();
  const url=requiredProperty_(settings,'EVALUATION_API_URL').replace(/\/notification-evaluations$/,'/notification-pause');
  const response=UrlFetchApp.fetch(url,{method:'post',contentType:'application/json',muteHttpExceptions:true,
    headers:{Authorization:`Bearer ${requiredProperty_(settings,'EVALUATION_API_KEY')}`},payload:JSON.stringify({client_id:notificationClientId_()})});
  if(response.getResponseCode()!==200)throw Error('자동 복구 중지 요청에 실패했습니다.');
}

function recoverySchedule_() {
  const dates=[];
  for(let key=addKstDays_(new Date(),1),count=0;dates.length<5&&count<20;key=addKstDays_(key,1),count++){
    if(isKrxTradingDay_(key))dates.push(`${key}T08:15:00+09:00`);
  }
  return dates;
}

function deliveryRequest_(path, events, owner, messageId) {
  const settings = PropertiesService.getScriptProperties();
  const url = requiredProperty_(settings, 'EVALUATION_API_URL').replace(/\/notification-evaluations$/, path);
  const reply = UrlFetchApp.fetch(url, {method:'post', contentType:'application/json', muteHttpExceptions:true,
    headers:{Authorization:`Bearer ${requiredProperty_(settings, 'EVALUATION_API_KEY')}`},
    payload:JSON.stringify({client_id:notificationClientId_(), owner, message_id:messageId || null,
      events:events.map(event=>({strategy_id:event.strategy_id,event_id:event.event_id}))})});
  if (reply.getResponseCode() !== 200) throw new Error('알림 전달 상태 저장 실패. 자동 재시도합니다.');
  return JSON.parse(reply.getContentText());
}

function safeError_(error) {
  let text = String(error?.message || error);
  const settings = PropertiesService.getScriptProperties();
  for (const key of ['TELEGRAM_BOT_TOKEN','EVALUATION_API_KEY']) {
    const secret = settings.getProperty(key); if (secret) text = text.split(secret).join('[REDACTED]');
  }
  return text;
}

function notifyFailure_(text) {
  const settings = PropertiesService.getScriptProperties();
  const key = 'LOCAL_FAILURE_SINCE';
  const since = settings.getProperty(key);
  if (text && !since) {
    sendTelegram_('[투자 전략 오류]\n' + text + '\n자동 재시도 중입니다.');
    settings.setProperty(key, String(Date.now()));
  } else if (!text && since) {
    sendTelegram_('[투자 전략 복구]\n알림 처리 정상화 · ' + Math.floor((Date.now()-Number(since))/60000) + '분 경과');
    settings.deleteProperty(key);
  }
}

function isWeeklySummaryDay_(date) {
  return isFirstKrxTradingDayOfWeek_(date);
}

function scheduledSummaryDue_(summary, date) {
  if (!summary) return null;
  const schedule = String(summary.summary_schedule || 'weekly');
  if (schedule === 'daily') return summary;
  if (schedule === 'weekly' && isWeeklySummaryDay_(date)) return summary;
  if (schedule === 'monthly' && isMonthlySummaryDay_(date)) return summary;
  return null;
}

function isMonthlySummaryDay_(date) {
  return isFirstKrxTradingDayOfMonth_(date);
}

function kstDateKey_(date) {
  return Utilities.formatDate(date || new Date(), KST, 'yyyy-MM-dd');
}

function kstNoon_(dateOrKey) {
  const key = typeof dateOrKey === 'string' ? dateOrKey : kstDateKey_(dateOrKey);
  return new Date(`${key}T12:00:00+09:00`);
}

function addKstDays_(dateOrKey, days) {
  const date = kstNoon_(dateOrKey);
  date.setUTCDate(date.getUTCDate() + days);
  return kstDateKey_(date);
}

function kstWeekday_(dateOrKey) {
  return kstNoon_(dateOrKey).getUTCDay();
}

function customKrxClosedDates_() {
  if (customKrxClosedDatesCache_) return customKrxClosedDatesCache_;
  const raw = PropertiesService.getScriptProperties().getProperty('KRX_CLOSED_DATES') || '';
  customKrxClosedDatesCache_ = new Set(raw.split(/[\s,;]+/).map(value => value.trim()).filter(value => /^\d{4}-\d{2}-\d{2}$/.test(value)));
  return customKrxClosedDatesCache_;
}

function ensureKoreanHolidayCalendar_() {
  if (koreanHolidayCalendarCache_) return koreanHolidayCalendarCache_;
  koreanHolidayCalendarCache_ = CalendarApp.getCalendarById(KOREAN_HOLIDAY_CALENDAR_ID)
    || CalendarApp.subscribeToCalendar(KOREAN_HOLIDAY_CALENDAR_ID, {hidden: true, selected: false});
  if (!koreanHolidayCalendarCache_) throw new Error('대한민국 공휴일 캘린더를 사용할 수 없습니다.');
  return koreanHolidayCalendarCache_;
}

function isKoreanPublicHoliday_(dateOrKey) {
  const key = typeof dateOrKey === 'string' ? dateOrKey : kstDateKey_(dateOrKey);
  if (Object.prototype.hasOwnProperty.call(koreanHolidayCache_, key)) return koreanHolidayCache_[key];
  const scriptCache = CacheService.getScriptCache();
  const cacheKey = `korean-public-holiday-v2:${key}`;
  const cached = scriptCache.get(cacheKey);
  if (cached !== null) {
    koreanHolidayCache_[key] = cached === '1';
    return koreanHolidayCache_[key];
  }
  const start = new Date(`${key}T00:00:00+09:00`);
  const end = new Date(`${addKstDays_(key, 1)}T00:00:00+09:00`);
  // Google also lists observances such as Christmas Eve. Only exchange holidays
  // count. KRX_CLOSED_DATES remains authoritative for exceptional closures.
  const holiday = ensureKoreanHolidayCalendar_().getEvents(start, end).some(event => {
    const title = event.getTitle().replace(/\s+/g, '');
    if (/이브|전야|크리스마스전날|ChristmasEve|NewYear.sEve/i.test(title)) return false;
    return /공휴일|대체휴일|선거일|신정|새해첫날|설날|설연휴|삼일절|3[.·]1절|노동절|근로자의날|어린이날|부처님오신날|석가탄신일|현충일|제헌절|광복절|추석|개천절|한글날|크리스마스|성탄절|기독탄신일|NewYear.sDay|LunarNewYear|Seollal|IndependenceMovementDay|LaborDay|Children.sDay|Buddha.sBirthday|MemorialDay|ConstitutionDay|LiberationDay|Chuseok|NationalFoundationDay|HangulDay|ChristmasDay|PublicHoliday|ElectionDay/i.test(title);
  });
  scriptCache.put(cacheKey, holiday ? '1' : '0', 21600);
  koreanHolidayCache_[key] = holiday;
  return holiday;
}

function isKrxBaseBusinessDay_(dateOrKey) {
  const key = typeof dateOrKey === 'string' ? dateOrKey : kstDateKey_(dateOrKey);
  const weekday = kstWeekday_(key);
  if (weekday === 0 || weekday === 6) return false;
  if (key.slice(5) === '05-01') return false;
  if (customKrxClosedDates_().has(key)) return false;
  return !isKoreanPublicHoliday_(key);
}

function isKrxYearEndClosure_(dateOrKey) {
  const key = typeof dateOrKey === 'string' ? dateOrKey : kstDateKey_(dateOrKey);
  const year = key.slice(0, 4);
  if (key.slice(5, 7) !== '12') return false;
  let lastBusinessDay = `${year}-12-31`;
  while (!isKrxBaseBusinessDay_(lastBusinessDay)) lastBusinessDay = addKstDays_(lastBusinessDay, -1);
  return key === lastBusinessDay;
}

function isKrxTradingDay_(dateOrKey) {
  const key = typeof dateOrKey === 'string' ? dateOrKey : kstDateKey_(dateOrKey);
  return isKrxBaseBusinessDay_(key) && !isKrxYearEndClosure_(key);
}

function isFirstKrxTradingDayOfWeek_(date) {
  const key = kstDateKey_(date);
  if (!isKrxTradingDay_(key)) return false;
  const weekday = kstWeekday_(key);
  for (let offset = 1; offset < weekday; offset++) {
    if (isKrxTradingDay_(addKstDays_(key, -offset))) return false;
  }
  return true;
}

function isFirstKrxTradingDayOfMonth_(date) {
  const key = kstDateKey_(date);
  if (!isKrxTradingDay_(key)) return false;
  const day = Number(key.slice(8, 10));
  for (let offset = 1; offset < day; offset++) {
    if (isKrxTradingDay_(addKstDays_(key, -offset))) return false;
  }
  return true;
}

function enabledSubscriptions_() {
  const sheet = requireSpreadsheet_().getSheetByName(SHEETS.SUBSCRIPTIONS);
  return sheet.getDataRange().getValues().slice(1)
    .map((row, index) => ({enabled: row[0] === true, strategyId: String(row[1] || '').trim(), name: String(row[2] || '').trim(), row: index + 2, lastDate: String(row[3] || '').trim()}))
    .filter(item => item.enabled && item.strategyId);
}

function requestEvaluations_(subscriptions, preview) {
  const settings = PropertiesService.getScriptProperties();
  const url = requiredProperty_(settings, 'EVALUATION_API_URL');
  const key = requiredProperty_(settings, 'EVALUATION_API_KEY');
  const lastDates = Object.fromEntries(subscriptions.map(item => [item.strategyId, item.lastDate]));
  const privateStrategies = privateStrategies_(subscriptions);
  const response = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: {Authorization: `Bearer ${key}`},
    payload: JSON.stringify({strategy_ids: subscriptions.map(item => item.strategyId), last_evaluated_dates: lastDates, private_strategies: privateStrategies, preview: preview === true,
      managed_notices:true, client_id:notificationClientId_(), recovery_schedule:preview ? [] : recoverySchedule_(), delivery:preview ? null : {token:settings.getProperty?.('TELEGRAM_BOT_TOKEN') || '',chat_id:settings.getProperty?.('TELEGRAM_CHAT_ID') || ''}}),
  });
  if (response.getResponseCode() !== 200) throw new Error(`평가 API 오류 (${response.getResponseCode()}): ${response.getContentText()}`);
  const payload = JSON.parse(response.getContentText());
  if (!Array.isArray(payload.evaluations)
      || payload.evaluations.length !== subscriptions.length
      || subscriptions.some(item => !payload.evaluations.some(evaluation => evaluation.strategy_id === item.strategyId))) {
    throw new Error('평가 API 응답의 전략 목록이 요청과 일치하지 않습니다.');
  }
  Logger.log('EVALUATION_STATUS ' + JSON.stringify({
    preview: preview === true, freshness: payload.freshness,
    decision_advanced: payload.decision_advanced,
    price_freshness: Object.fromEntries(Object.entries(payload.price_freshness || {}).map(([ticker, item]) => [ticker, {
      status: item.status, latest_session: item.latest_session, expected_session: item.expected_session,
    }])),
  }));
  payload.evaluations.noticeManaged = payload.notice_managed === true;
  payload.evaluations.noticePending = payload.notice_pending === true;
  payload.evaluations.forEach(item => {
    item.failureDetails = (item.blocking_tickers || []).map(ticker => {
      const data = (payload.price_freshness || {})[ticker] || {};
      return {ticker, latest:data.latest_session, expected:data.expected_session, retry:data.next_refresh_at,
        attempts:data.retry_count, error:safeError_(data.last_error || '').slice(0,150)};
    });
  });
  return payload.evaluations;
}

// Run this on demand after the Korean market close. It refreshes portfolio
// values only; the Worker does not advance strategy state or create alerts.
function refreshPortfolioValuations() {
  const subscriptions = enabledSubscriptions_();
  if (!subscriptions.length) throw new Error('No enabled notification strategies.');
  const settings = PropertiesService.getScriptProperties();
  const url = requiredProperty_(settings, 'EVALUATION_API_URL')
    .replace(/\/notification-evaluations$/, '/portfolio-valuations');
  const key = requiredProperty_(settings, 'EVALUATION_API_KEY');
  const response = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: {Authorization: `Bearer ${key}`},
    payload: JSON.stringify({
      strategy_ids: subscriptions.map(item => item.strategyId),
      client_id: notificationClientId_(),
      private_strategies: privateStrategies_(subscriptions),
    }),
  });
  if (response.getResponseCode() !== 200) {
    throw new Error(`Portfolio valuation API error (${response.getResponseCode()}): ${response.getContentText()}`);
  }
  const payload = JSON.parse(response.getContentText());
  logRun_(subscriptions.length, 0, 'VALUATION_REFRESHED',
    (payload.valuations || []).map(item => `${item.strategy_id}: ${item.valuation_as_of}`).join(', '));
  return payload.valuations || [];
}

function privateStrategies_(subscriptions) {
  const sheet = requireSpreadsheet_().getSheetByName(SHEETS.PERSONAL);
  if (!sheet || sheet.getLastRow() < 2) return [];
  const privateYamlById = new Map();
  sheet.getDataRange().getValues().slice(1).forEach(row => {
    const id = String(row[0] || '').trim(), yaml = String(row[1] || '').trim();
    if (!id && !yaml) return;
    if (!id || !yaml || privateYamlById.has(id)) throw new Error('개인 전략 시트의 전략 ID와 YAML을 확인하세요.');
    privateYamlById.set(id, yaml);
  });
  return subscriptions.filter(item => privateYamlById.has(item.strategyId))
    .map(item => ({strategy_id: item.strategyId, yaml: privateYamlById.get(item.strategyId)}));
}

function sendTelegram_(text) {
  const settings = PropertiesService.getScriptProperties();
  const token = requiredProperty_(settings, 'TELEGRAM_BOT_TOKEN');
  const chatId = requiredProperty_(settings, 'TELEGRAM_CHAT_ID');
  if (Date.now() < Number(settings.getProperty('TELEGRAM_RETRY_AT') || 0)) throw new Error('Telegram 재시도 대기 중입니다.');
  const plain = String(text).replace(/\[\[\/?[BC]\]\]/g,'');
  if (plain.length > 3500) {
    let messageId;
    const characters = Array.from(plain);
    for(let start=0;start<characters.length;start+=3400) messageId=sendTelegram_(characters.slice(start,start+3400).join(''));
    return messageId;
  }
  const html = telegramHtml_(text);
  const response = UrlFetchApp.fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'post', payload: {chat_id: chatId, text: html, parse_mode: 'HTML'}, muteHttpExceptions: true,
  });
  const result = JSON.parse(response.getContentText());
  if (response.getResponseCode() !== 200 || result.ok !== true) {
    if (result.parameters?.retry_after) settings.setProperty('TELEGRAM_RETRY_AT',String(Date.now()+Number(result.parameters.retry_after)*1000));
    const description = String(result.description || 'Unknown error').split(token).join('[REDACTED]');
    throw new Error(`Telegram 오류 (${result.error_code || response.getResponseCode()}): ${description}`);
  }
  return result.result?.message_id || null;
}

function eventKey_(evaluation) {
  return [evaluation.type || 'REBALANCE', evaluation.strategy_id, evaluation.strategy_version, evaluation.market_data_at, evaluation.reason_text || evaluation.reason || '', JSON.stringify(evaluation.target_weights || {})].join('|');
}

function eventAlreadySent_(key) {
  const sheet = requireSpreadsheet_().getSheetByName(SHEETS.EVENTS);
  return sheet.getLastRow() > 1 && sheet.getRange(2, 2, sheet.getLastRow() - 1, 9).getValues()
    .some(row => row[0] === key && ['SENT', 'COALESCED'].includes(String(row[8])));
}

function recordEvent_(evaluation, result) {
  const sheet = requireSpreadsheet_().getSheetByName(SHEETS.EVENTS);
  sheet.appendRow([new Date(), eventKey_(evaluation), evaluation.market_data_at, evaluation.strategy_id, evaluation.strategy_name, formatStatesForSheet_(evaluation), evaluation.reason_text || evaluation.reason || '', evaluation.execution_days || '', formatWeights_(evaluation.target_weights), result || 'SENT', evaluation.type || 'REBALANCE', formatMarketForSheet_(evaluation)]);
}

function updateSubscription_(evaluation) {
  const sheet = requireSpreadsheet_().getSheetByName(SHEETS.SUBSCRIPTIONS);
  const rows = sheet.getDataRange().getValues();
  rows.slice(1).forEach((row, index) => { if (String(row[1]) === evaluation.strategy_id) sheet.getRange(index + 2, 4, 1, 2).setValues([[evaluation.market_data_at, formatStatesForSheet_(evaluation) || '정상']]); });
}

function logRun_(strategies, sent, result, detail) {
  const sheet = spreadsheet_()?.getSheetByName(SHEETS.LOG);
  if (sheet) sheet.appendRow([new Date(), strategies, sent, result, detail]);
  Logger.log(`${result}: ${detail}`);
}
function formatWeights_(weights) { return Object.entries(weights || {}).map(([ticker, weight]) => `${ticker} ${(Number(weight) * 100).toFixed(1)}%`).join('\n'); }
function stateDisplayItems_(event) {
  const configured = event.notification_display?.states;
  if (Array.isArray(configured)) return configured.map(item => ({
    name: item.name,
    label: item.label || item.name,
    value: String(item.value),
    display: String(item.display_value || item.value),
  }));
  return Object.entries(event.state_values || {}).map(([name, value]) => ({name, label: name, value: String(value), display: String(value)}));
}
function formatStatesForSheet_(event) {
  const text = stateDisplayItems_(event).map(item => `${item.label} ${item.display === item.value ? item.value : `${item.display} (${item.value})`}`).join(' / ');
  return text || event.state || '';
}
function formatConfiguredValue_(item) {
  const value = Number(item.value), digits = item.decimals === undefined ? 1 : Number(item.decimals);
  if (!Number.isFinite(value)) return '-';
  if (item.format === 'ratio_percent') return `${(value * 100).toFixed(digits)}%`;
  if (item.format === 'percent') return `${value.toFixed(digits)}%`;
  return value.toFixed(digits);
}
function formatConfiguredStates_(event) {
  return stateDisplayItems_(event).map(item => `• ${item.label}: ${item.display === item.value ? item.value : `${item.display} (${item.value})`}`).join('\n');
}
function marketDisplayItems_(event) {
  const configured = event.notification_display?.market;
  if (Array.isArray(configured)) return configured;
  return Object.entries(event.market || {}).flatMap(([ticker, fields]) => Object.entries(fields || {}).filter(([, value]) => Number.isFinite(Number(value))).map(([field, value]) => ({
    ticker, field, label: field, format: 'number', decimals: 1, value,
  })));
}
function formatMarketForSheet_(event) {
  const groups = {};
  marketDisplayItems_(event).forEach(item => { if (!groups[item.ticker]) groups[item.ticker] = []; groups[item.ticker].push(`${item.label} ${formatConfiguredValue_(item)}`); });
  return Object.entries(groups).map(([ticker, values]) => `${ticker} ${values.join(' / ')}`).join('\n');
}
function formatConfiguredMarket_(event) {
  const items = marketDisplayItems_(event);
  if (!items.length) return '';
  const groups = {};
  items.forEach(item => { if (!groups[item.ticker]) groups[item.ticker] = []; groups[item.ticker].push(`${item.label}: ${formatConfiguredValue_(item)}`); });
  return Object.entries(groups).map(([ticker, values]) => {
    const rows = values.reduce((result, value, index) => {
      if (index % 2 === 0) result.push([]);
      result.at(-1).push(value);
      return result;
    }, []);
    return [`[[B]]📈 시장 지표 (${ticker})[[/B]]`, ...rows.map(row => `• ${row.join(' · ')}`)].join('\n');
  }).join('\n\n');
}
function signalBar_(value, max) {
  const size = 6, filled = Math.round(Math.max(0, Math.min(size, Number(value) / Number(max) * size)));
  return `${'■'.repeat(filled)}${'□'.repeat(size - filled)}`;
}
function formatSignals_(event) {
  const configured = event.notification_display?.variables || [];
  if (event.notification_display) return configured.map(item => {
    const value = formatConfiguredValue_({...item, format: 'number'});
    const suffix = item.max === null || item.max === undefined ? '' : ` ${value}/${item.max}`;
    return `• ${item.label}: ${item.display === 'bar' && Number(item.max) > 0 ? `${signalBar_(item.value, item.max)}${suffix}` : value}`;
  }).join('\n');
  return Object.entries(event.variables || {}).filter(([, value]) => ['number', 'boolean', 'string'].includes(typeof value)).map(([name, value]) => `• ${name}: ${value}`).join('\n');
}
function formatConfirmations_(event) {
  const configured = event.notification_display?.confirmations;
  if (Array.isArray(configured)) return configured.map(item => `${item.label || item.name} → ${item.display_desired || item.desired} ${item.days}/${item.required_days}일`).join('\n');
  const states = new Map(stateDisplayItems_(event).map(item => [item.name, item]));
  return (event.confirmations || []).map(item => {
    const state = states.get(item.name), desired = String(item.desired);
    const display = state?.value === desired ? state.display : desired;
    return `${state?.label || item.name} → ${display === desired ? desired : `${display} (${desired})`} ${item.days}/${item.required_days}일`;
  }).join('\n');
}
function formatReason_(event) {
  const reason = event.reason_text || event.reason;
  if (!reason) return '';
  const isStateReason = stateDisplayItems_(event).some(item => String(reason).startsWith(`${item.label}: `));
  return `• ${isStateReason ? '' : '판단: '}${reason}`;
}
function formatAllocationTable_(event) {
  const current = event.current_weights || {}, target = event.target_weights || {};
  const tickers = [...Object.keys(target), ...Object.keys(current).filter(ticker => !Object.prototype.hasOwnProperty.call(target, ticker))];
  if (!tickers.length) return '-';
  return tickers.map(ticker => {
    const before = Number(current[ticker] || 0) * 100, after = Number(target[ticker] || 0) * 100, change = after - before;
    const delta = `${change >= 0 ? '+' : ''}${change.toFixed(1)}%p`;
    return `• ${event.product_names?.[ticker] || ticker}\n  [[C]]${before.toFixed(1)}%[[/C]] → [[C]]${after.toFixed(1)}%[[/C]] ([[C]]${delta}[[/C]])`;
  }).join('\n');
}
function telegramHtml_(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\[\[B\]\]([\s\S]*?)\[\[\/B\]\]/g, '<b>$1</b>')
    .replace(/\[\[C\]\]([\s\S]*?)\[\[\/C\]\]/g, '<code>$1</code>');
}
function messageFor_(event) {
  const type = event.type || 'REBALANCE';
  const summaryTitles = {daily: '[일간 시장 브리핑]', weekly: '[주간 시장 브리핑]', monthly: '[월간 시장 브리핑]'};
  const titles = {REBALANCE: '[리밸런싱 예정]', PREALERT: '[사전주의 · 매매 없음]', RESOLVED: '[주의 해제 · 매매 없음]', UPDATE: '[상태 변경 · 매매 없음]', SUMMARY: summaryTitles[event.summary_schedule] || summaryTitles.weekly};
  const marketDateLabel = event.signal_market === 'KRX' ? '한국 신호 기준일' : event.mapped_products ? '미국 신호 기준일' : '시장 기준일';
  const lines = [titles[type] || '[투자 전략 알림]', '', `[[B]]${event.strategy_name}[[/B]]`, `${marketDateLabel}: ${event.market_data_at}`];
  if (event.schedule_disabled) lines.push('정기 브리핑: none 설정 — 테스트로만 전송');
  const states = formatConfiguredStates_(event); if (states) lines.push('', '[[B]]📌 시장 상태[[/B]]', states);
  const signals = formatSignals_(event); if (signals) lines.push('', '[[B]]📊 신호[[/B]]', signals);
  const market = formatConfiguredMarket_(event); if (market) lines.push('', market);
  const reason = formatReason_(event); if (reason) lines.push(reason);
  const confirmations = formatConfirmations_(event); if (confirmations) lines.push(`확인 진행\n${confirmations}`);
  lines.push(`• 목표 괴리: [[C]]${(Number(event.target_deviation || 0) * 100).toFixed(1)}%p[[/C]]`);
  const allocationStatus = type === 'REBALANCE' ? (event.target_changed ? '목표 변경' : '리밸런싱 예정') : '매매 없음';
  lines.push('', `[[B]]📦 포트폴리오 비중 (${allocationStatus})[[/B]]`, formatAllocationTable_(event));
  if (type === 'REBALANCE' && event.signal_market === 'KRX') {
    lines.push('[[B]]실행 예정[[/B]]: 신호 기준일 다음 한국 거래일 시가');
  } else if (type === 'REBALANCE' && event.mapped_products) {
    lines.push(`[[B]]한국 실행 예정일[[/B]]: ${event.execution_market_date || kstDateKey_()}`);
    lines.push(`[[B]]실행 예정[[/B]]: 한국장 시가부터 ${event.execution_days || 1}일`);
  } else if (type === 'REBALANCE') {
    lines.push(`[[B]]실행 예정[[/B]]: 다음 거래일 시가부터 ${event.execution_days || 1}일`);
  }
  if (event.test) lines[0] += ' · 테스트';
  if (event.includes_summary) lines[0] += ' · 정기 요약 포함';
  return lines.filter(line => line !== undefined && line !== null).join('\n');
}
function requiredProperty_(properties, key) { const value = properties.getProperty(key); if (!value) throw new Error(`Script Properties에 ${key}를 설정하세요.`); return value; }
function ensureSheet_(spreadsheet, name, headers) { const sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name); if (sheet.getLastRow() === 0) sheet.appendRow(headers); else sheet.getRange(1, 1, 1, headers.length).setValues([headers]); return sheet; }

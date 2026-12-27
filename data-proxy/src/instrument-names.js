// Shared by the Worker and both web builds. All names here are public.
// Edit this section to override a name on every surface, e.g. 'SPY': '미국 대형주'.
const instrumentNameOverrides = Object.freeze({
});

const instrumentCatalog = Object.freeze({
  '^KS11': '코스피 종합지수 (KOSPI)',
  '^KQ11': '코스닥 종합지수 (KOSDAQ)',
  '^GSPC': 'S&P 500',
  '^IXIC': '나스닥 종합지수',
  '^NDX': '나스닥 100',
  '^DJI': '다우존스 산업평균지수',
  '^VIX': '변동성 지수 (VIX)',
  'KRW=X': '원/달러 환율',
  KRW_CASH: '원화 단기금리 지수',
  'USDKRW=X': '원/달러 환율',
  BAA10Y: '미국 Baa 회사채 신용 스프레드',
  QQQ: 'QQQ', BIL: 'BIL', SPY: 'SPY',
  TDF2050_PROXY: 'TDF 2050 합성 지수',
  '226490.KS': 'KODEX 코스피',
  '379810.KS': 'KODEX 미국나스닥100',
  '426030.KS': 'TIME 미국나스닥100액티브',
  '0015B0.KS': 'KoAct 미국나스닥성장기업액티브',
  '434060.KS': 'KODEX TDF2050액티브 적격',
  '488770.KS': 'KODEX 머니마켓액티브',
  '069500.KS': 'KODEX 200 (069500.KS)',
  '114100.KS': 'KODEX 국고채 3년 (114100.KS)',
  '148070.KS': 'KOSEF 국고채 10년 (148070.KS)',
});

export function configuredInstrumentName(ticker, overrides = instrumentNameOverrides) {
  const key = String(ticker || '').trim().toUpperCase();
  const override = Object.hasOwn(overrides,key) ? overrides[key] : null;
  return (typeof override === 'string' && override.trim()) ||
    (Object.hasOwn(instrumentCatalog,key) ? instrumentCatalog[key] : '');
}

export function instrumentName(ticker, labels = {}, overrides = instrumentNameOverrides) {
  const key = String(ticker || '').trim().toUpperCase();
  const label = Object.hasOwn(labels,key) ? labels[key] : null;
  return configuredInstrumentName(key,overrides) ||
    (typeof label === 'string' && label.trim()) || ticker;
}

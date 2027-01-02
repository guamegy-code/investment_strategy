# YAML 전략 안내

## 코스피 전략 K01, K01P, K02, K03, K04, K04P, K05, K05P

K05P는 K05의 지수 비중을 KODEX 코스피(226490)에, 원화 현금 비중을
KODEX 머니마켓액티브(488770)에 연결한다. 가격 신호는 코스피 종합지수에서
계산하고 ETF 공통 거래일에 상품 비중을 적용한다.

K05와 K05P의 주간 브리핑과 리밸런싱 알림은 아래 순서로 추세를 표시한다.
이 분류는 주문이나 독립 알림을 발생시키지 않는다. 회복이라도 주식 비중이 0%일 수 있다.

1. 120일 고점보다 10% 이상 낮고 5일·20일 수익률이 모두 양수면 회복(RECOVERY)
2. 그 외에 20일 수익률이 -3% 이하이거나 120일 고점보다 10% 이상 낮으면 하락(BEAR)
3. 그 외에 20일 수익률이 3% 이상이면 상승(BULL)
4. 나머지는 횡보(RANGE)

K05는 코스피 종가로 목표를 정하고 다음 거래일 시가에 코스피와 원화 단기금리
자산(KRW_CASH) 사이에서 비중을 조절한다. [K05 검증](research/k05.md)에 비교 결과를 정리했다.

- K03의 조정 매수를 시작할 때 504거래일 수익률이 10% 미만이면 30일, 그 외에는 20일로 기간을 고정한다.
- K04 급락 구간에서 내부 목표가 50%면 120일 최고 종가 대비 낙폭에 따라 40~60%로 조정한다.
  이 범위는 일반적인 추세 보유와 현금화에는 적용하지 않는다.
- 저변동 구간에서 50% 이상에서 0%로 전환할 때 최대 3일간 일부를 남긴다.
  20일 일간 변동성이 1.5% 이상이거나 5일 수익률이 -6% 이하면 유예를 해제한다.
- 확대는 종가 3회 확인 후 적용한다. EMA55 대비 3% 초과 시 두 번째 종가에서 적용한다.
  급락 구간이거나 변동성이 2.5% 이상이면서 EMA55 이격률이 -3% 이상이면 즉시 확정한다.
- 일반 중간 비중은 추세 점수를 25% 반영하고 직전 목표와 30%p 이상 차이 날 때 변경한다.
  전량 보유와 현금화, 급락 구간 전환, 매도 유예에는 이 문턱을 적용하지 않는다.

K04P는 K04의 목표 비중을 KODEX 코스피(226490)와 KODEX 머니마켓액티브(488770)에
각각 연결한다. 신호는 코스피 종합지수 전체 이력으로 계산하고 상품 성과는 두 ETF의 공통
거래일부터 계산한다. K01P와 K04P는 각각 독립적으로 선택할 수 있다.

K04는 연구 후보 K04-J를 구현한다. 코스피 종가로 결정하고 다음 거래일 시가에
목표 변경을 실행한다. 방어 자산은 KRW_CASH다.

- 최초 신호일부터 504거래일이 지나고 504일 수익률이 10% 미만이면 K03의 조정 매수 기간을
  각각 20·30·40거래일로 둔 세 목표를 평균한 뒤 고변동 회복 규칙을 적용한다.
  나머지 날은 K03을 사용한다. 두 방식의 상태는 매일 독립적으로 갱신한다.
- 120거래일 최고 종가 대비 35% 이상 하락하고 EMA20보다 10% 이상 낮으면 신호일 포함
  5거래일 동안 주식 목표를 최소 50%로 유지한다. 기간을 연장하지 않으며
  EMA20 대비 -5%를 초과한 뒤에만 다시 발동할 수 있다.


K03은 연구 후보 K03-C를 구현한다. K02를 바탕으로 코스피 종가에서 계산하며
방어 자산은 KRW_CASH다. 목표가 바뀌면 다음 한국 거래일 시가에 매매한다.
변동성은 최근 20거래일 일간 수익률의 표본표준편차다.

- 종가가 EMA55 대비 -4% 이하이고 변동성이 1.5% 미만이면 신호일 포함 20거래일 동안
  주식 목표를 100%로 높인다. 5거래일 수익률이 -6% 이하면 건너뛰며 변동성이
  1.75% 이상이면 조기 해제한다. 두 경우 모두 20거래일 내 연장은 없다.
  재신호 전에는 EMA55 대비 -2% 초과 회복이 한 번 필요하다.
- 조정 매수를 반영한 목표가 50% 미만에서 50% 이상으로 바뀌고 변동성이 2.5% 이상이면
  신호일 포함 20거래일간 100%로 유지한다. 새 교차가 발생하면 다시 센다.
  종가가 EMA55 대비 -3% 미만이거나 조정 매수 반영 목표가 0%면 즉시 해제한다.


K02는 연구 K98을 구현한다. 코스피 200일 지수이동평균이 20거래일 전보다 높으면
K01(K96)의 목표 비중을 사용하고, 같거나 낮으면 K84의 목표 비중을 사용한다.
두 신호를 매일 함께 계산해 전환 시 이전 상태를 이어간다.
방어 자산은 KRW_CASH이며 종가 신호를 다음 한국 거래일 시가에 실행한다.

코스피 전략은 K01, K02, K03, K04, K05 순으로 번호를 붙이고 국내 상품형은 같은 번호 뒤에 P를 붙인다.
기존 연구 번호는 실험 재현을 위해 유지한다. K01의 신호는 연구 K96, K01P의 상품 구성은 연구 K104에 해당한다.

| 구분 | 주식 | 방어 자산 | 가격 신호 |
| --- | --- | --- | --- |
| K01 기준형 | 코스피 종합지수 (^KS11) | 원화 단기금리 지수 (KRW_CASH) | 코스피 종가 |
| K01P 국내 상품형 | KODEX 코스피 (226490) | KODEX 머니마켓액티브 (488770) | 코스피 종가 |

두 전략은 종가로 주식 목표 비중을 결정하고 나머지를 방어 자산에 배정한다. 목표가 바뀌면
다음 거래일 시가에 한 번에 조정한다. K01 v2는 BIL과 환율을 사용하지 않는다.
K01P는 국내 두 상품의 수정주가로 평가하며 미국 휴장일에도 한국 거래일에 맞춰 계산한다.

### 원화 단기금리 지수

KRW_CASH는 [OECD 한국 3개월 은행 간 금리](https://fred.stlouisfed.org/series/IR3TIB01KRM156N)를
사용해 만든 비교용 가상 지수다. 실제 ETF 수익률과는 다르다. 1991년 1월부터 2026년 11월까지
431개월의 관측값을 확인했다. 1991년 3월 1일을 100으로 두고 매일 전날 잔액에
`1 + 연금리(%) / 36500`을 곱한다. 주말과 휴일에 쌓인 이자도 반영한다.
월별 금리는 두 달 뒤 첫날부터 적용한다. 예를 들어 10월 금리는 12월 1일부터 발생하는 이자에 쓴다.
이 방식은 공표 시차를 고려한 가정이며 과거의 모든 발표 시점과 사후 수정 이력을 복원하지는 않는다.
추가 관측값은 필요할 때 Worker가 FRED에서 순서대로 받아 저장한다. 누락 시 임의로 연장하지 않는다.

### 신호 규칙

K01~K06은 각 YAML에서 KS11.close와 [범용 시계열 함수](strategy-dsl.md)를 사용한다. 상품형은 원천 YAML을 참조한다. 과거 전용 계산 코드는 검증용으로만 보관한다.
1996년 12월 11일부터 지표를 준비하고 종가 253개가 쌓인 1997년 12월 23일부터 K01을 평가한다.
첫 매매는 다음 거래일 시가에 이뤄진다.
기존 연구의 시작일인 2015년 8월 24일에도 이전 신호를 이어서 사용한다.
분석 화면의 **전체 기간**은 선택된 전략 중 가장 이른 시작일부터 가장 늦은 종료일까지 표시한다.

1. 200일 지수이동평균이 20거래일 전보다 높으면 55일 지수이동평균의 하단 폭을 3%로 둔다.
   그 외에는 일간 수익률의 20일 표준편차에 2.5를 곱하고 1.5~6%로 제한한다.
   두 규칙은 고점과 보유 비중을 따로 기록한다.
2. 하단 이탈 시 전량 방어하고 55일 지수이동평균을 3% 넘어서면 전량 복귀한다.
   중간에 반등과 추세 회복이 확인되면 이탈 시 기록한 120일 고점에서 10%, 20%, 32.5% 내린 수준에 따라
   3분의 1씩 복귀할 수 있다.
3. 최근 20일 내 급락 후 반등에는 주식 비중 하한을, 급등 후 변동성 확대에는 상한을 적용한다.
   변동성이 높은 구간에서는 재진입을 하루 미루고 저변동 구간에서 변동성이 급증하면 비중을 80%로 제한한다.

### 검증

기존 코스피 연구 데이터를 준비한 뒤 `python validation/kospi_k01.py`를 실행한다.
검증용 시세를 다시 받으려면 `--refresh`를 붙인다. 2026년 12월 24일까지 7,142일의 K96 신호와
웹 및 알림 계산을 대조했다. K01P의 상품 공통 기간은 2024년 8월 6일부터 577거래일이다.
같은 기간과 체결 비용으로 계산한 K01P의 연복리수익률과 최대낙폭은 53.12%, −13.01%,
KODEX 코스피 단순 보유는 39.10%, −48.04%다. 이 기간은 전략 개발에도 사용했다.

여러 전략의 목록 노출을 한곳에서 관리하려면 [전략 목록 노출 설정](strategy-visibility.md)을 참고하세요.

이 문서는 `strategies/`의 YAML 파일을 사람이 읽기 쉽게 정리한 안내서입니다. 실행 규칙의
진실 원천은 항상 YAML이며, 문서와 YAML이 다르면 YAML을 우선합니다. YAML 문법과 필드의
의미는 [전략 DSL](strategy-dsl.md)을 참고하세요.

`enabled: true`인 전략은 기본 전략 목록에 자동으로 로드됩니다. `false`인 전략은 비교·탐색용으로
보관하며, YAML 파일을 직접 가져오면 검토할 수 있습니다. 모든 결과는 연구용 백테스트이며 투자
권유가 아닙니다.

## 전략 작성자 빠른 시작

1. `strategies/`에서 구조가 가장 비슷한 YAML을 복사하거나
   [전략 DSL의 심플 예제](strategy-dsl.md#심플-예제)로 시작합니다.
2. `strategy.id`를 영문·숫자·하이픈 조합의 고유한 값으로 정하고, 규칙을 수정할 때는
   `strategy.version`도 올립니다. 파일명은 실행 의미나 전략 ID를 대신하지 않습니다.
3. 웹페이지의 **전략 가져오기**로 YAML을 불러와 문법 오류, 필요한 시장 데이터, 목표 비중과
   리밸런싱 시점을 확인합니다.
4. 공개 목록에 넣을 전략은 `strategies/`에 저장하고 `strategy.enabled`와
   `strategies/manifest.json`의 숨김 목록을 확인합니다. 개인 전략은 저장소에 추가하지 않습니다.
5. 알림이 필요한 전략은 `notifications`의 표시 상태, 사전주의 조건과 정기 브리핑 주기를
   확인합니다.
6. 검토가 끝나면 서버 운영자에게 정적 사이트 재빌드·배포를 요청합니다. 배포 절차는
   [Cloudflare 데이터 프록시 및 배포](data-proxy.md#내용-변경-후-업데이트)에 있습니다.

기존 전략의 계산 규칙을 바꾸면 전략 ID를 구독 중인 사용자에게 변경 사실과 상태 재초기화
필요 여부를 알려야 합니다. 계산 상태의 의미가 달라졌다면 사용자는 배포 후
`initializeNotificationStates()`를 다시 실행해야 합니다.

## 빠른 목록

| 파일 | 전략 ID | 자동 로드 | 역할 |
|---|---|---:|---|
| `01_allocation.yaml` | `allocation` | 아니요 | BND/BIL을 고르는 기본 4상태 70/30 |
| `02_allocation_vxus.yaml` | `allocation-vxus` | 아니요 | 방어 구간의 BND 일부를 VXUS로 바꾸는 기본형 |
| `03_profit_band.yaml` | `profit-band` | 아니요 | QQQ 수익 비중을 상한까지 유지하는 BND/BIL형 |
| `04_profit_band_vxus.yaml` | `profit-band-vxus` | 예 | 수익 밴드와 방어 구간 VXUS 대체 |
| `05_profit_band_vxus_v2.yaml` | `profit-band-vxus-v2` | 예 | VXUS형의 상태·안전자산 혼합 조정판 |
| `05P_profit_band_time_tdf2050.yaml` | `time-vxus-tdf2050` | 예 | V2 신호를 국내 TIME Nasdaq·KODEX TDF2050에 매핑 |
| `06_profit_band_tdf2050.yaml` | `profit-band-tdf2050` | 예 | TDF2050·BND·BIL 안전 슬리브를 쓰는 4상태 수익 밴드 |
| `06P_profit_band_time_tdf2050.yaml` | `time-tdf2050-profit-band` | 예 | 06의 QQQ/TDF 슬리브를 국내 상품에 매핑 |
| `07_band_7030_bnd.yaml` | `band-7030` | 예 | QQQ/BND 고정 70/30 기준 전략 |
| `08_band_7030_tdf.yaml` | `band-7030-tdf` | 예 | QQQ/TDF2050 프록시 고정 70/30 기준 전략 |
| `08P_band_7030_nasdaq_tdf2050.yaml` | `nasdaq-tdf2050-7030` | 예 | 08을 국내 TIME Nasdaq·KODEX TDF2050에 매핑 |
| `09_static_7030.yaml` | `static-7030` | 아니요 | QQQ 70%·BND 15%·BIL 15% 고정 비교 전략 |
| `10_trend_band_defense.yaml` | `trend-band-defense` | 아니요 | 추세 밴드·고점 대비 하락을 쓰는 방어 후보 |
| `12_profit_band_tdf2050_gate_spy.yaml` | `profit-band-tdf2050-gate-spy` | 예 | 06의 CAUTION 진입에 SPY 확인을 추가한 후보 |
| `13_profit_band_tdf2050_gate_spy_tdf100.yaml` | `profit-band-tdf2050-gate-spy-tdf100` | 예 | 12에서 비위험 슬리브를 회복 후 전부 TDF로 복원 |
| `14_profit_band_tdf2050_gate_spy_tdf100_no_bnd.yaml` | `profit-band-tdf2050-gate-spy-tdf100-no-bnd` | 예 | 13에서 BND를 빼고 TDF/BIL만 사용하는 전용 단순형 |
| `15_band_7030_tdf_state_bil.yaml` | `band-7030-tdf-state-bil` | 예 | 70/30 밴드에 사전 BEAR 현금화와 상태별 TDF/BIL 배분을 결합한 방어형 |
| `16_state_conditioned_cross_asset_rotation.yaml` | `state-conditioned-cross-asset-rotation` | 예 | Strategy 15의 QQQ/TDF 비중을 보존하고 BIL 슬리브만 자동 교차자산으로 대체 |
| `23_qqq_structural_defense_balanced.yaml` | `qqq-structural-defense-balanced` | 예 | 개인연금용 QQQ 100%와 4상태 추세 방어를 결합한 23B |
| `24_qqq_valuation_breakdown_defense.yaml` | `qqq-valuation-breakdown-defense` | 예 | 합성 밸류에이션 고점 붕괴를 주 방어 신호로 쓰고 23번 추세 상한을 결합한 전략 |
| `25_qqq_valuation_breakdown_balanced.yaml` | `qqq-valuation-breakdown-balanced` | 예 | 월간 밸류에이션 급락과 빠른 가격 확인을 결합한 개인연금 균형형 |
| `25P_qqq_valuation_breakdown_balanced_kodex_koact.yaml` | `qqq-valuation-breakdown-balanced-kodex-koact` | 예 | 25의 QQQ를 KODEX·KoAct에 반반, BIL을 KODEX 머니마켓에 매핑 |
| `26_band_7030_tdf_valuation_defense.yaml` | `band-7030-tdf-valuation-defense` | 예 | 15번 퇴직연금 70/30 구조에 25번 밸류에이션 방어를 결합한 전략 |
| `26P_band_7030_tdf_valuation_defense_kodex_koact.yaml` | `band-7030-tdf-valuation-defense-kodex-koact` | 예 | 26의 QQQ를 KODEX·KoAct에 반반, TDF·BIL을 국내 상품에 매핑 |
| `27_buy_3dip_valuation_defense_80_98_99_100.yaml` | `buy-3dip-bil-valuation-hybrid-80-98-99-100` | 예 | 3단계 매수·회복 규칙에 밸류에이션 방어와 80/98/99/100 비중을 결합한 개인연금 전략 |
| `28_qqq_valuation_warning_dip_buyer.yaml` | `qqq-valuation-warning-dip-buyer` | 예 | WARNING에서 QQQ 70%로 방어하고 고점 대비 -10%에서 QQQ 100%로 즉시 복귀하는 전략 |
| `28P_qqq_valuation_warning_dip_buyer_kodex_koact.yaml` | `qqq-valuation-warning-dip-buyer-kodex-koact` | 예 | 28의 QQQ·BIL을 국내 상품에 매핑 |
| `29_band_7030_tdf_valuation_warning_dip_buyer.yaml` | `band-7030-tdf-valuation-warning-dip-buyer` | 예 | 26의 70/30 구조에 WARNING 완충자금과 -10% 재투입을 결합 |
| `29P_band_7030_tdf_valuation_warning_dip_buyer_kodex_koact.yaml` | `band-7030-tdf-valuation-warning-dip-buyer-kodex-koact` | 예 | 29의 QQQ·TDF·BIL을 국내 상품에 매핑 |
| `30_qqq_valuation_credit_guard_no_topup.yaml` | `qqq-valuation-credit-guard-no-topup` | 예 | 28에 신용·상대약세 2단계 경보와 심화 방어 중 QQQ 재매수 제한을 추가 |
| `30P_qqq_valuation_credit_guard_no_topup_kodex_koact.yaml` | `qqq-valuation-credit-guard-no-topup-kodex-koact` | 예 | 30의 QQQ·BIL을 28P와 같은 국내 상품에 매핑 |
| `31_band_7030_tdf_valuation_credit_guard_no_topup.yaml` | `band-7030-tdf-valuation-credit-guard-no-topup` | 예 | 29의 퇴직연금 70/30 구조에 30의 신용 방어 신호를 적용 |
| `31P_band_7030_tdf_valuation_credit_guard_no_topup_kodex_koact.yaml` | `band-7030-tdf-valuation-credit-guard-no-topup-kodex-koact` | 예 | 31의 QQQ·TDF·BIL을 29P와 같은 국내 상품에 매핑 |
| `32_qqq_valuation_financial_credit_guard_no_topup.yaml` | `qqq-valuation-financial-credit-guard-no-topup` | 예 | 개인연금 QQQ에 금융주 선행·신용 조건부 방어 |
| `33_qqq_guarded_reentry_buy_acceleration.yaml` | `qqq-guarded-reentry-buy-acceleration` | 예 | 32의 방어 유지 + 제한 재진입·회복 확인 가속 |
| `34_band_7030_tdf_credit_guard_reentry.yaml` | `band-7030-tdf-credit-guard-reentry` | 예 | 31의 방어 유지 + 퇴직연금 제한 재진입 |
| `34P_band_7030_tdf_credit_guard_reentry_kodex_koact.yaml` | `band-7030-tdf-credit-guard-reentry-kodex-koact` | 예 | 34의 QQQ·TDF·BIL을 31P와 같은 국내 상품에 매핑 |
| `35_qqq_relative_defense.yaml` | `qqq-relative-defense` | 예 | 33에 상대약세 방어 추가, 방어 중 QQQ 상한 60% |
| `36_band_7030_tdf_relative_defense.yaml` | `band-7030-tdf-relative-defense` | 예 | 34에 상대약세 방어 추가, 방어 중 QQQ 상한 40% |

다음 파일들은 독립 규칙이 아니라 `source` 전략의 신호·상태·리밸런싱·알림 규칙을 그대로 사용해 실제
상품만 바꾸는 매핑입니다. 자세한 매핑은 [국내 상품 매핑](#국내-상품-매핑)에 있습니다.

| 파일 | 전략 ID | 기준 전략 | 자동 로드 |
|---|---|---|---:|
| `04P_kodex_nasdaq.yaml` | `kodex-nasdaq` | `profit-band-vxus` | 아니요 |
| `04P_time_nasdaq.yaml` | `time-nasdaq` | `profit-band-vxus` | 아니요 |
| `04P_koact_nasdaq.yaml` | `koact-nasdaq` | `profit-band-vxus` | 아니요 |
| `04P_nasdaq_mix.yaml` | `nasdaq-mix` | `profit-band-vxus` | 아니요 |
| `05P_profit_band_time_tdf2050.yaml` | `time-vxus-tdf2050` | `profit-band-vxus-v2` | 아니요 |
| `06P_profit_band_time_tdf2050.yaml` | `time-tdf2050-profit-band` | `profit-band-tdf2050` | 예 |
| `08P_band_7030_nasdaq_tdf2050.yaml` | `nasdaq-tdf2050-7030` | `band-7030-tdf` | 아니요 |
| `19P_buy_3dip_buyer_tdf.yaml` | `buy-3dip-tdf` | `buy-3dip-bil` | 아니요 |
| `27P_buy_3dip_80_98_99_100_active.yaml` | `buy-3dip-bil-valuation-hybrid-active` | `buy-3dip-bil-valuation-hybrid-80-98-99-100` | 예 |
| `25P_qqq_valuation_breakdown_balanced_kodex_koact.yaml` | `qqq-valuation-breakdown-balanced-kodex-koact` | `qqq-valuation-breakdown-balanced` | 예 |
| `26P_band_7030_tdf_valuation_defense_kodex_koact.yaml` | `band-7030-tdf-valuation-defense-kodex-koact` | `band-7030-tdf-valuation-defense` | 예 |
| `28P_qqq_valuation_warning_dip_buyer_kodex_koact.yaml` | `qqq-valuation-warning-dip-buyer-kodex-koact` | `qqq-valuation-warning-dip-buyer` | 예 |
| `29P_band_7030_tdf_valuation_warning_dip_buyer_kodex_koact.yaml` | `band-7030-tdf-valuation-warning-dip-buyer-kodex-koact` | `band-7030-tdf-valuation-warning-dip-buyer` | 예 |
| `30P_qqq_valuation_credit_guard_no_topup_kodex_koact.yaml` | `qqq-valuation-credit-guard-no-topup-kodex-koact` | `qqq-valuation-credit-guard-no-topup` | 예 |
| `31P_band_7030_tdf_valuation_credit_guard_no_topup_kodex_koact.yaml` | `band-7030-tdf-valuation-credit-guard-no-topup-kodex-koact` | `band-7030-tdf-valuation-credit-guard-no-topup` | 예 |
| `33P_qqq_guarded_reentry_buy_acceleration_kodex_koact.yaml` | `qqq-guarded-reentry-buy-acceleration-kodex-koact` | `qqq-guarded-reentry-buy-acceleration` | 예 |
| `34P_band_7030_tdf_credit_guard_reentry_kodex_koact.yaml` | `band-7030-tdf-credit-guard-reentry-kodex-koact` | `band-7030-tdf-credit-guard-reentry` | 예 |
| `35P_qqq_relative_defense_kodex_koact.yaml` | `qqq-relative-defense-kodex-koact` | `qqq-relative-defense` | 예 |
| `36P_band_7030_tdf_relative_defense_kodex_koact.yaml` | `band-7030-tdf-relative-defense-kodex-koact` | `band-7030-tdf-relative-defense` | 예 |

## 공통 용어와 상태 전이

### 자산

- `QQQ`: 주요 위험자산이자 시장 상태 판정의 기준입니다.
- `BND`, `BIL`: 채권·현금성 안전 슬리브 후보입니다.
- `VXUS`: 일부 방어 구간에서 BND의 일부를 대체하는 위험자산입니다.
- `TDF2050_PROXY`: TDF2050을 연구·백테스트하기 위한 합성 자산입니다. 구성 방식은
  [전략 DSL의 자산 설명](strategy-dsl.md#자산과-티커)을 따릅니다.
- `SPY`: Gate SPY 전략에서만 CAUTION 진입을 확인하는 관측 자산입니다. 목표 비중에는
  포함되지 않습니다.

### 네 가지 시장 상태

`allocation` 계열과 `profit-band` 계열은 `market_mode`를 매 거래일 평가합니다. 첫 평가에서는
확인 기간 없이 현재 조건으로 상태를 고르고, 이후 전이는 아래 조건을 연속으로 만족해야 합니다.

| 현재 상태 | 다음 상태 | 조건 | 확인 |
|---|---|---|---:|
| BULL | CAUTION | 전략별 조기 경고 조건 | 2~3일, Gate SPY는 1일 |
| BULL 또는 CAUTION | BEAR | 장기 하락 조건 | 10일 |
| CAUTION | BULL | `recovery_score` 4 이상 | 3일 |
| BEAR | RECOVERY | `recovery_score` 3 이상 | 2일 |
| RECOVERY | BULL | `recovery_score` 4 이상, QQQ가 EMA55 위, ROC60 양수 | 3일 |
| RECOVERY | CAUTION | `risk_off_score` 5 이상 | 3일 |
| RECOVERY | BEAR | 장기 하락 조건 | 10일 |

`risk_off_score`는 아래 6개 QQQ 약세 조건의 충족 개수이고, `recovery_score`는 반대의 강세
조건 충족 개수입니다.

1. 종가가 EMA20 아래/위
2. 종가가 EMA55 아래/위
3. EMA20이 EMA55 아래/위
4. ROC5가 음수/양수
5. ROC20이 음수/양수
6. EMA20의 5일 기울기가 음수/양수

`structural_bear`는 `risk_off_score` 5 이상에 더해 QQQ가 EMA20 아래, EMA20 < EMA55 <
EMA200, ROC60 음수, EMA200의 20일 기울기 음수인 경우입니다. `allocation`·`profit-band`
초기형은 여기에 최근 120일 고점 대비 낙폭 -8% 이하 조건을 추가합니다. V2와 TDF 계열은 이
낙폭 조건을 사용하지 않습니다.

### 상태별 위험 비중과 실행 기간

01~14 네 상태 계열의 기준 위험 비중은 동일합니다. 단, 수익 밴드 조건을 충족하면
BULL/CAUTION에서 QQQ를 즉시 70%로 되돌리지 않을 수 있습니다. 15는 RECOVERY 비중과 모든
상태의 실행기간이 다르며 [15번 절](#15--band-7030-tdf-state-bil)에 별도로 적습니다.

| 상태 | QQQ 기준 목표 | 리밸런싱 분할 일수 |
|---|---:|---:|
| BULL | 70% | 5일 |
| CAUTION | 70% | 2일 |
| BEAR | 0% | 1일 |
| RECOVERY | 50% | 3일 |

## 수익 밴드 규칙

`profit-band` 계열은 BULL·CAUTION에서 QQQ 비중이 기준 비중과 상한 사이에 있으면 그 실제
비중을 목표로 유지합니다. 상승 중인 QQQ를 기계적으로 70%로 되파는 일을 줄이기 위한 규칙입니다.

| 계열 | 유지 구간 | 상한 도달 시 | CAUTION 제한 |
|---|---|---|---|
| `profit-band`, `profit-band-vxus`, `profit-band-vxus-v2` | 70% 초과 ~ 80% 미만 | QQQ 80% 이상이면 기준 목표로 복원 | 없음 |
| TDF2050 계열 06·12·13·14 | 70% 초과 ~ 77.5% 미만 | QQQ 77.5% 이상이면 기준 목표로 복원 | QQQ가 75%를 넘으면 수익 밴드를 적용하지 않음 |

상태가 바뀌거나 월간 점검일이 와도 수익 밴드 안에 있으면 일반적인 주문은 생략합니다. 다만
상한 도달, 안전 슬리브 변경 또는 문서에 적은 별도 조건은 주문을 만들 수 있습니다.

## TDF2050 Gate SPY 계열

### 공통 목표 구조

`profit-band-tdf2050`와 12~14는 앞 절의 네 상태·수익 밴드를 사용합니다. 위험 비중 이외의
슬리브는 `safe_tdf_share`, `bond_share`, `bnd_capacity`로 나눕니다.

- `safe_tdf_share`: 비-QQQ 슬리브 중 TDF2050 프록시의 비중입니다.
- `bond_share`: TDF가 아닌 안전 슬리브에서 BND를 쓸지 결정합니다. 매월 BND ROC40이
  BIL ROC40보다 1.50%p 초과하고 BND 종가가 EMA55 위인 상태가 2회 확인되면 100%가 됩니다.
  BND ROC40이 BIL ROC40 이하인 상태가 2회 확인되면 0%로 돌아갑니다.
- `bnd_capacity`: CAUTION에서 TDF 비중이 0%일 때 BND 몫을 50%로 제한하고 나머지를 BIL에
  둡니다. 14에는 BND가 없으므로 이 상태도 없습니다.

`safe_tdf_share`가 0%로 바뀌는 경우와 `bond_share` 또는 `bnd_capacity`가 바뀌는 경우에는
안전 슬리브만 1일에 조정합니다. 일반적인 상태 전환은 목표 편차가 2%p 이상일 때만 주문하며,
월간 편차 점검 기준은 5%p입니다.

### 06 — Profit Band TDF 2050

`06_profit_band_tdf2050.yaml`은 TDF2050·BND·BIL을 함께 쓰는 기준 TDF형입니다.

- BULL과 CAUTION에서 비-QQQ 슬리브의 82%를 TDF2050 프록시에 둡니다.
- CAUTION에서 `risk_off_score`가 5 이상이면 TDF 비중을 즉시 0%로 낮춥니다.
- 그 뒤 `recovery_score` 3 이상이 2일 이어지면 TDF 비중을 82%로 복원합니다.
- 남는 슬리브는 앞의 BND/BIL 규칙으로 분배합니다.
- BULL에서 CAUTION으로 갈 때는 `risk_off_score` 5 이상이 2일 연속이어야 합니다.

### 12 — Profit Band TDF 2050 Gate SPY

`12_profit_band_tdf2050_gate_spy.yaml`은 06과 목표·안전 슬리브 규칙이 같고, BULL에서
CAUTION으로 들어가는 조기 경고만 바꿉니다.

QQQ 종가가 EMA20 아래이고 `risk_off_score`가 3 이상인 상태에서, SPY도 EMA20 아래이며
SPY ROC5가 -1% 이하이면 1일 확인으로 CAUTION에 들어갑니다. 즉 QQQ 단독 약세가 아니라 SPY
확인을 요구합니다. TDF 초기·복원 비중은 82%입니다.

### 13 — Gate SPY TDF 100

`13_profit_band_tdf2050_gate_spy_tdf100.yaml`은 12의 Gate SPY 규칙을 유지하되,
정상·회복 뒤 비-QQQ 슬리브를 TDF2050 프록시 100%로 둡니다.

- CAUTION에서 강한 약세가 발생하면 TDF 비중을 0%로 낮춥니다.
- `recovery_score` 3 이상이 2일 이어지면 TDF 비중을 100%로 복원합니다.
- TDF가 0%인 동안에는 BND/BIL 규칙을 사용합니다.

### 14 — Gate SPY TDF 100 No BND

`14_profit_band_tdf2050_gate_spy_tdf100_no_bnd.yaml`은 13을 단순화한 TDF/BIL 전용형입니다.

- Gate SPY, 4상태 전이, QQQ 수익 밴드와 75% CAUTION 상한은 13과 같습니다.
- 비-QQQ 슬리브는 TDF2050 프록시와 BIL만 사용합니다. BND의 추세 판정·용량 제한 상태는
  없습니다.
- 평상시와 회복 확인 뒤에는 비-QQQ 슬리브 전체가 TDF2050 프록시입니다.
- CAUTION에서 `risk_off_score` 5 이상이면 그 전체를 BIL로 옮기고, `recovery_score` 3 이상이
  2일 이어지면 다시 TDF2050 프록시 100%로 복원합니다.

### 15 — Band 70/30 TDF State BIL

`15_band_7030_tdf_state_bil.yaml`은 QQQ/TDF2050 프록시 70/30 밴드에 최신 Gate SPY 계열의
4상태 전이와 BIL 방어를 결합합니다. 14와 달리 수익 밴드와 `safe_tdf_share` 상태는 사용하지
않습니다.

- BULL과 CAUTION의 기준 목표는 QQQ 70%, TDF2050 프록시 30%입니다. 목표 편차가 7.5%p
  미만이면 리밸런싱하지 않으므로 상승한 QQQ나 변동한 TDF를 매일 70/30으로 강제 복원하지
  않습니다.
- `structural_bear`가 처음 발생하면 10일 BEAR 확인을 기다리는 동안 QQQ와 TDF를 모두
  BIL로 옮깁니다. 조건이 확인 전에 해제되면 현재 시장 상태의 원래 목표로 돌아갑니다.
- `structural_bear`가 10거래일 연속 유지되어 BEAR가 확정되면 QQQ 0%, TDF2050 프록시
  20%, BIL 80%를 목표로 합니다.
- BEAR에서 `recovery_score` 3 이상이 3일 이어지면 RECOVERY로 전환하여 QQQ 60%,
  TDF2050 프록시 30%, BIL 10%를 목표로 합니다.
- 모든 주문은 1일에 실행합니다. 첫 평가 시 이미 `structural_bear`이면 확인 대기 없이
  BEAR로 초기화되므로 바로 BEAR 목표를 사용합니다.

채택 근거와 비교 결과는 [15번 사전 BEAR 방어 및 리밸런싱 개선](research/band-7030-tdf-state-bil-experiments.md)에
기록합니다.

### 16 — State-conditioned Cross-asset Rotation

`16_state_conditioned_cross_asset_rotation.yaml`은 Strategy 15를 대체하지 않는 별도 전략입니다.
QQQ/TDF의 상태별 기본 비중은 15와 동일하게 BULL·CAUTION 70%/30%, 사전 BEAR 확인 대기
구간 70%/30%, BEAR 0%/20%/BIL 80%, RECOVERY 60%/30%/BIL 10%를 유지합니다.
BEAR 확정 전 `structural_bear` 신호만으로 BIL 100%로 이동하던 예외는 상태 확인 규칙과
충돌하고 과매매를 만들었기 때문에 제거했습니다.

- BIL 비중이 있을 때만 매월 첫 평가일에 후보를 자동 검토합니다. 후보는 금, 미국 단기·중기채,
  국내 단기·중기채, KOSPI 200, 선진국·신흥국 주식입니다.
- 가격이 EMA200 위이고 현지 통화 기준 3개월 수익률이 BIL보다 높은 후보만 적격입니다. 적격 후보는
  BIL 대비 3·6·12개월 초과수익률의 50%/30%/20% 가중 점수로 순위를 정합니다.
- 자산군별 상한(종목 50%, 금 30%, 주식 합계 30%)과 역변동성 비중을 적용한 뒤, 남은 몫은
  BIL에 남깁니다. QQQ와 TDF의 기본 목표 비중을 침범하지 않습니다.
- 종목 선택과 매매 판단은 완전 자동입니다. 월간 `RotationDecision` 기록에는 후보별 적격/탈락
  사유, 점수, 이전·새 선택, 최종 비중과 교체 설명이 남아 결과를 사람이 검토할 수 있습니다.
- 신규 후보는 기존 보유 후보보다 종합점수가 3점 이상 높아야 교체할 수 있고, 기존 후보는
  최소 3회 월간 검토 동안 유지합니다. 계산 비중 차이가 10%p 미만이면 기존 비중을 유지하며,
  BIL 슬리브가 0%가 되어도 선택은 휴면 상태로 기억합니다.
- 추세·모멘텀 신호는 각 자산의 현지 통화 가격으로 계산합니다. 실제 보유 가격·포트폴리오
  성과·목표 편차는 실행 시점에 `KRW=X`를 적용한 원화 기준으로 계산합니다. 종목별 `_KRW`
  파일은 만들지 않습니다.

초기 PoC의 수익률 개선만으로 Strategy 15를 바꾸지는 않았으며, 이 전략의 검증 근거와 한계는
[상태 조건부 교차자산 로테이션 PoC](research/state-conditioned-cross-asset-rotation-poc.md)에 기록합니다.

### 23 — QQQ Structural Defense Balanced

`23_qqq_structural_defense_balanced.yaml`은 안전자산 비율 제한이 없는 개인연금에서 QQQ의
장기 수익 참여를 유지하면서 구조적 하락 구간만 BIL로 방어하는 전략입니다.

- BULL과 일반 CAUTION에서는 QQQ 100%를 목표로 합니다.
- `structural_bear`가 발생했지만 BEAR 10일 확인이 끝나지 않은 구간은 QQQ 50%, BIL 50%입니다.
- BEAR가 확정되면 QQQ 0%, BIL 100%로 전환합니다.
- RECOVERY에서는 QQQ 80%, BIL 20%를 유지하고, EMA55와 ROC60 회복까지 확인한 뒤 QQQ 100%로 돌아갑니다.
- 목표 비중과 실제 비중의 차이가 7.5%p 이상일 때 다음 거래일 시가에 1일 주문을 실행합니다.

### 24 — QQQ Valuation Breakdown Defense

`24_qqq_valuation_breakdown_defense.yaml`은 22번의 합성 밸류에이션 점수를 보조 필터가 아닌
주 방어 상태로 사용합니다. 단순히 점수가 높다는 이유로 QQQ를 줄이지 않고, 고평가 이후 점수가
급락하면서 실제 가격 약세까지 확인되는 전환 구간을 찾습니다.

- NORMAL에서 합성점수가 65 이상인 주기 고점을 만든 뒤 25점 이상 하락하면 WARNING이 됩니다.
- WARNING에서 `risk_off_score` 4 이상이 6거래일 연속이면 DEFENSE가 되고 QQQ 50%, BIL 50%를 목표로 합니다.
- `recovery_score` 4 이상과 QQQ의 EMA20 상향 회복이 3거래일 이어지면 NORMAL로 돌아가며, 그날 점수로 새 주기 고점을 시작합니다.
- 23번의 추세 상태는 안전 상한으로 유지합니다. 확정 BEAR는 QQQ 0%, 구조적 약세 사전 경보는 QQQ 50%, RECOVERY는 QQQ 80% 상한입니다.
- 여러 조건이 겹치면 QQQ 비중이 가장 낮은 목표를 우선합니다. 모든 주문은 다음 거래일 시가부터 1일에 실행합니다.

23·24번의 성과 비교, 비용·파라미터 민감도와 표본 한계는
[QQQ 구조적 방어와 밸류에이션 급락 방어 검증](research/qqq-structural-valuation-defense-validation.md)에 기록합니다.

### 25 — QQQ Valuation Breakdown Balanced

`25_qqq_valuation_breakdown_balanced.yaml`은 24번의 월간 밸류에이션 신호를 유지하면서
일별 가격 신호에 따라 방어 속도와 강도를 조절한 균형형 전략입니다.

- 밸류에이션 고점 65점과 고점 대비 25점 하락 기준은 24번과 같습니다.
- 밸류에이션 급락일에 `risk_off_score`가 6이면 WARNING을 건너뛰고 즉시 DEFENSE가 됩니다.
- 극단 약세가 아니면 WARNING에서 `risk_off_score` 4 이상을 6거래일 연속 확인합니다.
- DEFENSE 목표는 QQQ 30%, BIL 70%로 24번보다 방어 강도를 높입니다.
- `recovery_score` 4 이상과 QQQ의 EMA20 상향 회복이 2거래일 이어지면 NORMAL로 복귀합니다.
- 최대 절대 괴리 7.5%p는 유지하되 QQQ가 목표보다 4%p 이상 부족하면 먼저 매수하며,
  주문은 다음 거래일 시가에 체결합니다.

25번의 튜닝 범위, 구간별 성과와 제한된 방어 사건에 따른 과최적화 위험은
[QQQ 밸류에이션 방어 타이밍 균형형 검증](research/qqq-valuation-defense-timing-balanced.md)에 기록합니다.

### 26 — 70/30 TDF Valuation Defense

`26_band_7030_tdf_valuation_defense.yaml`은 15번의 퇴직연금 70/30 배분과 네 상태 방어에
25번의 밸류에이션 급락 방어를 추가한 전략입니다.

- 15번의 `market_mode`와 25번의 `trend_mode`는 규칙이 같으므로 `trend_mode` 하나만 사용합니다.
- 밸류에이션 고점 65점, 고점 대비 25점 하락, 극단 약세 즉시 진입과 일반 약세 6일 확인은
  25번과 같습니다.
- 밸류에이션 DEFENSE에서는 QQQ 30%, BIL 70%를 목표로 합니다.
- 15번의 구조적 약세 사전 경보 QQQ 0%·BIL 100%와 확정 BEAR QQQ 0%·TDF2050 20%·BIL
  80%가 밸류에이션 방어보다 우선합니다.
- 정상·주의 구간은 QQQ 70%·TDF2050 30%, RECOVERY는 QQQ 60%·TDF2050 30%·BIL 10%입니다.
- 위험자산으로 분류한 QQQ의 최대 비중은 70%이며, 주문은 다음 거래일 시가부터 1일에 실행합니다.
- 최대 절대 괴리 7.5%p는 유지하되 QQQ가 목표보다 4%p 이상 부족하면 먼저 매수합니다.

후보 배분, 구간별 성과, 롤링 및 비용 민감도와 표본 한계는
[26번 퇴직연금 밸류에이션 방어 검증](research/strategy26-retirement-valuation-defense.md)에 기록합니다.

### 28 — QQQ Valuation Warning Dip Buyer

`28_qqq_valuation_warning_dip_buyer.yaml`은 25번의 평상시 QQQ 100% 구조를 유지하면서
밸류에이션 `WARNING`에서만 QQQ를 70%로 줄여 BIL 완충 자금을 만듭니다.

- 고점 대비 -10% 하락에서 BIL 30%를 전부 투입해 QQQ 100%로 복귀합니다.
- -20%, -32.5% 단계는 추가 하락과 회복 경로를 추적하지만 QQQ 목표는 100%로 유지합니다.
- DEFENSE·구조적 약세·RECOVERY·BEAR 목표는 하락 매수보다 우선합니다.
- 전체 표본에서는 25번보다 CAGR이 0.030%p 높고 MDD가 0.833%p 개선됐습니다.
- 세부 검증은 [28번 밸류에이션 WARNING 하락 매수 검증](research/strategy28-warning-dip-buyer.md)에 기록합니다.

### 29 — 70/30 TDF Valuation Warning Dip Buyer

`29_band_7030_tdf_valuation_warning_dip_buyer.yaml`은 26번의 퇴직연금형 QQQ 70%·
TDF2050 프록시 30%를 기본으로 하고 28번의 WARNING 완충·-10% 재투입을 접목합니다.

- 밸류에이션 WARNING에서는 QQQ 50%·TDF 30%·BIL 20%를 목표로 합니다.
- QQQ가 추적 고점에서 -10% 내려가면 보유 BIL 20%를 투입해 70/30으로 복귀합니다.
  -20%·-32.5% 단계는 경로를 추적하되 목표는 계속 70/30입니다.
- BEAR, 구조적 약세, DEFENSE, RECOVERY 목표가 하락 재투입보다 우선합니다.
  확정 BEAR는 QQQ 0%·TDF 20%·BIL 80%입니다.
- 목표 비중과의 최대 괴리 7.5%p 또는 QQQ 부족 4%p에서 리밸런싱하며,
  주문은 다음 거래일 시가부터 1일에 실행합니다.

`29P_band_7030_tdf_valuation_warning_dip_buyer_kodex_koact.yaml`은 같은 신호를
국내 상품에 매핑합니다. 실제 ETF의 추적 오차·환율·가격은 프록시와 다를 수 있습니다.

### 30·31 — 닷컴형 급락 방어

[30번](../strategies/30_qqq_valuation_credit_guard_no_topup.yaml)은 28번의 QQQ/BIL 구조,
[31번](../strategies/31_band_7030_tdf_valuation_credit_guard_no_topup.yaml)은 29번의
QQQ/TDF 70/30 구조에 상대약세·신용 경보를 더합니다. 1차 경보에서 QQQ를 각각
50%, 40%로 낮추고, 약세가 심화되면 20%까지 줄입니다. 심화 경보 중 가격
하락으로 QQQ 비중이 더 낮아져도 다시 채우지 않습니다. 기존 BEAR·DEFENSE의
더 강한 방어는 우선합니다. [30P](../strategies/30P_qqq_valuation_credit_guard_no_topup_kodex_koact.yaml)와
[31P](../strategies/31P_band_7030_tdf_valuation_credit_guard_no_topup_kodex_koact.yaml)는
같은 신호를 국내 상품에 매핑합니다.

| 같은 자산 구조의 비교 | 닷컴 대체검증 MDD | 금융위기 대체검증 MDD |
| --- | ---: | ---: |
| 28번 → **30번** | -66.028% → **-15.859%** | -29.215% → **-25.509%** |
| 29번 → **31번** | -52.876% → **-14.029%** | -26.492% → **-24.303%** |

수치는 달러 기준 가상 위기 시계열입니다. 출시 전 BIL과 TDF의 합성 대체자료,
CAPE 대체 밸류에이션과 1거래일 늦춘 신용 관측값을 썼습니다. 두 전략은 자산
구조가 달라 서로의 절대 MDD로 우열을 매기지 않습니다. 닷컴 방어 효과와
남은 급락 위험은 [30·31번 채택 결론](research/strategy30-31-deployment-validation.md)에
정리했습니다.

### 32 — 금융주 선행 약세 조건부 방어

[32번](../strategies/32_qqq_valuation_financial_credit_guard_no_topup.yaml)은 30번을
그대로 계승하고 금융주 ETF XLF가 SPY보다 먼저 약해진 경우의 별도 방어를
추가합니다. XLF/SPY의 20거래일 상대수익률이 -8% 이하였던 날이 **5~10거래일 전**
있고, BAA10Y가 1.8%p 이상이며 20거래일 증가폭이 0.20%p 이상인 경고가
새로 시작하면 QQQ 35%·BIL 65%를 목표로 합니다. 금융주 상대약세가 -2% 위로
회복하고 BAA 확대가 멈추며 SPY가 EMA55 위인 상태를 5거래일 확인하면
해제합니다. 기존 BEAR·심화 20%·DEFENSE 30%가 우선합니다.

달러 기준 금융위기 대체검증에서 30번 대비 CAGR은 10.994%→12.331%, MDD는
-25.509%→-17.445%였고 닷컴 및 2012~2026 구간의 결과는 같았습니다. 추가
방어는 금융위기 사례에서만 작동했고 조건은 해당 구간을 보며 조정됐습니다.
따라서 독립 검증된 개선으로 해석하지 않습니다. 자세한 조건과 한계는
[통합 검토 기록](research/strategy32-conditional-defense-review-2026-09-30.md)에 있습니다.

### 33 — 방어 유지·제한 재진입·회복 확인 가속

[33번](../strategies/33_qqq_guarded_reentry_buy_acceleration.yaml)은 32번의 모든 방어와
밸류에이션 고점 기억을 보존한다. 주 첫 거래일에 종가>EMA20·ROC5>0이고 강제 방어가
없으면 남은 BIL 절반을 QQQ에 추가한다. 가격 조건 실패·방어 재개 시 매일 종료한다.
20일 QQQ 초과수익률(QQQ−BIL)>0, 252일 초과수익률<0이 2일 연속이면
기존 추세 회복·상승 복귀 확인만 3일에서 1일로 줄인다. 매도·밸류에이션 해제는 그대로다.
[채택과 검증 기록](research/strategy33-deployment-review-2026-10-29.md).

### 34·34P — 퇴직연금 제한 재진입

31번을 기반으로 같은 주간 가격 회복 조건에서 BIL 대기분 절반을 재투입한다.
QQQ/TDF/BIL 목표는 WARNING 50/30/20→60/30/10, RECOVERY 60/30/10→65/30/5다.
TDF 목표와 QQQ 목표 상한 70%를 보존하며 모든 기존 강제 방어가 우선한다.
시작·종료 및 활성 중 목표 변경·기존 비중 괴리 기준으로 매매한다.
31·31P는 기존 version 2를 유지하며, 34P는 31P와 같은 상품을 사용해 34번을 따른다.
33번의 회복 확인 가속은 퇴직연금 성과가 나빠져 제외했다.
[분리 비교와 채택 근거](research/strategy31-reentry-review-2026-10-29.md).

### 35·35P와 36·36P — 상대약세 방어

35는 33의 개인연금 규칙을, 36은 34의 퇴직연금 규칙을 유지한다. QQQ 종가가 EMA200을
밑돌고 SPY 대비 20일 상대수익률이 −5% 이하이면 신용 악화 확인 없이 방어한다.
QQQ가 EMA200보다 높고 5일 수익률이 양수인 날이 이틀 연속이면 해제한다.
진입·해제 시 리밸런싱하고 방어 중에는 재진입을 반영한 기존 목표가 더 낮으면 그대로 따른다.

| 상한 적용 시 | 나스닥 | TDF | 단기자금 |
|---|---:|---:|---:|
| 35·35P | 60% | 0% | 40% |
| 36·36P | 40% | 30% | 30% |

35P와 36P의 나스닥 배분은 379810과 0015B0에 절반씩, 단기자금은 488770에 매핑한다.
36P는 TDF에 434060을 사용한다. [상대약세 방어 검증](research/relative-defense-2026-12-26.md).

## VXUS 수익 밴드 계열

### 04 — Profit Band VXUS

`04_profit_band_vxus.yaml`은 QQQ 수익 밴드와 BND/BIL 안전 슬리브를 결합한 뒤,
BEAR·RECOVERY에서 BND의 일부를 VXUS로 바꿉니다.

- BULL·CAUTION에서는 QQQ 70% 또는 수익 밴드의 실제 QQQ 비중을 쓰고, 남은 비중은 매월
  ROC40 비교로 고른 BND 또는 BIL 한 종목에 둡니다.
- BEAR·RECOVERY에서는 BND와 BIL ROC40 차이에 따라 BND 비중을 0%, 25%, 50%, 75%, 100% 중
  하나로 정합니다.
- 정해진 BND 몫 중 QQQ와 VXUS의 합계가 70%를 넘지 않는 범위는 VXUS로 대체합니다. 따라서
  BEAR에서는 BND 슬리브의 최대 70%가, RECOVERY에서는 최대 20%가 VXUS가 될 수 있습니다.
- BND와 BIL의 월간 선택은 상대 ROC40 차이가 0.25%p를 넘어야 변경합니다.

### 05 — Profit Band VXUS V2

`05_profit_band_vxus_v2.yaml`은 04와 같은 자산·수익 밴드·VXUS 대체 공식을 사용하며, 다음
세 가지를 바꿉니다.

- BULL → CAUTION 확인 기간을 3일에서 2일로 줄입니다.
- BND/BIL 전환 완충값을 0.25%p에서 0.20%p로 낮춥니다.
- BEAR·RECOVERY의 BND 비중을 0%, 50%, 100% 세 단계로 단순화하고, 100%를 선택하는 ROC40
  차이 기준을 1.50%p로 둡니다.

### 01~03 — 초기 비교형

`01_allocation.yaml`은 수익 밴드와 VXUS 없이 4상태에 따라 QQQ 70%/50%/0%를 쓰고, BND와
BIL 중 ROC40이 더 좋은 쪽을 안전자산으로 고릅니다. `02_allocation_vxus.yaml`은 그 방어
구간 BND 몫을 위험 한도(70%)까지 VXUS로 바꾸고, `03_profit_band.yaml`은 VXUS 없이 수익
밴드와 BND/BIL 혼합을 추가합니다. 세 전략은 현재 자동 로드하지 않습니다.

## 고정 배분과 방어 비교 전략

### 07·08 — 고정 70/30

`band-7030`은 QQQ 70%·BND 30%, `band-7030-tdf`는 QQQ 70%·TDF2050 프록시 30%를 항상
목표로 합니다. 두 전략 모두 매 거래일 최대 목표 편차가 5%p 이상인지 확인하고, 조건을
만족하면 1일에 리밸런싱합니다. 시장 상태나 수익 밴드는 사용하지 않습니다.

### 09 — Static 70/30

`static-7030`은 QQQ 70%, BND 15%, BIL 15%의 고정 배분입니다. 4상태 지표를 계산해 그래프와
분석에는 기록하지만 목표 비중에는 반영하지 않습니다. 매월 목표 편차 5%p 이상일 때만
1일 리밸런싱하는 비활성 비교 전략입니다.

### 10 — Trend Band Defense

`trend-band-defense`는 비활성 탐색 전략입니다.

- 정상 목표는 QQQ 65%, GLD 5%, BND 30%입니다.
- QQQ가 최근 최고가에서 25% 이상 하락하면 방어 상태가 되고, 목표는 QQQ 30%, GLD 10%,
  BND 60%입니다. EMA55가 EMA200 이상이면 정상으로 돌아갑니다.
- 정상·방어와 별도로 EMA55/EMA200 추세와 QQQ 실제 비중의 상·하한 밴드를 확인합니다.
- RSI14와 60일 이격도가 극단적 과매수(95 초과·110 이상) 또는 과매도(20 이하·90 이하)면
  1일 리밸런싱합니다.

## 국내 상품 매핑

매핑 전략의 `source`는 기준 전략의 신호와 목표 비중을 계산합니다. `products`에 적지 않은
기준 자산은 그대로 남습니다. 따라서 같은 신호 규칙이라도 실제 매매 자산 구성이 아래 표처럼
달라집니다.

| 매핑 전략 | 기준 전략 | 기준 자산 → 실제 상품 |
|---|---|---|
| `kodex-nasdaq` | `profit-band-vxus` | QQQ → `379810.KS` 100%; BND·BIL·VXUS는 그대로 |
| `time-nasdaq` | `profit-band-vxus` | QQQ → `426030.KS` 100%; BND·BIL·VXUS는 그대로 |
| `koact-nasdaq` | `profit-band-vxus` | QQQ → `0015B0.KS` 100%; BND·BIL·VXUS는 그대로 |
| `nasdaq-mix` | `profit-band-vxus` | QQQ → `379810.KS` 50%, `426030.KS` 30%, `0015B0.KS` 20%; BND·BIL·VXUS는 그대로 |
| `time-vxus-tdf2050` | `profit-band-vxus-v2` | QQQ·VXUS → `426030.KS` 100%씩, BND·BIL → `434060.KS` 100%씩 |
| `time-tdf2050-profit-band` | `profit-band-tdf2050` | QQQ → `426030.KS` 100%, TDF2050 프록시 → `434060.KS` 100%; BND·BIL은 그대로 |
| `nasdaq-tdf2050-7030` | `band-7030-tdf` | QQQ → `426030.KS` 100%, TDF2050 프록시 → `434060.KS` 100% |
| `buy-3dip-tdf` | `buy-3dip-bil` | QQQ는 그대로, BIL → `434060.KS` 100% |
| `qqq-valuation-breakdown-balanced-kodex-koact` | `qqq-valuation-breakdown-balanced` | QQQ → `379810.KS` 50% + `0015B0.KS` 50%, BIL → `488770.KS` 100% |
| `band-7030-tdf-valuation-defense-kodex-koact` | `band-7030-tdf-valuation-defense` | QQQ → `379810.KS` 50% + `0015B0.KS` 50%, TDF2050 프록시 → `434060.KS` 100%, BIL → `488770.KS` 100% |
| `qqq-valuation-warning-dip-buyer-kodex-koact` | `qqq-valuation-warning-dip-buyer` | QQQ → `379810.KS` 50% + `0015B0.KS` 50%, BIL → `488770.KS` 100% |
| `band-7030-tdf-valuation-warning-dip-buyer-kodex-koact` | `band-7030-tdf-valuation-warning-dip-buyer` | QQQ → `379810.KS` 50% + `0015B0.KS` 50%, TDF2050 프록시 → `434060.KS` 100%, BIL → `488770.KS` 100% |
| `qqq-valuation-credit-guard-no-topup-kodex-koact` | `qqq-valuation-credit-guard-no-topup` | QQQ → `379810.KS` 50% + `0015B0.KS` 50%, BIL → `488770.KS` 100% |
| `band-7030-tdf-valuation-credit-guard-no-topup-kodex-koact` | `band-7030-tdf-valuation-credit-guard-no-topup` | QQQ → `379810.KS` 50% + `0015B0.KS` 50%, TDF2050 프록시 → `434060.KS` 100%, BIL → `488770.KS` 100% |
| `band-7030-tdf-credit-guard-reentry-kodex-koact` | `band-7030-tdf-credit-guard-reentry` | QQQ → `379810.KS` 50% + `0015B0.KS` 50%, TDF2050 프록시 → `434060.KS` 100%, BIL → `488770.KS` 100% |

상품 코드에 대한 메모는 각 매핑 YAML의 주석을 따릅니다. 특히 `time-vxus-tdf2050`은 기준
전략에서 서로 다른 QQQ와 VXUS 비중을 모두 `426030.KS`로 합산하므로, 기준 자산별 비중과
최종 상품별 비중을 구분해서 봐야 합니다.

## 규칙 변경 시 갱신 범위

전략 YAML을 바꾸면 이 문서의 다음 항목도 함께 갱신합니다.

1. 빠른 목록의 자동 로드 여부와 역할
2. 상태 전이의 조건·확인 기간
3. 목표 비중, 수익 밴드, 안전 슬리브와 리밸런싱 기준
4. 상품 매핑과 원본 전략의 관계

전략을 왜 채택하거나 기각했는지, 실험의 기간·성과·한계는 이 문서에 중복하지 않습니다.
[전략 연구 결정 기록](research/README.md)과 연결된 실험 문서에서 관리합니다.

## K06 · KOSPI 변동성 조절·추세 방어

[K06·K06P 규칙과 연구 결과](research/k06.md#정식-등록). 두 전략 모두 코스피 종가로 N1 목표를 계산한다. K06P는 KODEX 코스피와 KODEX 머니마켓액티브로 매핑한다.

## Q01 · 나스닥 100 추세 방어

[전략 정의](../strategies/Q01_nasdaq_trend.yaml) · [일별 연구](research/qqq-qr14.md)

버전 2부터 매 미국 거래일 종가로 NASDAQ-100(^NDX) 신호와 목표 변경을 판단한다. 월말·주말 조건은 없다. QQQ와 BIL을 달러 기준으로 운용한다. BIL 상장 전 금리 대체는 연구용이다. 과거 QR10~QR13의 Q01은 버전 1이다.

24일선 m과 240일선 L, 최근 240일 로그수익률의 제곱평균제곱근에 √24를 곱한 S를 사용한다. 241개 종가가 필요하다. g=(m/L−1)/S이고 a는 24일선이 240일선보다 낮은 연속 거래일 수를 24로 나눈 값이다. clip은 0~1로 제한한다.

- 하락 속도는 clip((24거래일 전 m / 현재 m − 1)/S)다.
- QQQ 비중은 clip(1 + min(0,g) × min(2,a + 하락 속도 × clip(−g)))이고 나머지는 BIL이다.
- 매 거래일 직전 채택 목표와 10%p 이상 차이가 나거나 0%·100%에 도달하면 목표를 갱신한다. 변경 주문은 다음 거래일 시가로 계산한다.
- 버전 4는 [공통 지표와 YAML 산식](research/q01-signal.md)을 사용한다. 이전 저장 상태는 전체 일별 이력으로 다시 계산한다.
- node validation/q01_production.mjs로 웹·서버와 연구 결과를 대조한다. 입력 자료는 [QR03](research/qqq-qr03.md)을 참고한다.

## Q02 · 나스닥 100 변동성 적응형 방어

[전략 정의](../strategies/Q02_nasdaq_adaptive.yaml) · [QR29 비교](research/qqq-qr29.md)

QR29-V(vol5)를 정식 등록했다. 매 미국 거래일 ^NDX 종가로 판단해 다음 공통 거래일 시가에 QQQ와 BIL을 매매한다. 달러 기준이다.

1. Q01의 24일·240일 추세 신호에 약세 지속 기간과 하락 속도를 반영하고 비중을 평활화한다. 최근 120일 저점까지 15% 이상 하락했다가 회복하면 반등 폭에 따라 보유 하한을 둔다. 추세 목표 변경 기준은 15%p다.
2. 전액 보유 중 상승 탄력이 둔화되고 다음 날에도 반등하지 않으면 최대 40%p를 줄인다. 해제 시 가격 회복과 최근 5일 수익률을 반영한다.
3. 200일과 120일 이격도의 백분위 하락으로 각각 방어 상한을 정한다. 두 목표가 처음 갈라질 때 20일 일간 로그수익률 표준편차가 1%, 2%, 3%라면 120일 쪽 비율은 각각 0%, 50%, 100%다. 그 사이는 선형으로 계산하고 두 목표가 같아질 때까지 혼합 비율을 유지한다.
4. 최종 목표가 직전 채택 목표와 5%p 이상 다르거나 0%·100%에 도달하면 변경한다. 비중 자체는 연속값이다.

node validation/q02_production.mjs로 1999-03-10~2026-12-30의 6,996거래일을 검증했다. QR29-V와 서버·웹 워커의 주문 및 평가액이 허용 오차 이내에서 일치했고 세 시점의 증분 재개 결과가 전체 계산과 같았다. 연복리 15.04%, MDD -33.15%이며 2007-05-30 이전 BIL은 연구용 IRX 대용치다. BIL 실측 시작일부터의 평가액도 별도로 대조했다. 같은 표본에서 선정한 결과이므로 과적합 가능성이 남는다.

## Q03 · QQQ 분산 경고와 변동성 방어

[전략 정의](../strategies/Q03_qqq_distributed_defense.yaml) · [QR47 후보 비교](research/qqq-qr47.md) · [QR48 경고 시점](research/qqq-qr48.md)

QR43-BCX의 여섯 기준을 채택했다. QQQ·BIL을 USD로 평가하고 SPY·XLF·BAA10Y를 함께 관찰한다. 매일 종가에 판단하고 다음 공통 거래일 시가에 체결한다. 35번의 주간 재진입 가속은 사용하지 않는다.

1. 합성 평가점수 고점이 65점 이상이면 22.5점부터 27.5점까지 1점 간격으로 독립된 고점과 경고 상태를 추적한다. 경고 중 가격 약세 조건이 여섯 개 중 네 개 이상으로 6거래일 이어지면 방어한다. 처음 경고할 때 여섯 개를 모두 충족하면 즉시 방어한다.
2. 각 상태의 현금 요구량은 정상 0%, 경고 30%, 방어 70%다. 고점 대비 10% 하락으로 시작하는 하락 매수 단계에서는 경고의 현금 요구만 0으로 낮춘다. 여섯 값을 평균한 뒤 30% 이하에서는 QQQ 일간 로그수익률의 20일 RMS를 250일 RMS로 나눈 배율을 적용한다. 분모 하한 0.0001, 조절한 현금의 상한 50%, 준비 기간은 종가 251개다. 현금 요구 30~50%에서 조절 효과가 선형으로 줄고 50% 이상에서는 원래 값을 쓴다.
3. 하락 추세는 QQQ 0%, 심화 방어는 최대 20%다. 이어서 금융주 방어 35%, 구조적 약세 또는 신용 방어 50%, 상대약세와 회복은 각각 현금 40%·20%를 변동성으로 조절한 상한을 순서대로 적용한다. 이때 평가점수에서 산출한 QQQ 상한도 지킨다.
4. 금융주·상대약세·신용·심화 방어 전환, 목표 괴리 7.5%p 이상 또는 QQQ 부족 4%p 이상일 때 주문한다.

검증은 node validation/q03_production.mjs로 실행한다. 연구 자료와 대체 금리 범위는 [QR46](research/qqq-qr46.md)에 기록했다. 2000-03-10 및 2012-01-03 시작 계좌를 각각 2026-12-30까지 대조했다. BCX 연구 구현과 YAML의 매일 목표·신호, 서버와 로컬 웹 워커의 주문·평가액이 일치했다. 네 시점의 증분 재개에서도 신호·비중과 최종 스냅샷이 일치했다.

## Q04 · QQQ 추세 확인과 분산 방어

[전략 YAML](../strategies/Q04_qqq_trend_defense.yaml) · [QR55-B](research/qqq-qr55.md) · [검증과 후속 비교](research/qqq-qr65.md)

Q03의 여섯 경고와 변동성 조절, 신용·심화·금융주·상대약세 방어를 유지한다. 구조적 약세의 즉시 50% 상한을 없애고 추세 전환에서 약세를 확인한다. 회복 단계에서 별도 상한을 두지 않으며 다른 방어 규칙은 계속 적용한다. 매일 종가로 판단하고 다음 공통 거래일 시가에 QQQ와 BIL을 조정한다.

## Q05 · QQQ 신용위험 연동 방어

[전략 정의](../strategies/Q05_qqq_credit_defense.yaml) · [QR85~88](research/qqq-qr85.md)

QR80을 채택했다. Q04의 매일 종가 평가, 익일 시가 체결과 분산 경고를 유지한다. BEAR에서 신용·심화·금융주 방어가 전부 꺼져 있으면 QQQ 목표는 50%와 평가점수 상한 중 작은 값이다. 나머지 BEAR에서는 BIL 100%가 목표다. CAUTION에서는 심화·금융주 방어를 우선하고, 구조적 약세와 신용 방어가 겹치면 QQQ를 0%로 둔다. 기존 리밸런싱 기준이 실제 주문 여부를 결정한다.

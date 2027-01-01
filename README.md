# LichSOMA's Daily Calendar

시간대와 날짜를 관리하고 세션 일정을 공유합니다.

## 주요 기능

- GM이 오전·오후·심야를 선택하면 월드 전체에 시간대가 반영됩니다.
- 오후와 심야에는 화면에 노을과 밤 효과가 나타납니다.
- 기준 날짜를 지정해 세션의 일차와 달력 날짜를 함께 관리합니다.
- 플레이어와 공유할 일정과 GM 전용 일정을 구분합니다.
- 웨더 캐스터와 함께 사용하면 장면의 날씨를 예약할 수 있습니다.

## 설치 조건

| 버전 | Foundry VTT | 필수 모듈 |
|---|---|---|
| 1.2.0 | 13, 14 | 없음 |

**선택 연동** · Taskbar 2.0.0 이상, Speaker Selector, Weather Caster

## 설치

1. [GitHub 설치용 module.json](https://github.com/LichSOMA/lichsoma-daily-calendar/releases/latest/download/module.json)의 링크 주소를 복사해 Foundry 모듈 설치 화면의 **Manifest URL**에 붙여 넣고 설치하세요.
2. 수동 설치 시에는 [GitHub 배포 ZIP](https://github.com/LichSOMA/lichsoma-daily-calendar/releases/download/1.2.0/lichsoma-daily-calendar.zip)을 풀어 사용자 데이터 폴더에 `Data/modules/lichsoma-daily-calendar/module.json` 경로가 되도록 배치한 뒤 Foundry를 재시작하세요.
3. 월드의 **게임 설정 → 모듈 관리**에서 **LichSOMA's Daily Calendar** 항목을 활성화하세요.

## 시작하기

우측 하단이나 조명 도구의 모래시계 버튼으로 패널을 여세요. GM은 시간대 버튼으로 시간을 바꾸고 현재 시각을 눌러 세부 시각을 지정할 수 있습니다. 플레이어는 현재 시간과 날짜를 확인할 수 있습니다.

> **GM 일정 저장 키**는 처음 표시될 때 따로 보관하세요. 다른 GM이나 브라우저에서 비공개 일정을 열거나 날씨 예약을 적용할 때 같은 키가 필요합니다.

## 관련 문서

[상세 사용법](docs/GUIDE.md) · [1.2.0 변경 이력](CHANGELOG.md)

## AI 제작 안내

> 이 모듈의 코드 작성, 디버깅 및 테스트에 생성형 AI 도구를 활용했습니다.
>
> GitHub에서 독립적으로 배포하는 비공식 모듈입니다. Foundry Gaming LLC의 공식 제품이 아닙니다.

## 라이선스

자체 제작 코드에는 [MIT 라이선스](LICENSE.md)가 적용됩니다. 외부 자료와 별도 자산의 출처 및 이용 조건은 [제삼자 라이선스 및 배포 고지](THIRD_PARTY_NOTICES.md)를 확인하세요.

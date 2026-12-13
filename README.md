# 사랑의빛교회 방송용 툴

사랑의빛교회 예배 방송 준비를 돕는 Electron 데스크톱 앱입니다.

## 주요 기능

- 예배 준비 / 최종점검 탭과 접이식 입력 영역
- 예배 정보와 여러 성경 본문 입력, 본문 범위 검증 및 자동 보정
- 유튜브 방송 제목과 설명 생성 및 복사
- 찬송가 번호/제목 자동 표기, 찬송가 제외 설정
- `+`로 연결한 최대 3곡의 찬양 제목 변환
- 카카오톡 방송 링크 공유 메시지 생성 및 복사
- 방송 전 체크리스트와 전체 초기화
- GitHub Releases 기반 자동 업데이트 확인 및 사용자 선택에 따른 다운로드/설치

최종점검에는 방송 제목·설명, 썸네일, 공개 범위, DVR, 링크 공유, 카메라, OBS 확인 항목이 있습니다.
카메라 중앙 점검은 주일예배에서만 표시됩니다.
입력과 체크 상태는 탭 전환이나 영역 접기 후에도 유지되며, 프로그램을 새로 실행하면 초기화됩니다.

## 개발 실행

Node.js와 npm이 필요합니다.

```bash
npm install
npm run electron:dev
```

브라우저에서 개발 화면만 실행하려면 `npm run dev`를 사용합니다.

## 검사 및 빌드

```bash
npm test
npx tsc --noEmit
npx tsc -p electron/tsconfig.json --noEmit
npm run build
```

Windows 설치 파일과 자동 업데이트 파일은 `release` 폴더에 생성됩니다.

- `love-light-broadcast-tool-setup-<version>.exe`
- `love-light-broadcast-tool-setup-<version>.exe.blockmap`
- `latest.yml`

## GitHub Release 배포

버전과 변경 이력을 갱신하고 빌드한 다음, GitHub Release에 위 세 파일을 업로드합니다.
로컬 `release-main` 브랜치를 원격 `main`에 반영하는 방식으로 관리합니다.

프로그램을 시작하면 업데이트를 확인합니다.
새 버전이 있으면 다운로드 여부를 묻고, 다운로드 완료 후 설치 및 재시작 여부를 다시 묻습니다.

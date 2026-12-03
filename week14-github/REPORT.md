# Week 14 실습 보고서 · 상품/장바구니 화면 구현

## 1. Swagger 명세 해석 (`public/openapi.yaml`)

| 메서드 | 경로 | 요청 | 성공 응답 | 오류 응답 |
| --- | --- | --- | --- | --- |
| GET | `/api/products` | 없음 | 200 `{ currency, products[] }` | — |
| GET | `/api/products/{id}` | path `id` | 200 `{ currency, product }` | 404 `{ error }` |
| GET | `/api/cart` | 쿠키 `week14-cart`(선택) | 200 `Cart` (쿠키 없으면 빈 목록·0원) | — |
| POST | `/api/cart` | JSON `{ productId: string, quantity: 1~99 정수 }` | 200 담은 직후 `Cart` + 첫 담기 시 `Set-Cookie` | 400 형식/수량 오류, 404 없는 상품, 409 누적 99개 초과 |

- `Product` = `{ id, name, price }` — price는 원 단위 정수
- `CartItem` = `Product` + `{ quantity, subtotal }` — `subtotal = price × quantity`
- `Cart` = `{ currency: "KRW", items[], totalQuantity, totalAmount }` — 합계는 **서버가 계산**
- `Error` = `{ error: string }` — 모든 오류 응답의 공통 형식
- 장바구니는 쿠키로 구분(HttpOnly, Path=/api/cart, 30일). 같은 상품을 다시 담으면 수량이 누적됨

## 2. 사용자 흐름

1. 화면 진입 → `GET /api/products`와 `GET /api/cart`를 동시에 호출해 상품 목록과 기존 장바구니 표시
2. 상품별 수량 입력 → **담기** 클릭
3. 클라이언트에서 1~99 정수인지 먼저 검사 (잘못되면 요청하지 않고 안내)
4. `POST /api/cart` → 응답으로 받은 `Cart`로 장바구니 표/합계를 갱신 (금액을 프론트에서 다시 계산하지 않음)
5. 실패 시 상태 코드별 메시지를 해당 상품 아래에 표시 (400 입력 오류 / 404 상품 없음 / 409 수량 초과), 장바구니는 그대로 유지

## 3. 구현 파일

| 파일 | 역할 |
| --- | --- |
| `lib/shop-api.ts` | 명세 기반 타입, fetch 래퍼(`ApiError`로 상태코드·메시지 전달), `formatWon`, `validateQuantity` |
| `app/page.tsx` | 상품 목록·담기 폼·장바구니 표(단가/수량/소계/합계) |
| `app/layout.tsx`, `app/globals.css` | 레이아웃·스타일 |
| `app/route.ts` (삭제) | `/` → `/api/products` 리다이렉트였으므로 화면 페이지와 충돌해 제거 |

## 4. AI 생성 코드 검토에서 발견·수정한 문제

1. **첫 담기 경쟁 상태**: 쿠키가 없는 상태에서 두 상품의 담기를 빠르게 연속 클릭하면 두 요청 모두 쿠키 없이 전송되어 서버가 장바구니를 2개 만들고, 한쪽 품목이 사라졌다(브라우저에서 재현). → 요청이 진행 중이면 모든 담기 버튼을 비활성화해 한 번에 하나씩만 전송.
2. **오류 메시지가 보이지 않음**: `<input min=1>`의 브라우저 기본 검증이 제출을 막아 직접 만든 안내가 표시되지 않았다. → `noValidate` 지정 후 `validateQuantity`로 검사.
3. **메시지 덮어쓰기**: 안내 메시지를 하나만 저장해 다른 상품을 담으면 이전 오류가 사라졌다. → 상품별로 저장.
4. Node 기본 TS 실행(type stripping)이 생성자 매개변수 프로퍼티(`constructor(public status)`)를 지원하지 않아 테스트가 실행되지 않음 → 일반 필드 선언으로 변경.

## 5. 테스트

```powershell
npm run dev            # 서버 실행 (3000번이 사용 중이면 다른 포트로 뜸)
npm run test:unit      # 서버 없이: 금액 표시, 수량 검사, 오류 변환
$env:BASE_URL='http://localhost:3000'; npm run test:api   # 실행 중인 서버 대상 통합 테스트
npm test               # 전체
```

- `tests/shop-api.test.ts` (8개): `formatWon`(0원, 1,500원, 1,782,000원), `validateQuantity`, POST 본문 형식, 400/404/409 → `ApiError` 변환, 네트워크 오류
- `tests/api.test.ts` (20개): 상품 조회·404, 빈 장바구니, 쿠키 속성, README 시나리오(젤펜 2 + 노트 1 = 3개/6,500원), 수량 누적, 99개 경계값, 400 9가지, 404, 409 후 수량 유지, 사용자 간 장바구니 분리
- 모든 장바구니 응답에 대해 `subtotal = price × quantity`, `totalQuantity/totalAmount = 합계`를 검증

결과: **28개 모두 통과**. 브라우저에서 담기·합계·409·수량 0 안내를 직접 확인함.

## 6. 추가 기능: 상품 빼기 · 수량 변경 (명세 확장)

`public/openapi.yaml`에 아래 두 API를 추가하고 서버(`app/api/cart/[productId]/route.ts`, `lib/cart.ts`)를 구현했다.

| 메서드 | 경로 | 요청 | 성공 | 오류 |
| --- | --- | --- | --- | --- |
| PATCH | `/api/cart/{productId}` | `{ quantity: 1~99 }` (누적이 아닌 **지정**) | 200 `Cart` | 400 수량 오류, 404 없는 상품·장바구니에 없음·쿠키 없음 |
| DELETE | `/api/cart/{productId}` | 없음 | 200 남은 `Cart` | 404 없는 상품·장바구니에 없음·쿠키 없음 |

- 쿠키 Path가 `/api/cart`이므로 `/api/cart/{productId}` 요청에도 쿠키가 자동 전송된다.
- 다른 사용자의 장바구니는 쿠키로 구분되므로 남의 상품을 뺄 수 없다(테스트로 확인).
- 화면: 장바구니 행마다 `− 수량 +` 버튼(1개/99개에서 비활성화)과 `✕` 빼기 버튼, 하단에 총 상품가격 + 배송비 = 총 주문금액 표시.
- 테마: 검색창 헤더, 카테고리 바, 4열 상품 그리드, 장바구니 표 형태의 온라인 쇼핑몰 레이아웃(가상 상호 "문구마켓"). 검색창은 상품명으로 목록을 거른다.
- 테스트 추가: 통합 13개(PATCH 지정·경계값·400 6종·404, DELETE 재계산·빈 장바구니·404·타인 장바구니), 단위 2개 → **총 43개 통과**.

## 7. 상품 추가 · 배송비

| ID | 상품 | 가격 | 배송비 |
| --- | --- | --- | --- |
| `aluminum-tumbler` | 알루미늄 텀블러 | 20,000원 | 3,000원 |
| `spring-notebook` | 스프링 노트 | 5,000원 | 2,000원 |
| `keyboard` | 키보드 | 30,000원 | 500원 |
| `wood-glue` | 목공풀 | 2,500원 | 무료 |
| `washing-machine` | 세탁기 | 5,000,000원 | 10,000원 |

- 기존 4종은 배송비 0원(무료배송).
- 명세 변경: `Product.shippingFee`, `Cart.totalShippingFee`, `Cart.orderAmount`(= totalAmount + totalShippingFee) 추가. 기존 `totalAmount`는 의미 그대로(상품금액 합계).
- 배송비는 **담긴 상품 1종당 수량과 관계없이 1회** 부과(키보드 3개 → 배송비 500원).
- 테스트 53개 통과(새 상품 5종 조회, 1종당 1회 배송비, 여러 상품 합계, 빼면 배송비도 빠짐, 세탁기 99대 고액 계산).

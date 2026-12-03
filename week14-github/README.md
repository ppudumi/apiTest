# Week 14 · 쇼핑몰 백엔드

Node.js 24 이상에서 `week14` 폴더로 이동해 실행합니다.

```powershell
npm ci
npm run dev
```

브라우저에서 http://localhost:3000 을 열면 미리 등록한 문구·생활용품 4종의 ID, 이름, 가격을 확인할 수 있습니다.

| 메서드 | 경로 | 기능 |
| --- | --- | --- |
| GET | `/api/products` | 전체 상품 조회 |
| GET | `/api/products/pen` | ID가 `pen`인 상품 조회 |
| POST | `/api/cart` | `{"productId":"pen","quantity":2}` 형식으로 상품 담기 |
| GET | `/api/cart` | 장바구니 품목, 품목별 소계, 총수량, 총액 조회 |

가격은 `lib/products.ts`에 원 단위 정수로 정의합니다. 서버가 상품별로 단가와 수량을 곱한 뒤 소계를 더해 총액을 계산합니다. 같은 상품을 다시 담으면 수량이 누적됩니다. 수량 형식이나 범위가 잘못되면 400, 상품이 없으면 404, 누적 수량이 상품당 99개를 초과하면 409를 반환합니다.

첫 담기 요청에서 서버가 장바구니 식별용 쿠키를 발급합니다. 장바구니는 로컬 SQLite 파일 `data/shop.sqlite`에 저장되므로 같은 쿠키로 서버 재시작 후에도 조회할 수 있습니다. 쿠키의 유효기간은 30일입니다.

## Swagger UI

서버 실행 후 [Swagger UI](http://localhost:3000/swagger.html)를 엽니다. 각 API에서 **Try it out → Execute**를 누르면 실제 요청을 보냅니다. 빈 장바구니에서 `POST /api/cart`의 기본 예제를 한 번 실행한 뒤 `GET /api/cart`를 호출하면 젤펜 2개와 합계 3,000원을 확인할 수 있습니다. 쿠키는 브라우저가 자동으로 관리합니다.

[OpenAPI 3.0.3 명세](public/openapi.yaml)는 `/openapi.yaml`에서도 제공됩니다. Swagger UI의 스크립트와 스타일은 CDN에서 불러오므로 화면을 열려면 인터넷 연결이 필요합니다.

## PowerShell 실습

새 세션에서 아래 순서로 실행하면 젤펜 2개(3,000원)와 노트 1개(3,500원)가 담겨 `totalQuantity`는 3, `totalAmount`는 6500이 됩니다.

```powershell
$api = 'http://localhost:3000/api'
Invoke-RestMethod "$api/products"
Invoke-RestMethod "$api/cart" -Method Post -ContentType 'application/json' -Body '{"productId":"pen","quantity":2}' -SessionVariable shop
Invoke-RestMethod "$api/cart" -Method Post -ContentType 'application/json' -Body '{"productId":"notebook","quantity":1}' -WebSession $shop
Invoke-RestMethod "$api/cart" -WebSession $shop | ConvertTo-Json -Depth 4
```

// API 통합 테스트: 실행 중인 서버(npm run dev)에 실제 요청을 보내 openapi.yaml 명세와 비교한다.
// 실행: npm test   (서버 주소 변경: $env:BASE_URL='http://localhost:3001'; npm test)
import { describe, test } from "node:test"
import assert from "node:assert/strict"

const BASE = process.env.BASE_URL ?? "http://localhost:3000"

/** 테스트마다 새 장바구니를 쓰기 위한 간단한 쿠키 보관 클라이언트 */
function newSession() {
  let cookie: string | undefined
  return {
    async get(path: string) {
      const res = await fetch(BASE + path, { headers: cookie ? { cookie } : {} })
      return { status: res.status, headers: res.headers, body: await res.json() }
    },
    async post(path: string, body: unknown, raw = false) {
      const res = await fetch(BASE + path, {
        method: "POST",
        headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
        body: raw ? (body as string) : JSON.stringify(body),
      })
      const setCookie = res.headers.get("set-cookie")
      if (setCookie) cookie = setCookie.split(";")[0]
      return { status: res.status, headers: res.headers, body: await res.json() }
    },
    async send(method: "PATCH" | "DELETE", path: string, body?: unknown, raw = false) {
      const res = await fetch(BASE + path, {
        method,
        headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : raw ? (body as string) : JSON.stringify(body),
      })
      return { status: res.status, headers: res.headers, body: await res.json() }
    },
  }
}

/** Cart 스키마 + 금액 계산 규칙(소계 = 단가×수량, 총계 = 소계/수량의 합) 검증 */
function assertValidCart(cart: any) {
  assert.equal(cart.currency, "KRW")
  assert.ok(Array.isArray(cart.items))
  for (const item of cart.items) {
    assert.deepEqual(Object.keys(item).sort(), ["id", "name", "price", "quantity", "shippingFee", "subtotal"])
    assert.ok(Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 99)
    assert.equal(item.subtotal, item.price * item.quantity)
  }
  assert.equal(cart.totalQuantity, cart.items.reduce((s: number, i: any) => s + i.quantity, 0))
  assert.equal(cart.totalAmount, cart.items.reduce((s: number, i: any) => s + i.subtotal, 0))
  // 배송비는 상품 1종당 1회, 총 주문금액 = 상품금액 + 배송비
  assert.equal(cart.totalShippingFee, cart.items.reduce((s: number, i: any) => s + i.shippingFee, 0))
  assert.equal(cart.orderAmount, cart.totalAmount + cart.totalShippingFee)
}

describe("상품 API", () => {
  test("GET /api/products → 200, KRW 통화와 상품 9종", async () => {
    const { status, body } = await newSession().get("/api/products")
    assert.equal(status, 200)
    assert.equal(body.currency, "KRW")
    assert.equal(body.products.length, 9)
    for (const p of body.products) {
      assert.equal(typeof p.id, "string")
      assert.equal(typeof p.name, "string")
      assert.ok(Number.isInteger(p.price) && p.price >= 0)
      assert.ok(Number.isInteger(p.shippingFee) && p.shippingFee >= 0)
    }
  })

  test("GET /api/products/pen → 200, 검정 젤펜 1,500원", async () => {
    const { status, body } = await newSession().get("/api/products/pen")
    assert.equal(status, 200)
    assert.deepEqual(body, { currency: "KRW", product: { id: "pen", name: "검정 젤펜", price: 1500, shippingFee: 0 } })
  })

  test("GET /api/products/없는ID → 404 + error 메시지", async () => {
    const { status, body } = await newSession().get("/api/products/eraser")
    assert.equal(status, 404)
    assert.equal(body.error, "상품을 찾을 수 없습니다.")
  })
})

describe("장바구니 API - 정상 흐름", () => {
  test("쿠키 없이 GET /api/cart → 빈 장바구니, 합계 0", async () => {
    const { status, body } = await newSession().get("/api/cart")
    assert.equal(status, 200)
    assert.deepEqual(body, { currency: "KRW", items: [], totalQuantity: 0, totalAmount: 0, totalShippingFee: 0, orderAmount: 0 })
  })

  test("첫 담기 시 week14-cart 쿠키 발급(HttpOnly, Path=/api/cart, 30일)", async () => {
    const { status, headers } = await newSession().post("/api/cart", { productId: "pen", quantity: 2 })
    assert.equal(status, 200)
    const setCookie = headers.get("set-cookie") ?? ""
    assert.match(setCookie, /^week14-cart=[0-9a-f-]{36};/)
    assert.match(setCookie, /HttpOnly/i)
    assert.match(setCookie, /Path=\/api\/cart/i)
    assert.match(setCookie, /Max-Age=2592000/i)
  })

  test("젤펜 2개 + 노트 1개 → 총수량 3, 총액 6,500원 (README 시나리오)", async () => {
    const s = newSession()
    const first = await s.post("/api/cart", { productId: "pen", quantity: 2 })
    assert.deepEqual(first.body, {
      currency: "KRW",
      items: [{ id: "pen", name: "검정 젤펜", price: 1500, shippingFee: 0, quantity: 2, subtotal: 3000 }],
      totalQuantity: 2,
      totalAmount: 3000,
      totalShippingFee: 0,
      orderAmount: 3000,
    })
    await s.post("/api/cart", { productId: "notebook", quantity: 1 })
    const { body } = await s.get("/api/cart")
    assertValidCart(body)
    assert.equal(body.totalQuantity, 3)
    assert.equal(body.totalAmount, 6500)
  })

  test("같은 상품을 다시 담으면 수량이 누적된다", async () => {
    const s = newSession()
    await s.post("/api/cart", { productId: "pouch", quantity: 2 })
    const { body } = await s.post("/api/cart", { productId: "pouch", quantity: 3 })
    assertValidCart(body)
    assert.equal(body.items.length, 1)
    assert.equal(body.items[0].quantity, 5)
    assert.equal(body.items[0].subtotal, 40000)
  })

  test("경계값: 한 번에 99개 담기 허용 (18,000원 × 99 = 1,782,000원)", async () => {
    const { status, body } = await newSession().post("/api/cart", { productId: "tumbler", quantity: 99 })
    assert.equal(status, 200)
    assertValidCart(body)
    assert.equal(body.totalAmount, 1_782_000)
  })
})

describe("장바구니 API - 오류 처리", () => {
  const badBodies: [string, unknown][] = [
    ["수량 0", { productId: "pen", quantity: 0 }],
    ["수량 100", { productId: "pen", quantity: 100 }],
    ["수량 음수", { productId: "pen", quantity: -1 }],
    ["수량 소수", { productId: "pen", quantity: 1.5 }],
    ["수량이 문자열", { productId: "pen", quantity: "2" }],
    ["수량 누락", { productId: "pen" }],
    ["productId 누락", { quantity: 1 }],
    ["productId가 숫자", { productId: 1, quantity: 1 }],
  ]
  for (const [name, body] of badBodies) {
    test(`400: ${name}`, async () => {
      const res = await newSession().post("/api/cart", body)
      assert.equal(res.status, 400)
      assert.equal(res.body.error, "상품 ID와 1~99 사이의 정수 수량을 입력하세요.")
      assert.equal(res.headers.get("set-cookie"), null, "실패한 요청은 쿠키를 발급하지 않는다")
    })
  }

  test("400: JSON 형식이 아닌 본문", async () => {
    const res = await newSession().post("/api/cart", "{productId: pen", true)
    assert.equal(res.status, 400)
    assert.equal(typeof res.body.error, "string")
  })

  test("404: 등록되지 않은 상품 담기", async () => {
    const res = await newSession().post("/api/cart", { productId: "eraser", quantity: 1 })
    assert.equal(res.status, 404)
    assert.equal(res.body.error, "상품을 찾을 수 없습니다.")
  })

  test("409: 누적 수량이 99개를 넘으면 거부하고 기존 수량은 유지", async () => {
    const s = newSession()
    await s.post("/api/cart", { productId: "pen", quantity: 98 })
    assert.equal((await s.post("/api/cart", { productId: "pen", quantity: 1 })).status, 200) // 99개 OK
    const over = await s.post("/api/cart", { productId: "pen", quantity: 1 })
    assert.equal(over.status, 409)
    assert.equal(over.body.error, "한 상품은 최대 99개까지 담을 수 있습니다.")
    const { body } = await s.get("/api/cart")
    assert.equal(body.items[0].quantity, 99)
    assert.equal(body.totalAmount, 148_500)
  })

  test("다른 쿠키(다른 사용자)의 장바구니는 섞이지 않는다", async () => {
    const a = newSession()
    const b = newSession()
    await a.post("/api/cart", { productId: "pen", quantity: 1 })
    await b.post("/api/cart", { productId: "notebook", quantity: 2 })
    assert.deepEqual((await a.get("/api/cart")).body.items.map((i: any) => i.id), ["pen"])
    assert.deepEqual((await b.get("/api/cart")).body.items.map((i: any) => i.id), ["notebook"])
  })
})

describe("장바구니 API - 수량 변경(PATCH)·상품 빼기(DELETE)", () => {
  async function filledSession() {
    const s = newSession()
    await s.post("/api/cart", { productId: "pen", quantity: 2 })
    await s.post("/api/cart", { productId: "notebook", quantity: 1 })
    return s
  }

  test("PATCH: 수량을 누적이 아니라 지정한 값으로 변경하고 합계 재계산", async () => {
    const s = await filledSession()
    const { status, body } = await s.send("PATCH", "/api/cart/pen", { quantity: 5 })
    assert.equal(status, 200)
    assertValidCart(body)
    assert.equal(body.items.find((i: any) => i.id === "pen").quantity, 5)
    assert.equal(body.totalQuantity, 6)
    assert.equal(body.totalAmount, 5 * 1500 + 3500)
  })

  test("PATCH: 경계값 1과 99 허용", async () => {
    const s = await filledSession()
    assert.equal((await s.send("PATCH", "/api/cart/pen", { quantity: 1 })).body.totalAmount, 1500 + 3500)
    assert.equal((await s.send("PATCH", "/api/cart/pen", { quantity: 99 })).body.totalAmount, 99 * 1500 + 3500)
  })

  for (const [name, body] of [
    ["수량 0", { quantity: 0 }], ["수량 100", { quantity: 100 }], ["수량 소수", { quantity: 2.5 }],
    ["수량 문자열", { quantity: "3" }], ["수량 누락", {}],
  ] as const) {
    test(`PATCH 400: ${name} → 기존 수량 유지`, async () => {
      const s = await filledSession()
      const res = await s.send("PATCH", "/api/cart/pen", body)
      assert.equal(res.status, 400)
      assert.equal(res.body.error, "1~99 사이의 정수 수량을 입력하세요.")
      assert.equal((await s.get("/api/cart")).body.totalAmount, 6500)
    })
  }

  test("PATCH 400: JSON 형식이 아닌 본문", async () => {
    const s = await filledSession()
    assert.equal((await s.send("PATCH", "/api/cart/pen", "{quantity", true)).status, 400)
  })

  test("PATCH 404: 장바구니에 없는 상품 / 등록되지 않은 상품 / 쿠키 없음", async () => {
    const s = await filledSession()
    const notInCart = await s.send("PATCH", "/api/cart/tumbler", { quantity: 1 })
    assert.equal(notInCart.status, 404)
    assert.equal(notInCart.body.error, "장바구니에 담기지 않은 상품입니다.")
    const unknown = await s.send("PATCH", "/api/cart/eraser", { quantity: 1 })
    assert.equal(unknown.status, 404)
    assert.equal(unknown.body.error, "상품을 찾을 수 없습니다.")
    assert.equal((await newSession().send("PATCH", "/api/cart/pen", { quantity: 1 })).status, 404)
  })

  test("DELETE: 상품을 빼면 남은 품목으로 합계 재계산", async () => {
    const s = await filledSession()
    const { status, body } = await s.send("DELETE", "/api/cart/pen")
    assert.equal(status, 200)
    assertValidCart(body)
    assert.deepEqual(body.items.map((i: any) => i.id), ["notebook"])
    assert.equal(body.totalQuantity, 1)
    assert.equal(body.totalAmount, 3500)
  })

  test("DELETE: 마지막 상품을 빼면 빈 장바구니, 다시 담으면 1개부터 시작", async () => {
    const s = await filledSession()
    await s.send("DELETE", "/api/cart/pen")
    const { body } = await s.send("DELETE", "/api/cart/notebook")
    assert.deepEqual(body, { currency: "KRW", items: [], totalQuantity: 0, totalAmount: 0, totalShippingFee: 0, orderAmount: 0 })
    const again = await s.post("/api/cart", { productId: "pen", quantity: 1 })
    assert.equal(again.body.items[0].quantity, 1)
    assert.equal(again.headers.get("set-cookie"), null, "기존 쿠키를 계속 사용")
  })

  test("DELETE 404: 이미 뺀 상품 / 등록되지 않은 상품 / 쿠키 없음", async () => {
    const s = await filledSession()
    await s.send("DELETE", "/api/cart/pen")
    const twice = await s.send("DELETE", "/api/cart/pen")
    assert.equal(twice.status, 404)
    assert.equal(twice.body.error, "장바구니에 담기지 않은 상품입니다.")
    assert.equal((await s.send("DELETE", "/api/cart/eraser")).body.error, "상품을 찾을 수 없습니다.")
    assert.equal((await newSession().send("DELETE", "/api/cart/pen")).status, 404)
  })

  test("다른 사용자의 장바구니 상품은 뺄 수 없다", async () => {
    const a = await filledSession()
    const b = newSession()
    await b.post("/api/cart", { productId: "pouch", quantity: 1 })
    assert.equal((await b.send("DELETE", "/api/cart/pen")).status, 404)
    assert.equal((await a.get("/api/cart")).body.totalAmount, 6500)
  })
})

describe("새 상품과 배송비", () => {
  const expected: [string, string, number, number][] = [
    ["aluminum-tumbler", "알루미늄 텀블러", 20000, 3000],
    ["spring-notebook", "스프링 노트", 5000, 2000],
    ["keyboard", "키보드", 30000, 500],
    ["wood-glue", "목공풀", 2500, 0],
    ["washing-machine", "세탁기", 5000000, 10000],
  ]
  for (const [id, name, price, shippingFee] of expected) {
    test(`GET /api/products/${id} → ${name} ${price}원, 배송비 ${shippingFee}원`, async () => {
      const { status, body } = await newSession().get(`/api/products/${id}`)
      assert.equal(status, 200)
      assert.deepEqual(body.product, { id, name, price, shippingFee })
    })
  }

  test("배송비는 수량과 관계없이 상품 1종당 1회만 부과", async () => {
    const s = newSession()
    const { body } = await s.post("/api/cart", { productId: "keyboard", quantity: 3 })
    assertValidCart(body)
    assert.equal(body.totalAmount, 90000)
    assert.equal(body.totalShippingFee, 500)
    assert.equal(body.orderAmount, 90500)
  })

  test("여러 상품: 상품금액·배송비·총 주문금액 계산", async () => {
    const s = newSession()
    await s.post("/api/cart", { productId: "aluminum-tumbler", quantity: 2 }) // 40,000 + 3,000
    await s.post("/api/cart", { productId: "spring-notebook", quantity: 1 })  // 5,000 + 2,000
    await s.post("/api/cart", { productId: "wood-glue", quantity: 4 })        // 10,000 + 0
    await s.post("/api/cart", { productId: "pen", quantity: 1 })              // 1,500 + 0
    const { body } = await s.get("/api/cart")
    assertValidCart(body)
    assert.equal(body.totalAmount, 56500)
    assert.equal(body.totalShippingFee, 5000)
    assert.equal(body.orderAmount, 61500)
  })

  test("상품을 빼면 그 상품의 배송비도 빠진다", async () => {
    const s = newSession()
    await s.post("/api/cart", { productId: "aluminum-tumbler", quantity: 1 })
    await s.post("/api/cart", { productId: "spring-notebook", quantity: 1 })
    const { body } = await s.send("DELETE", "/api/cart/aluminum-tumbler")
    assertValidCart(body)
    assert.equal(body.totalShippingFee, 2000)
    assert.equal(body.orderAmount, 7000)
  })

  test("고가 상품: 세탁기 99대 = 495,000,000원 + 배송비 10,000원 (정수 계산 오차 없음)", async () => {
    const { body } = await newSession().post("/api/cart", { productId: "washing-machine", quantity: 99 })
    assertValidCart(body)
    assert.equal(body.totalAmount, 495_000_000)
    assert.equal(body.orderAmount, 495_010_000)
  })
})

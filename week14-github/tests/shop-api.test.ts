// 프론트엔드 API 클라이언트 단위 테스트 (서버 없이 fetch를 가짜로 대체)
import { afterEach, describe, test } from "node:test"
import assert from "node:assert/strict"
import {
  ApiError, addToCart, fetchCart, formatShipping, formatWon, sortProducts, removeCartItem, updateCartItem, validateQuantity,
} from "../lib/shop-api.ts"

const realFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = realFetch })

function mockFetch(status: number, body: unknown) {
  const calls: { url: string; init?: RequestInit }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
  }) as typeof fetch
  return calls
}

describe("금액·수량 표시", () => {
  test("formatWon: 천 단위 구분 + 원", () => {
    assert.equal(formatWon(0), "0원")
    assert.equal(formatWon(1500), "1,500원")
    assert.equal(formatWon(1782000), "1,782,000원")
  })

  test("formatShipping: 0원은 무료배송, 그 외는 배송비 금액", () => {
    assert.equal(formatShipping(0), "무료배송")
    assert.equal(formatShipping(500), "배송비 500원")
    assert.equal(formatShipping(10000), "배송비 10,000원")
  })

  test("validateQuantity: 1~99 정수만 허용", () => {
    for (const ok of [1, 2, 99]) assert.equal(validateQuantity(ok), null)
    for (const bad of [0, 100, -1, 1.5, NaN]) assert.match(validateQuantity(bad) ?? "", /1~99/)
  })
})

describe("API 클라이언트", () => {
  test("addToCart는 명세대로 JSON 본문을 POST 한다", async () => {
    const cart = { currency: "KRW", items: [], totalQuantity: 0, totalAmount: 0 }
    const calls = mockFetch(200, cart)
    assert.deepEqual(await addToCart("pen", 2), cart)
    assert.equal(calls[0].url, "/api/cart")
    assert.equal(calls[0].init?.method, "POST")
    assert.deepEqual(JSON.parse(calls[0].init?.body as string), { productId: "pen", quantity: 2 })
  })

  test("updateCartItem은 PATCH /api/cart/{id}로 수량만 보낸다", async () => {
    const calls = mockFetch(200, { currency: "KRW", items: [], totalQuantity: 0, totalAmount: 0 })
    await updateCartItem("pen", 3)
    assert.equal(calls[0].url, "/api/cart/pen")
    assert.equal(calls[0].init?.method, "PATCH")
    assert.deepEqual(JSON.parse(calls[0].init?.body as string), { quantity: 3 })
  })

  test("removeCartItem은 DELETE /api/cart/{id}를 보내고, 404는 ApiError", async () => {
    const calls = mockFetch(404, { error: "장바구니에 담기지 않은 상품입니다." })
    await assert.rejects(removeCartItem("pen"), (err: unknown) =>
      err instanceof ApiError && err.status === 404 && err.message === "장바구니에 담기지 않은 상품입니다.")
    assert.equal(calls[0].url, "/api/cart/pen")
    assert.equal(calls[0].init?.method, "DELETE")
  })

  for (const [status, message] of [
    [400, "상품 ID와 1~99 사이의 정수 수량을 입력하세요."],
    [404, "상품을 찾을 수 없습니다."],
    [409, "한 상품은 최대 99개까지 담을 수 있습니다."],
  ] as const) {
    test(`${status} 응답은 서버의 error 메시지를 담은 ApiError로 변환`, async () => {
      mockFetch(status, { error: message })
      await assert.rejects(addToCart("pen", 1), (err: unknown) =>
        err instanceof ApiError && err.status === status && err.message === message)
    })
  }

  test("error 필드가 없는 실패 응답은 HTTP 상태를 포함한 기본 메시지", async () => {
    mockFetch(500, {})
    await assert.rejects(fetchCart(), (err: unknown) =>
      err instanceof ApiError && err.status === 500 && /500/.test(err.message))
  })

  test("네트워크 오류는 status 0 ApiError", async () => {
    globalThis.fetch = (async () => { throw new TypeError("failed") }) as typeof fetch
    await assert.rejects(fetchCart(), (err: unknown) => err instanceof ApiError && err.status === 0)
  })
})

describe("상품 정렬", () => {
  const list = [
    { id: "notebook", name: "무지 노트", price: 3500, shippingFee: 0 },
    { id: "washing-machine", name: "세탁기", price: 5000000, shippingFee: 10000 },
    { id: "wood-glue", name: "목공풀", price: 2500, shippingFee: 0 },
    { id: "keyboard", name: "키보드", price: 30000, shippingFee: 500 },
    { id: "same-b", name: "나 상품", price: 2500, shippingFee: 0 },
  ]
  const ids = (items: { id: string }[]) => items.map(p => p.id)

  test("추천순: 서버가 준 순서 그대로", () => {
    assert.deepEqual(ids(sortProducts(list, "recommended")), ids(list))
  })

  test("낮은가격순: 가격 오름차순, 같은 가격은 이름순", () => {
    assert.deepEqual(ids(sortProducts(list, "price-asc")),
      ["same-b", "wood-glue", "notebook", "keyboard", "washing-machine"])
  })

  test("높은가격순: 가격 내림차순, 같은 가격은 이름순", () => {
    assert.deepEqual(ids(sortProducts(list, "price-desc")),
      ["washing-machine", "keyboard", "notebook", "same-b", "wood-glue"])
  })

  test("원본 배열은 바뀌지 않는다", () => {
    const before = ids(list)
    sortProducts(list, "price-desc")
    assert.deepEqual(ids(list), before)
  })

  test("빈 목록도 처리", () => {
    assert.deepEqual(sortProducts([], "price-asc"), [])
  })
})

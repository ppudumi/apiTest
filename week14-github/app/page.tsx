"use client"

import { FormEvent, useEffect, useMemo, useState } from "react"
import {
  ApiError, Cart, CartItem, MAX_QUANTITY, MIN_QUANTITY, Product, SortOrder, sortOptions, sortProducts,
  addToCart, fetchCart, fetchProducts, formatShipping, formatWon, removeCartItem, updateCartItem, validateQuantity,
} from "@/lib/shop-api"

type Notice = { kind: "ok" | "error"; text: string }

// 상품 이미지 대신 쓰는 아이콘
const thumbnails: Record<string, string> = {
  notebook: "📓", pen: "🖊️", pouch: "👝", tumbler: "🥤",
  "aluminum-tumbler": "🥫", "spring-notebook": "📒", keyboard: "⌨️", "wood-glue": "🧴", "washing-machine": "🧺",
}

function tomorrowLabel() {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000)
  const day = "일월화수목금토"[date.getDay()]
  return `내일(${day}) ${date.getMonth() + 1}/${date.getDate()} 도착 보장`
}

export default function ShopPage() {
  const [products, setProducts] = useState<Product[]>([])
  const [cart, setCart] = useState<Cart | null>(null)
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const [search, setSearch] = useState("")
  const [sortOrder, setSortOrder] = useState<SortOrder>("recommended")
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [pending, setPending] = useState<string | null>(null)
  const [notices, setNotices] = useState<Record<string, Notice>>({})
  const [arrival, setArrival] = useState("")

  async function load() {
    setLoading(true)
    setLoadError(null)
    try {
      // 상품 목록과 현재 장바구니를 동시에 조회
      const [productList, currentCart] = await Promise.all([fetchProducts(), fetchCart()])
      setProducts(productList)
      setCart(currentCart)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "데이터를 불러오지 못했습니다.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    setArrival(tomorrowLabel())
    load()
  }, [])

  const visibleProducts = useMemo(
    () => sortProducts(products.filter(p => p.name.includes(search.trim())), sortOrder),
    [products, search, sortOrder],
  )

  function showNotice(key: string, notice: Notice) {
    setNotices(prev => ({ ...prev, [key]: notice }))
  }

  /**
   * 장바구니를 바꾸는 요청은 한 번에 하나씩만 보낸다.
   * (첫 담기 응답으로 쿠키가 발급되기 전에 요청이 겹치면 서버가 장바구니를 두 개 만들 수 있음)
   */
  async function mutate(key: string, action: () => Promise<Cart>, success?: string) {
    if (pending) return
    setPending(key)
    try {
      setCart(await action())
      setNotices(prev => {
        const next = { ...prev }
        if (success) next[key] = { kind: "ok", text: success }
        else delete next[key]
        return next
      })
    } catch (error) {
      showNotice(key, { kind: "error", text: describeError(error) })
    } finally {
      setPending(null)
    }
  }

  function handleAdd(event: FormEvent, product: Product) {
    event.preventDefault()
    const quantity = Number(quantities[product.id] ?? "1")
    const invalid = validateQuantity(quantity)
    if (invalid) return showNotice(product.id, { kind: "error", text: invalid })
    mutate(product.id, () => addToCart(product.id, quantity), `장바구니에 ${quantity}개를 담았습니다.`)
  }

  function handleChangeQuantity(item: CartItem, quantity: number) {
    const key = `cart-${item.id}`
    const invalid = validateQuantity(quantity)
    if (invalid) return showNotice(key, { kind: "error", text: invalid })
    mutate(key, () => updateCartItem(item.id, quantity))
  }

  function handleRemove(item: CartItem) {
    mutate(`cart-${item.id}`, () => removeCartItem(item.id))
  }

  const cartCount = cart?.items.length ?? 0

  return (
    <>
      <div className="topbar">
        <div className="inner">
          <span className="unavailable" title="사용할 수 없는 기능">즐겨찾기</span><span className="unavailable" title="사용할 수 없는 기능">입점신청</span>
          <span className="right unavailable" title="사용할 수 없는 기능">로그인 · 회원가입 · 고객센터</span>
        </div>
      </div>

      <header className="header">
        <div className="inner">
          <a className="logo" href="/">문구<span>마켓</span></a>
          <div className="search">
            <select className="unavailable" title="사용할 수 없는 기능" aria-label="카테고리" defaultValue="all"><option value="all">전체</option></select>
            <input
              placeholder="찾고 싶은 상품을 검색해보세요!"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
            <button className="unavailable" title="사용할 수 없는 기능" aria-label="검색">🔍</button>
          </div>
          <a className="cart-link" href="#cart">
            <span className="cart-icon">🛒<b data-testid="cart-count">{cartCount}</b></span>
            장바구니
          </a>
        </div>
      </header>

      <nav className="catbar">
        <div className="inner">
          <span className="cat-button unavailable" title="사용할 수 없는 기능">☰ 카테고리</span>
          <span className="unavailable" title="사용할 수 없는 기능">문구/오피스</span><span className="unavailable" title="사용할 수 없는 기능">생활용품</span><span className="unavailable" title="사용할 수 없는 기능">주방용품</span>
          <a href="/swagger.html" target="_blank">API 명세</a>
        </div>
      </nav>

      <main className="inner page">
        {loading && <p className="status">불러오는 중…</p>}

        {loadError && (
          <div className="status error" role="alert">
            {loadError} <button className="btn-outline" onClick={load}>다시 시도</button>
          </div>
        )}

        {!loading && !loadError && (
          <>
            <section aria-labelledby="products-title">
              <h2 id="products-title" className="section-title">
                {search.trim() ? <>‘{search.trim()}’ 검색결과</> : "오늘의 추천 상품"}
              </h2>
              <div className="sort-bar" role="group" aria-label="정렬">
                {sortOptions.map(option => (
                  <button
                    key={option.value}
                    type="button"
                    className={sortOrder === option.value ? "active" : ""}
                    aria-pressed={sortOrder === option.value}
                    onClick={() => setSortOrder(option.value)}
                  >
                    {sortOrder === option.value && "✓ "}{option.label}
                  </button>
                ))}
                <span className="sort-count">{visibleProducts.length}개 상품</span>
              </div>
              {visibleProducts.length === 0 ? (
                <p className="status">검색 결과가 없습니다.</p>
              ) : (
                <ul className="grid">
                  {visibleProducts.map(product => {
                    const inCart = cart?.items.find(item => item.id === product.id)?.quantity ?? 0
                    const notice = notices[product.id]
                    return (
                      <li key={product.id} className="card" data-testid={`product-${product.id}`}>
                        <div className="thumb">{thumbnails[product.id] ?? "📦"}</div>
                        <div className="name">{product.name}</div>
                        <div className="price"><strong>{product.price.toLocaleString("ko-KR")}</strong>원</div>
                        <div className="arrival">{arrival}</div>
                        <div className={product.shippingFee === 0 ? "free" : "fee"}>{formatShipping(product.shippingFee)}</div>
                        {inCart > 0 && <div className="in-cart">장바구니에 {inCart}개</div>}
                        <form noValidate onSubmit={event => handleAdd(event, product)}>
                          <input
                            aria-label={`${product.name} 수량`}
                            type="number" min={MIN_QUANTITY} max={MAX_QUANTITY} step={1}
                            value={quantities[product.id] ?? "1"}
                            onChange={event => setQuantities({ ...quantities, [product.id]: event.target.value })}
                          />
                          <button type="submit" className="btn-outline" disabled={pending !== null}>
                            {pending === product.id ? "담는 중…" : "장바구니 담기"}
                          </button>
                        </form>
                        {notice && (
                          <p className={`notice ${notice.kind}`} role={notice.kind === "error" ? "alert" : "status"}>
                            {notice.text}
                          </p>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <section id="cart" aria-labelledby="cart-title" className="cart-section">
              <h2 id="cart-title" className="cart-title">🛒 장바구니</h2>
              <div className="cart-tab">일반구매 ({cartCount})</div>

              {!cart || cart.items.length === 0 ? (
                <div className="empty">장바구니에 담은 상품이 없습니다.</div>
              ) : (
                <>
                  <table className="cart">
                    <thead>
                      <tr>
                        <th colSpan={2}>상품정보</th>
                        <th>수량</th>
                        <th>상품금액</th>
                        <th>배송비</th>
                        <th aria-label="삭제" />
                      </tr>
                    </thead>
                    <tbody>
                      {cart.items.map(item => {
                        const key = `cart-${item.id}`
                        const notice = notices[key]
                        const busy = pending !== null
                        return (
                          <tr key={item.id} data-testid={`cart-${item.id}`}>
                            <td className="thumb-cell">{thumbnails[item.id] ?? "📦"}</td>
                            <td>
                              <div className="name">{item.name}</div>
                              <div className="arrival">{arrival}</div>
                              <div className="unit">{formatWon(item.price)}</div>
                              {notice && <p className={`notice ${notice.kind}`} role="alert">{notice.text}</p>}
                            </td>
                            <td>
                              <div className="stepper">
                                <button
                                  aria-label={`${item.name} 수량 줄이기`}
                                  disabled={busy || item.quantity <= MIN_QUANTITY}
                                  onClick={() => handleChangeQuantity(item, item.quantity - 1)}
                                >−</button>
                                <span data-testid={`qty-${item.id}`}>{item.quantity}</span>
                                <button
                                  aria-label={`${item.name} 수량 늘리기`}
                                  disabled={busy || item.quantity >= MAX_QUANTITY}
                                  onClick={() => handleChangeQuantity(item, item.quantity + 1)}
                                >+</button>
                              </div>
                            </td>
                            <td className="num subtotal">{formatWon(item.subtotal)}</td>
                            <td className="num shipping">{item.shippingFee === 0 ? "무료" : formatWon(item.shippingFee)}</td>
                            <td>
                              <button
                                className="remove"
                                aria-label={`${item.name} 빼기`}
                                disabled={busy}
                                onClick={() => handleRemove(item)}
                              >✕</button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>

                  <div className="summary">
                    <span>총 상품가격 <b>{formatWon(cart.totalAmount)}</b></span>
                    <span className="op">+</span>
                    <span>총 배송비 <b data-testid="total-shipping">{formatWon(cart.totalShippingFee)}</b></span>
                    <span className="op">=</span>
                    <span className="grand">
                      총 주문금액 <b data-testid="order-amount">{formatWon(cart.orderAmount)}</b>
                    </span>
                    <span className="count" data-testid="total-quantity">(총 {cart.totalQuantity}개)</span>
                  </div>
                </>
              )}

              <div className="cart-actions">
                <a className="btn-outline big" href="#">계속 쇼핑하기</a>
                <button
                  className="btn-primary big unavailable" title="사용할 수 없는 기능"
                  disabled={!cart || cart.items.length === 0}
                  onClick={() => alert("주문 API는 이번 실습 명세에 없어 구현하지 않았습니다.")}
                >구매하기</button>
              </div>
            </section>
          </>
        )}
      </main>
      <footer className="footer">Week 14 고급웹프로그래밍 실습 · 가상 쇼핑몰</footer>
    </>
  )
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    switch (error.status) {
      case 400: return `입력 오류: ${error.message}`
      case 404: return `찾을 수 없음: ${error.message}`
      case 409: return `수량 초과: ${error.message}`
      default: return error.message
    }
  }
  return "알 수 없는 오류가 발생했습니다."
}

// 프론트엔드에서 사용하는 API 클라이언트 (public/openapi.yaml 명세 기준)

export type Product = { id: string; name: string; price: number; shippingFee: number }
export type CartItem = Product & { quantity: number; subtotal: number }
export type Cart = {
  currency: "KRW"
  items: CartItem[]
  totalQuantity: number
  totalAmount: number       // 상품금액 합계(배송비 제외)
  totalShippingFee: number  // 배송비 합계
  orderAmount: number       // 총 주문금액 = totalAmount + totalShippingFee
}

/** 배송비 표시: 0원이면 "무료배송" */
export function formatShipping(fee: number): string {
  return fee === 0 ? "무료배송" : `배송비 ${formatWon(fee)}`
}

export const MIN_QUANTITY = 1
export const MAX_QUANTITY = 99

/** API가 2xx가 아닌 응답을 보냈을 때 던지는 오류. status로 400/404/409를 구분한다. */
export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = "ApiError"
    this.status = status
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, { cache: "no-store", ...init })
  } catch {
    throw new ApiError(0, "서버에 연결할 수 없습니다. 서버가 실행 중인지 확인하세요.")
  }
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    // 명세의 Error 스키마: { error: string }
    const message = typeof body?.error === "string" ? body.error : `요청이 실패했습니다. (HTTP ${response.status})`
    throw new ApiError(response.status, message)
  }
  return body as T
}

export async function fetchProducts(): Promise<Product[]> {
  const data = await request<{ currency: "KRW"; products: Product[] }>("/api/products")
  return data.products
}

export function fetchCart(): Promise<Cart> {
  return request<Cart>("/api/cart")
}

export function addToCart(productId: string, quantity: number): Promise<Cart> {
  return request<Cart>("/api/cart", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, quantity }),
  })
}

/** PATCH /api/cart/{productId}: 담긴 상품의 수량을 지정한 값으로 변경 */
export function updateCartItem(productId: string, quantity: number): Promise<Cart> {
  return request<Cart>(`/api/cart/${encodeURIComponent(productId)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ quantity }),
  })
}

/** DELETE /api/cart/{productId}: 상품 빼기 */
export function removeCartItem(productId: string): Promise<Cart> {
  return request<Cart>(`/api/cart/${encodeURIComponent(productId)}`, { method: "DELETE" })
}

export type SortOrder = "recommended" | "price-asc" | "price-desc"

export const sortOptions: { value: SortOrder; label: string }[] = [
  { value: "recommended", label: "추천순" },
  { value: "price-asc", label: "낮은가격순" },
  { value: "price-desc", label: "높은가격순" },
]

/**
 * 상품 정렬 (원본 배열은 바꾸지 않음).
 * recommended: 서버가 준 순서 그대로, price-asc/desc: 가격순, 가격이 같으면 이름순.
 */
export function sortProducts<T extends Product>(list: T[], order: SortOrder): T[] {
  if (order === "recommended") return [...list]
  const direction = order === "price-asc" ? 1 : -1
  return [...list].sort((a, b) => (a.price - b.price) * direction || a.name.localeCompare(b.name, "ko"))
}

/** 원 단위 정수를 "3,000원" 형식으로 표시 */
export function formatWon(amount: number): string {
  return `${amount.toLocaleString("ko-KR")}원`
}

/** 입력값이 명세의 Quantity(1~99 정수)를 만족하는지 검사. 오류 메시지 또는 null 반환 */
export function validateQuantity(value: number): string | null {
  if (!Number.isInteger(value) || value < MIN_QUANTITY || value > MAX_QUANTITY) {
    return `수량은 ${MIN_QUANTITY}~${MAX_QUANTITY} 사이의 정수로 입력하세요.`
  }
  return null
}

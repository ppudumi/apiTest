import type { NextRequest } from "next/server"

export const cartCookieName = "week14-cart"
export const noStoreHeaders = { "Cache-Control": "private, no-store" }

/** 요청 쿠키에서 유효한(UUID v4 형식) 장바구니 ID를 읽는다 */
export function getCartId(request: NextRequest) {
  const value = request.cookies.get(cartCookieName)?.value
  return value && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
    ? value : undefined
}

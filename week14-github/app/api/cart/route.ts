import { randomUUID } from "node:crypto"
import { NextRequest, NextResponse } from "next/server"
import { addItem, readCart } from "@/lib/cart"
import { cartCookieName as cookieName, getCartId, noStoreHeaders as headers } from "@/lib/cart-session"
import { findProduct } from "@/lib/products"

export function GET(request: NextRequest) {
  return NextResponse.json(readCart(getCartId(request)), { headers })
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  if (typeof body?.productId !== "string" || !Number.isInteger(body.quantity)
      || body.quantity < 1 || body.quantity > 99) {
    return NextResponse.json({ error: "상품 ID와 1~99 사이의 정수 수량을 입력하세요." }, { status: 400 })
  }
  if (!findProduct(body.productId)) {
    return NextResponse.json({ error: "상품을 찾을 수 없습니다." }, { status: 404 })
  }
  const existingId = getCartId(request)
  const cartId = existingId ?? randomUUID()
  if (!addItem(cartId, body.productId, body.quantity)) {
    return NextResponse.json({ error: "한 상품은 최대 99개까지 담을 수 있습니다." }, { status: 409 })
  }
  const response = NextResponse.json(readCart(cartId), { headers })
  if (!existingId) {
    response.cookies.set(cookieName, cartId, {
      httpOnly: true, sameSite: "lax", path: "/api/cart", maxAge: 60 * 60 * 24 * 30,
      secure: request.nextUrl.protocol === "https:",
    })
  }
  return response
}

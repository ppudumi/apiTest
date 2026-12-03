import { NextRequest, NextResponse } from "next/server"
import { readCart, removeItem, setItemQuantity } from "@/lib/cart"
import { getCartId, noStoreHeaders as headers } from "@/lib/cart-session"
import { findProduct } from "@/lib/products"

type Context = { params: Promise<{ productId: string }> }

const notInCart = () =>
  NextResponse.json({ error: "장바구니에 담기지 않은 상품입니다." }, { status: 404, headers })

/** PATCH /api/cart/{productId} — 담긴 상품의 수량을 지정한 값으로 변경 */
export async function PATCH(request: NextRequest, context: Context) {
  const { productId } = await context.params
  const body = await request.json().catch(() => null)
  if (!Number.isInteger(body?.quantity) || body.quantity < 1 || body.quantity > 99) {
    return NextResponse.json({ error: "1~99 사이의 정수 수량을 입력하세요." }, { status: 400, headers })
  }
  if (!findProduct(productId)) {
    return NextResponse.json({ error: "상품을 찾을 수 없습니다." }, { status: 404, headers })
  }
  const cartId = getCartId(request)
  if (!cartId || !setItemQuantity(cartId, productId, body.quantity)) return notInCart()
  return NextResponse.json(readCart(cartId), { headers })
}

/** DELETE /api/cart/{productId} — 상품을 장바구니에서 빼기 */
export async function DELETE(request: NextRequest, context: Context) {
  const { productId } = await context.params
  if (!findProduct(productId)) {
    return NextResponse.json({ error: "상품을 찾을 수 없습니다." }, { status: 404, headers })
  }
  const cartId = getCartId(request)
  if (!cartId || !removeItem(cartId, productId)) return notInCart()
  return NextResponse.json(readCart(cartId), { headers })
}

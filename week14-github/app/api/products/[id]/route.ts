import { findProduct } from "@/lib/products"

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const product = findProduct((await context.params).id)
  if (!product) {
    return Response.json({ error: "상품을 찾을 수 없습니다." }, { status: 404 })
  }
  return Response.json({ currency: "KRW", product })
}

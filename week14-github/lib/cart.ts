import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { products } from "./products"

let database: DatabaseSync | undefined

function getDatabase() {
  if (database) return database
  const directory = join(process.cwd(), "data")
  mkdirSync(directory, { recursive: true })
  const db = new DatabaseSync(join(directory, "shop.sqlite"))
  db.exec(`
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS cart_items (
      cart_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
      PRIMARY KEY (cart_id, product_id)
    );
  `)
  database = db
  return db
}

export function readCart(cartId?: string) {
  const rows = cartId ? getDatabase().prepare(
    "SELECT product_id, quantity FROM cart_items WHERE cart_id = ?"
  ).all(cartId) : []
  const quantities = new Map(rows.map(row => [row.product_id, Number(row.quantity)]))
  const items = products.flatMap(product => {
    const quantity = quantities.get(product.id)
    return quantity ? [{ ...product, quantity, subtotal: product.price * quantity }] : []
  })
  const totalAmount = items.reduce((sum, item) => sum + item.subtotal, 0)
  // 배송비는 수량과 관계없이 담긴 상품 1종당 한 번만 부과
  const totalShippingFee = items.reduce((sum, item) => sum + item.shippingFee, 0)
  return {
    currency: "KRW",
    items,
    totalQuantity: items.reduce((sum, item) => sum + item.quantity, 0),
    totalAmount,
    totalShippingFee,
    orderAmount: totalAmount + totalShippingFee,
  }
}

export function addItem(cartId: string, productId: string, quantity: number) {
  const result = getDatabase().prepare(`
    INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)
    ON CONFLICT(cart_id, product_id) DO UPDATE SET quantity = quantity + excluded.quantity
    WHERE quantity + excluded.quantity <= 99
  `).run(cartId, productId, quantity)
  return result.changes !== 0
}

/** 담긴 상품의 수량을 지정한 값(1~99)으로 바꾼다. 장바구니에 없는 상품이면 false */
export function setItemQuantity(cartId: string, productId: string, quantity: number) {
  const result = getDatabase().prepare(
    "UPDATE cart_items SET quantity = ? WHERE cart_id = ? AND product_id = ?"
  ).run(quantity, cartId, productId)
  return result.changes !== 0
}

/** 상품을 장바구니에서 뺀다. 장바구니에 없는 상품이면 false */
export function removeItem(cartId: string, productId: string) {
  const result = getDatabase().prepare(
    "DELETE FROM cart_items WHERE cart_id = ? AND product_id = ?"
  ).run(cartId, productId)
  return result.changes !== 0
}

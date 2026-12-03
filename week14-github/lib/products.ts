// price: 원 단위 단가, shippingFee: 원 단위 배송비(장바구니에 담긴 상품 1종당 1회 부과, 0이면 무료배송)
export const products = [
  { id: "notebook", name: "무지 노트", price: 3500, shippingFee: 0 },
  { id: "pen", name: "검정 젤펜", price: 1500, shippingFee: 0 },
  { id: "pouch", name: "캔버스 필통", price: 8000, shippingFee: 0 },
  { id: "tumbler", name: "스텐 텀블러", price: 18000, shippingFee: 0 },
  { id: "aluminum-tumbler", name: "알루미늄 텀블러", price: 20000, shippingFee: 3000 },
  { id: "spring-notebook", name: "스프링 노트", price: 5000, shippingFee: 2000 },
  { id: "keyboard", name: "키보드", price: 30000, shippingFee: 500 },
  { id: "wood-glue", name: "목공풀", price: 2500, shippingFee: 0 },
  { id: "washing-machine", name: "세탁기", price: 5000000, shippingFee: 10000 },
]

export function findProduct(id: string) {
  return products.find(product => product.id === id)
}

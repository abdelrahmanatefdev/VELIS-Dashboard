const CLOTHING_SIZE_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'XXXXL']

/** Sort common clothing sizes in retail order, then numeric and custom sizes. */
export function compareSizeNames(a: string, b: string): number {
  const left = a.trim().toUpperCase()
  const right = b.trim().toUpperCase()
  const leftOrder = CLOTHING_SIZE_ORDER.indexOf(left)
  const rightOrder = CLOTHING_SIZE_ORDER.indexOf(right)

  if (leftOrder !== -1 || rightOrder !== -1) {
    if (leftOrder === -1) return 1
    if (rightOrder === -1) return -1
    return leftOrder - rightOrder
  }

  const leftNumber = Number(left)
  const rightNumber = Number(right)
  const leftIsNumber = left !== '' && Number.isFinite(leftNumber)
  const rightIsNumber = right !== '' && Number.isFinite(rightNumber)
  if (leftIsNumber && rightIsNumber) return leftNumber - rightNumber
  if (leftIsNumber) return -1
  if (rightIsNumber) return 1
  return left.localeCompare(right, undefined, { numeric: true })
}

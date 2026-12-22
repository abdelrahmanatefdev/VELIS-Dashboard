export function isRecognizedSale(finalShipmentStateCode: number | null | undefined) {
  return finalShipmentStateCode === 45
}

export function recognizedOrderRevenue(stateCode: number | null | undefined, total: number | string | null | undefined) {
  return isRecognizedSale(stateCode) ? Number(total) || 0 : 0
}

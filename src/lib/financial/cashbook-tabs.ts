export const cashbookTabs = [
  { id: 'history', label: 'Transaction history' },
  { id: 'entry', label: 'Manual entry' },
  { id: 'transfer', label: 'Transfer funds' },
  { id: 'expenses', label: 'Expenses' },
] as const

export type CashbookTab = typeof cashbookTabs[number]['id']

export function isCashbookTab(value: string | undefined): value is CashbookTab {
  return cashbookTabs.some((tab) => tab.id === value)
}

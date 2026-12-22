import { redirect } from 'next/navigation'

export default function FinancialTransactionsPage() {
  redirect('/dashboard/cashbook?tab=history')
}

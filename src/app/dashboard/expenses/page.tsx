import { redirect } from 'next/navigation'

export default function ExpensesPage() {
  redirect('/dashboard/cashbook?tab=expenses')
}

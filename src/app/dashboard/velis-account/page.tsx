import FinancialAccountPages from '@/components/financial/financial-account-pages'

const accounts = [
  { dbName: 'Visa' as const, label: 'Visa', description: 'Visa account balance and movements.' },
  { dbName: 'Cash' as const, label: 'Cash', description: 'Cash balance and recorded cash movements.' },
]

export default function VelisAccountPage() {
  return <FinancialAccountPages title="Velis Account" subtitle="Balances and transactions for Visa and cash." accounts={accounts} mergeTransactions />
}

import FinancialAccountPages from '@/components/financial/financial-account-pages'

const accounts = [{ dbName: 'Bosta Wallet' as const, label: 'Bosta Wallet', description: 'Bosta settlements, fees, and wallet movements.' }]

export default function BostaWalletPage() {
  return <FinancialAccountPages title="Bosta Wallet" subtitle="Review the wallet balance and its recorded transactions." accounts={accounts} />
}

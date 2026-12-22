'use client'

import { useEffect, useState } from 'react'
import CashbookEntryForm from './cashbook-entry-form'
import ExpensesManager from './expenses-manager'
import FinancialTransactionsManager from './financial-transactions-manager'
import { Notice } from './cashbook-ui'
import { cashbookTabs, isCashbookTab, type CashbookTab } from '@/lib/financial/cashbook-tabs'

export default function CashbookManager({ initialTab }: { initialTab: CashbookTab }) {
  const [tab, setTab] = useState<CashbookTab>(initialTab)
  const [message, setMessage] = useState('')

  useEffect(() => {
    function onPopState() {
      const value = new URLSearchParams(window.location.search).get('tab') ?? undefined
      setTab(isCashbookTab(value) ? value : 'history')
      setMessage('')
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  function selectTab(next: CashbookTab, notice = '') {
    if (next !== tab) window.history.pushState(null, '', `/dashboard/cashbook?tab=${next}`)
    setTab(next)
    setMessage(notice)
  }

  return <section className="space-y-6">
    <header>
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#6D0B1E]/60">Finance</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[#2A040C]">Cashbook</h1>
      <p className="mt-2 text-sm text-[#6D0B1E]/70">Manage transactions, transfers, and expenses in one place.</p>
    </header>
    <nav aria-label="Cashbook sections" className="flex flex-wrap gap-1.5 rounded-2xl border border-[#6D0B1E]/10 bg-white p-2 shadow-sm">
      {cashbookTabs.map((item) => <button key={item.id} type="button" aria-current={tab === item.id ? 'page' : undefined}
        onClick={() => selectTab(item.id)}
        className={`rounded-xl px-3 py-2.5 text-sm font-medium transition sm:px-4 ${tab === item.id ? 'bg-[#6D0B1E] text-white shadow-sm' : 'text-[#6D0B1E] hover:bg-[#FAF7F8]'}`}>
        {item.label}
      </button>)}
    </nav>
    <Notice error="" success={message} />
    {tab === 'history' && <FinancialTransactionsManager />}
    {(tab === 'entry' || tab === 'transfer') && <CashbookEntryForm key={tab} mode={tab}
      onSaved={() => selectTab('history', tab === 'transfer' ? 'Transfer recorded.' : 'Transaction recorded.')} />}
    {tab === 'expenses' && <ExpensesManager />}
  </section>
}

import { useEffect, useMemo, useState } from 'react'
import { checkBackendHealth } from '../api/client'

const POLL_INTERVAL_MS = 15000

export default function BackendHealthIndicator({ semester, pausePolling = false }) {
  const [status, setStatus] = useState('checking')
  const isValidSemester = semester === 'SEM-3' || semester === 'SEM-4'

  useEffect(() => {
    if (!isValidSemester) {
      setStatus('checking')
      return undefined
    }

    if (pausePolling) {
      return undefined
    }

    let isMounted = true
    setStatus('checking')

    const runHealthCheck = async () => {
      try {
        await checkBackendHealth(semester)
        if (isMounted) {
          setStatus('up')
        }
      } catch {
        if (isMounted) {
          setStatus('down')
        }
      }
    }

    runHealthCheck()
    const intervalId = window.setInterval(runHealthCheck, POLL_INTERVAL_MS)

    return () => {
      isMounted = false
      window.clearInterval(intervalId)
    }
  }, [semester, isValidSemester, pausePolling])

  const indicator = useMemo(() => {
    const suffix = isValidSemester ? ` (${semester})` : ''

    if (pausePolling && isValidSemester) {
      return {
        dotClass: 'bg-cyan-300 animate-pulse',
        label: `Backend task in progress${suffix}`,
      }
    }

    if (status === 'up') {
      return {
        dotClass: 'bg-emerald-400',
        label: `Backend running${suffix}`,
      }
    }

    if (status === 'down') {
      return {
        dotClass: 'bg-rose-400',
        label: `Backend offline${suffix}`,
      }
    }

    return {
      dotClass: 'bg-amber-300 animate-pulse',
      label: `Checking backend${suffix}...`,
    }
  }, [status, semester, isValidSemester, pausePolling])

  return (
    <div className="rounded-full border border-white/20 bg-black/35 px-3 py-1.5 text-xs font-semibold tracking-wide text-slate-100 backdrop-blur-sm">
      <span className="inline-flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${indicator.dotClass}`} />
        {indicator.label}
      </span>
    </div>
  )
}

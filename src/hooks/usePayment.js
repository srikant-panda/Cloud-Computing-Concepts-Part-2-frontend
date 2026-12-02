import { useCallback, useEffect, useRef, useState } from 'react'
import { confirmPayment, createPayment, getPaymentStatus } from '../api/client'

const POLL_INTERVAL_MS = 3000
const POLL_MAX_ATTEMPTS = 60

/**
 * Drives the payment step for payment-capable backends.
 * Mock provider: create → confirm (checkout.confirm_url) → poll until paid.
 * Real gateway later: checkout.redirect_url → open hosted page → poll.
 */
export default function usePayment({ onPaid }) {
  const [phase, setPhase] = useState('idle') // idle|creating|awaiting|confirming|polling|paid|error
  const [checkout, setCheckout] = useState(null)
  const [error, setError] = useState(null)
  const pollTimerRef = useRef(null)
  const pollCountRef = useRef(0)

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      window.clearTimeout(pollTimerRef.current)
      pollTimerRef.current = null
    }
  }, [])

  const pollUntilPaid = useCallback(
    (email, semester) => {
      stopPolling()
      pollCountRef.current = 0
      setPhase('polling')

      const tick = async () => {
        pollCountRef.current += 1
        try {
          const result = await getPaymentStatus(email, semester)
          if (result.supported && result.paid) {
            stopPolling()
            setPhase('paid')
            if (typeof onPaid === 'function') {
              onPaid()
            }
            return
          }
        } catch {
          // transient — keep polling
        }

        if (pollCountRef.current >= POLL_MAX_ATTEMPTS) {
          stopPolling()
          setPhase('error')
          setError('Payment is taking too long to confirm. Check your payment status and retry.')
          return
        }

        pollTimerRef.current = window.setTimeout(tick, POLL_INTERVAL_MS)
      }

      pollTimerRef.current = window.setTimeout(tick, POLL_INTERVAL_MS)
    },
    [onPaid, stopPolling],
  )

  const start = useCallback(
    async ({ email, password, semester }) => {
      stopPolling()
      setPhase('creating')
      setError(null)

      try {
        const data = await createPayment({ email, password }, semester)
        const nextCheckout = data?.checkout || null
        setCheckout(nextCheckout)

        if (nextCheckout?.redirect_url) {
          // Future real gateway: hosted checkout page in a new tab.
          window.open(nextCheckout.redirect_url, '_blank', 'noopener')
          pollUntilPaid(email, semester)
          return
        }

        setPhase('awaiting')
      } catch (e) {
        setPhase('error')
        setError(e?.message || 'Could not start the payment.')
      }
    },
    [pollUntilPaid, stopPolling],
  )

  const confirm = useCallback(
    async ({ email, semester }) => {
      if (!checkout?.confirm_url || !checkout?.provider_ref) {
        setPhase('error')
        setError('Missing payment reference. Please start the payment again.')
        return
      }

      setPhase('confirming')
      setError(null)

      try {
        await confirmPayment(checkout.confirm_url, checkout.provider_ref, semester)
        pollUntilPaid(email, semester)
      } catch (e) {
        setPhase('error')
        setError(e?.message || 'Payment confirmation failed.')
      }
    },
    [checkout, pollUntilPaid],
  )

  const reset = useCallback(() => {
    stopPolling()
    setPhase('idle')
    setCheckout(null)
    setError(null)
  }, [stopPolling])

  useEffect(() => stopPolling, [stopPolling])

  return { phase, checkout, error, start, confirm, reset }
}

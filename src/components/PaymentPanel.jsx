import { motion } from 'framer-motion'

function Spinner() {
  return (
    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-white" />
  )
}

/**
 * Inline payment step shown when the backend reports the email as unpaid.
 * Provider-agnostic: mock shows a confirm button; a real gateway's
 * checkout.redirect_url opens in a new tab and we poll for confirmation.
 */
export default function PaymentPanel({ phase, error, onStart, onConfirm, isDisabled = false }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border border-amber-300/25 bg-amber-500/10 p-4"
    >
      <p className="text-sm font-semibold text-amber-100">
        One-time payment required
      </p>
      <p className="mt-1 text-xs text-amber-100/80">
        A single successful payment unlocks submissions for this email — resubmits never
        need payment again (up to 5 per day, 10 minutes apart).
      </p>

      <div className="mt-3">
        {phase === 'idle' || phase === 'error' ? (
          <button
            type="button"
            disabled={isDisabled}
            onClick={onStart}
            className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/40 transition duration-300 hover:shadow-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {phase === 'error' ? 'Retry payment' : 'Pay & unlock submissions'}
          </button>
        ) : null}

        {phase === 'creating' ? (
          <p className="flex items-center gap-2 text-sm text-amber-100/90">
            <Spinner /> Creating your payment...
          </p>
        ) : null}

        {phase === 'awaiting' ? (
          <button
            type="button"
            disabled={isDisabled}
            onClick={onConfirm}
            className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-900/40 transition duration-300 hover:shadow-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-70"
          >
            Complete payment
          </button>
        ) : null}

        {phase === 'confirming' || phase === 'polling' ? (
          <p className="flex items-center gap-2 text-sm text-amber-100/90">
            <Spinner /> Waiting for payment confirmation...
          </p>
        ) : null}

        {phase === 'paid' ? (
          <p className="text-sm font-semibold text-emerald-200">
            ✅ Payment successful — press Submit to continue.
          </p>
        ) : null}
      </div>

      {error ? (
        <p className="mt-2 text-xs text-rose-200">{error}</p>
      ) : null}
    </motion.div>
  )
}

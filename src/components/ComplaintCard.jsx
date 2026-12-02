import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { COMPLAINT_TYPES, submitComplaint } from '../api/client'

/**
 * "Report an issue" modal. Stored server-side only for paid users; the
 * backend also re-syncs the Coursera token if the submitted one differs.
 */
export default function ComplaintCard({ isOpen, onClose, semester, defaultEmail = '' }) {
  const [form, setForm] = useState({
    name: '',
    email: defaultEmail,
    password: '',
    token: '',
    complaint_type: COMPLAINT_TYPES[0].value,
    message: '',
  })
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [result, setResult] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')

  const update = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }))
  }

  const handleClose = () => {
    setResult(null)
    setErrorMessage('')
    onClose()
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setResult(null)
    setErrorMessage('')

    if (!form.name.trim() || !form.email.trim() || !form.password) {
      setErrorMessage('Name, email and password are required.')
      return
    }

    setIsSubmitting(true)
    try {
      const data = await submitComplaint(
        {
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          token: form.token.trim() || null,
          complaint_type: form.complaint_type,
          message: form.message.trim() || null,
        },
        semester,
      )
      setResult(data)
    } catch (error) {
      if (error?.status === 402) {
        setErrorMessage('Complaints are accepted only after a successful payment.')
      } else if (error?.status === 404) {
        setErrorMessage('No account found for this email.')
      } else {
        setErrorMessage(error?.message || 'Could not record the complaint. Try again.')
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-teal-100/20 bg-black/20 px-4 py-3 text-white placeholder:text-slate-300/70 outline-none transition duration-300 focus:border-cyan-300 focus:ring-4 focus:ring-cyan-400/25'
  const labelClass =
    'mb-1.5 block text-xs font-semibold uppercase tracking-[0.16em] text-slate-300/75'

  return (
    <AnimatePresence>
      {isOpen ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm"
          onClick={handleClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            onClick={(event) => event.stopPropagation()}
            className="glass-card my-8 w-full max-w-[520px] p-6"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold text-white">Report an issue</h2>
                <p className="mt-1 text-sm text-slate-300/85">
                  Tell us what went wrong. Only paid accounts can file complaints.
                </p>
              </div>
              <button
                type="button"
                onClick={handleClose}
                className="rounded-lg border border-white/15 px-2.5 py-1 text-sm text-slate-200 transition hover:bg-white/10"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            {result ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-300/20 bg-emerald-500/15 px-4 py-3 text-sm font-medium text-emerald-100">
                  Complaint #{result.complaint_id} recorded. Status: {result.status}.
                </div>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-4 py-3 font-semibold text-white shadow-lg shadow-orange-900/40 transition duration-300 hover:shadow-orange-500/30"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <label className="block text-left">
                  <span className={labelClass}>Name <span className="text-rose-300">*</span></span>
                  <input type="text" required value={form.name} onChange={update('name')} placeholder="Your name" className={inputClass} />
                </label>

                <label className="block text-left">
                  <span className={labelClass}>Email <span className="text-rose-300">*</span></span>
                  <input type="email" required value={form.email} onChange={update('email')} placeholder="you@example.com" className={inputClass} />
                </label>

                <label className="block text-left">
                  <span className={labelClass}>Password <span className="text-rose-300">*</span></span>
                  <input type="password" required value={form.password} onChange={update('password')} placeholder="Your account password" className={inputClass} />
                </label>

                <label className="block text-left">
                  <span className={labelClass}>Current token (optional)</span>
                  <input type="text" value={form.token} onChange={update('token')} placeholder="Paste your latest token if you have one" className={inputClass} />
                </label>

                <label className="block text-left">
                  <span className={labelClass}>Issue type <span className="text-rose-300">*</span></span>
                  <select required value={form.complaint_type} onChange={update('complaint_type')} className={`${inputClass} appearance-none`}>
                    {COMPLAINT_TYPES.map((type) => (
                      <option key={type.value} value={type.value} className="bg-slate-900">
                        {type.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-left">
                  <span className={labelClass}>Details</span>
                  <textarea rows={3} value={form.message} onChange={update('message')} placeholder="Describe what happened" className={inputClass} />
                </label>

                {errorMessage ? (
                  <div className="rounded-xl border border-rose-300/20 bg-rose-500/15 px-4 py-3 text-sm font-medium text-rose-100">
                    {errorMessage}
                  </div>
                ) : null}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-4 py-3 font-semibold text-white shadow-lg shadow-orange-900/40 transition duration-300 hover:shadow-orange-500/30 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {isSubmitting ? 'Sending...' : 'Send complaint'}
                </button>
              </form>
            )}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}

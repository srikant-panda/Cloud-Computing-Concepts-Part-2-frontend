import { useCallback, useEffect, useState } from 'react'
import GlassCard from '../components/GlassCard'
import {
  adminLogin,
  adminRequest,
  downloadAdminExport,
  getStoredAdminToken,
  storeAdminToken,
} from '../api/client'

/**
 * Admin platform (unlisted #/admin route). The backend returns 404 for every
 * /admin call without a valid JWT, so this page is inert for everyone else.
 */

const SEMESTER_OPTIONS = ['SEM-3', 'SEM-4']
const TABS = ['Dashboard', 'Users', 'Inspections', 'Complaints', 'Payments']
const EXPORT_DATASETS = ['users', 'requests', 'complaints', 'inspections', 'payments']

function Spinner() {
  return (
    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-white" />
  )
}

const inputClass =
  'w-full rounded-xl border border-teal-100/20 bg-black/20 px-4 py-3 text-white placeholder:text-slate-300/70 outline-none transition duration-300 focus:border-cyan-300 focus:ring-4 focus:ring-cyan-400/25'
const labelClass =
  'mb-1.5 block text-left text-xs font-semibold uppercase tracking-[0.16em] text-slate-300/75'
const buttonClass =
  'rounded-xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-orange-900/40 transition duration-300 hover:shadow-orange-500/30 disabled:cursor-not-allowed disabled:opacity-70'
const tableClass = 'w-full min-w-[720px] text-left text-sm'
const thClass =
  'border-b border-white/10 px-3 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] text-slate-300/80'
const tdClass = 'border-b border-white/5 px-3 py-2.5 text-slate-100/90'

function StatCard({ label, value }) {
  return (
    <div className="glass-card px-4 py-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-300/75">{label}</p>
      <p className="mt-2 text-3xl font-bold text-white">{value ?? '—'}</p>
    </div>
  )
}

function DataTable({ columns, rows, renderActions }) {
  if (!rows?.length) {
    return <p className="py-8 text-center text-sm text-slate-300/80">No records found.</p>
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-white/10">
      <table className={tableClass}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.key} className={thClass}>
                {column.label}
              </th>
            ))}
            {renderActions ? <th className={thClass}>Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="transition hover:bg-white/5">
              {columns.map((column) => (
                <td key={column.key} className={`${tdClass} max-w-[220px] truncate`} title={String(row[column.key] ?? '')}>
                  {row[column.key] ?? ''}
                </td>
              ))}
              {renderActions ? <td className={tdClass}>{renderActions(row, index)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function LoginCard({ semester, setSemester, onLogin }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setIsBusy(true)
    try {
      await onLogin({ email: email.trim(), password, semester })
    } catch (loginError) {
      setError(loginError?.message || 'Login failed.')
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <GlassCard className="mx-auto w-full max-w-[440px] p-6">
      <h1 className="text-2xl font-bold text-white">Admin</h1>
      <p className="mt-1 text-sm text-slate-300/85">Sign in to the admin platform.</p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <label className="block">
          <span className={labelClass}>Admin email</span>
          <input type="text" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.com" className={inputClass} />
        </label>

        <label className="block">
          <span className={labelClass}>Password</span>
          <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" className={inputClass} />
        </label>

        <label className="block">
          <span className={labelClass}>Backend</span>
          <select value={semester} onChange={(e) => setSemester(e.target.value)} className={`${inputClass} appearance-none`}>
            {SEMESTER_OPTIONS.map((option) => (
              <option key={option} value={option} className="bg-slate-900">
                {option}
              </option>
            ))}
          </select>
        </label>

        {error ? (
          <div className="rounded-xl border border-rose-300/20 bg-rose-500/15 px-4 py-3 text-sm font-medium text-rose-100">
            {error}
          </div>
        ) : null}

        <button type="submit" disabled={isBusy} className={`flex w-full items-center justify-center gap-2 ${buttonClass}`}>
          {isBusy ? <Spinner /> : null}
          {isBusy ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </GlassCard>
  )
}

export default function AdminPage() {
  const [token, setToken] = useState(() => getStoredAdminToken())
  const [semester, setSemester] = useState('SEM-3')
  const [activeTab, setActiveTab] = useState('Dashboard')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')

  const [dashboard, setDashboard] = useState(null)
  const [userRows, setUserRows] = useState([])
  const [expandedUser, setExpandedUser] = useState(null)
  const [userRequests, setUserRequests] = useState([])
  const [inspections, setInspections] = useState([])
  const [complaints, setComplaints] = useState([])
  const [complaintStatusFilter, setComplaintStatusFilter] = useState('')
  const [payments, setPayments] = useState([])
  const [exportDataset, setExportDataset] = useState('users')
  const [isExporting, setIsExporting] = useState(false)

  const handleUnauthorized = useCallback(() => {
    storeAdminToken(null)
    setToken(null)
    setError('Session expired. Please sign in again.')
  }, [])

  const request = useCallback(
    async (method, path, options) => {
      try {
        return await adminRequest(method, path, options, semester)
      } catch (requestError) {
        if (requestError?.status === 404) {
          handleUnauthorized()
        }
        throw requestError
      }
    },
    [handleUnauthorized, semester],
  )

  const loadTab = useCallback(
    async (tab) => {
      setIsLoading(true)
      setError('')
      try {
        if (tab === 'Dashboard') {
          setDashboard(await request('get', '/admin/dashboard'))
        } else if (tab === 'Users') {
          setUserRows(zipColumns(await request('get', '/admin/users')))
        } else if (tab === 'Inspections') {
          setInspections(zipColumns(await request('get', '/admin/inspections')))
        } else if (tab === 'Complaints') {
          const data = await request('get', '/admin/complaints', {
            params: complaintStatusFilter ? { status: complaintStatusFilter } : undefined,
          })
          setComplaints(data.complaints || [])
        } else if (tab === 'Payments') {
          setPayments(zipColumns(await request('get', '/admin/payments')))
        }
      } catch (loadError) {
        if (loadError?.status !== 404) {
          setError(loadError?.message || 'Failed to load data.')
        }
      } finally {
        setIsLoading(false)
      }
    },
    [request, complaintStatusFilter],
  )

  useEffect(() => {
    if (token) {
      void loadTab(activeTab)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, activeTab, complaintStatusFilter])

  const handleLogin = async ({ email, password, semester: selectedSemester }) => {
    const data = await adminLogin({ email, password }, selectedSemester)
    if (!data?.token) {
      throw new Error('Login succeeded but no token was returned.')
    }
    storeAdminToken(data.token)
    setSemester(selectedSemester)
    setToken(data.token)
    setError('')
  }

  const handleLogout = () => {
    storeAdminToken(null)
    setToken(null)
    setDashboard(null)
    setUserRows([])
    setInspections([])
    setComplaints([])
    setPayments([])
    setActiveTab('Dashboard')
  }

  const toggleBlock = async (user) => {
    const action = String(user.is_blocked).toLowerCase() === 'true' ? 'unblock' : 'block'
    try {
      await request('post', `/admin/users/${encodeURIComponent(user.email)}/${action}`)
      await loadTab('Users')
    } catch (blockError) {
      if (blockError?.status !== 404) {
        setError(blockError?.message || 'Could not update the user.')
      }
    }
  }

  const viewRequests = async (user) => {
    if (expandedUser === user.email) {
      setExpandedUser(null)
      setUserRequests([])
      return
    }
    try {
      const data = await request('get', `/admin/users/${encodeURIComponent(user.email)}/requests`)
      setExpandedUser(user.email)
      setUserRequests(data.requests || [])
    } catch (viewError) {
      if (viewError?.status !== 404) {
        setError(viewError?.message || 'Could not load the requests.')
      }
    }
  }

  const patchComplaint = async (complaint, status) => {
    try {
      await request('patch', `/admin/complaints/${complaint.id}`, { data: { status } })
      await loadTab('Complaints')
    } catch (patchError) {
      if (patchError?.status !== 404) {
        setError(patchError?.message || 'Could not update the complaint.')
      }
    }
  }

  const handleExport = async (ext) => {
    setIsExporting(true)
    setError('')
    try {
      await downloadAdminExport(exportDataset, ext, semester)
    } catch (exportError) {
      if (exportError?.status === 404) {
        handleUnauthorized()
      } else {
        setError(exportError?.message || 'Export failed.')
      }
    } finally {
      setIsExporting(false)
    }
  }

  if (!token) {
    return (
      <main className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[#05151a] via-[#0d2f33] to-[#1b1510] px-4 py-16 text-white">
        <LoginCard semester={semester} setSemester={setSemester} onLogin={handleLogin} />
        {error ? (
          <p className="mx-auto mt-4 max-w-[440px] rounded-xl border border-rose-300/20 bg-rose-500/15 px-4 py-3 text-center text-sm text-rose-100">
            {error}
          </p>
        ) : null}
        <p className="mt-6 text-center text-xs text-slate-400">
          <a href="#/" className="hover:text-cyan-300">← Back to submission form</a>
        </p>
      </main>
    )
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[#05151a] via-[#0d2f33] to-[#1b1510] px-4 py-10 text-white">
      <div className="mx-auto w-full max-w-[1080px]">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-white">Admin platform</h1>
            <p className="mt-1 text-sm text-slate-300/85">
              Backend: {semester} · <a href="#/" className="text-cyan-300 hover:underline">submission form</a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={exportDataset}
              onChange={(e) => setExportDataset(e.target.value)}
              className="rounded-xl border border-teal-100/20 bg-black/30 px-3 py-2 text-sm text-white outline-none"
            >
              {EXPORT_DATASETS.map((dataset) => (
                <option key={dataset} value={dataset} className="bg-slate-900">
                  {dataset}
                </option>
              ))}
            </select>
            <button type="button" disabled={isExporting} onClick={() => handleExport('csv')} className={buttonClass}>
              Export CSV
            </button>
            <button type="button" disabled={isExporting} onClick={() => handleExport('pdf')} className={buttonClass}>
              Export PDF
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-xl border border-white/20 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-white/10"
            >
              Logout
            </button>
          </div>
        </header>

        <nav className="mb-6 flex flex-wrap gap-2">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
                activeTab === tab
                  ? 'bg-cyan-400/20 text-cyan-100'
                  : 'border border-white/10 text-slate-200 hover:bg-white/10'
              }`}
            >
              {tab}
            </button>
          ))}
        </nav>

        {error ? (
          <div className="mb-4 rounded-xl border border-rose-300/20 bg-rose-500/15 px-4 py-3 text-sm font-medium text-rose-100">
            {error}
          </div>
        ) : null}

        {isLoading ? (
          <p className="flex items-center gap-2 py-8 text-sm text-slate-300">
            <Spinner /> Loading...
          </p>
        ) : null}

        {!isLoading && activeTab === 'Dashboard' && dashboard ? (
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <StatCard label="Users with requests" value={dashboard.total_users_with_requests} />
            <StatCard label="Total requests" value={dashboard.total_requests} />
            <StatCard label="Requests today" value={dashboard.requests_today} />
            <StatCard label="Paid users" value={dashboard.total_paid_users} />
            <StatCard label="Unpaid users" value={dashboard.unpaid_users} />
            <StatCard label="Repeat requesters" value={dashboard.repeat_requesters} />
            <StatCard label="Blocked users" value={dashboard.blocked_users} />
          </div>
        ) : null}

        {!isLoading && activeTab === 'Users' ? (
          <DataTable
            columns={userRows.length ? Object.keys(userRows[0]).map((key) => ({ key, label: key.replace(/_/g, ' ') })) : []}
            rows={userRows}
            renderActions={(row) => (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => viewRequests(row)}
                  className="rounded-lg border border-cyan-300/30 px-2.5 py-1 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-400/10"
                >
                  {expandedUser === row.email ? 'Hide requests' : 'Requests'}
                </button>
                <button
                  type="button"
                  onClick={() => toggleBlock(row)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                    String(row.is_blocked).toLowerCase() === 'true'
                      ? 'border border-emerald-300/30 text-emerald-200 hover:bg-emerald-400/10'
                      : 'border border-rose-300/30 text-rose-200 hover:bg-rose-400/10'
                  }`}
                >
                  {String(row.is_blocked).toLowerCase() === 'true' ? 'Unblock' : 'Block'}
                </button>
              </div>
            )}
          />
        ) : null}

        {!isLoading && activeTab === 'Users' && expandedUser ? (
          <div className="mt-4">
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-[0.14em] text-slate-300/80">
              Requests — {expandedUser}
            </h3>
            <DataTable
              columns={[
                { key: 'job_id', label: 'Job ID' },
                { key: 'token_used', label: 'Token used' },
                { key: 'status', label: 'Status' },
                { key: 'created_at', label: 'Created' },
                { key: 'updated_at', label: 'Updated' },
              ]}
              rows={userRequests}
            />
          </div>
        ) : null}

        {!isLoading && activeTab === 'Inspections' ? (
          <>
            <p className="mb-3 text-sm text-amber-100/90">
              Manual inspection: users with more than 5 submissions on a single day.
            </p>
            <DataTable
              columns={inspections.length ? Object.keys(inspections[0]).map((key) => ({ key, label: key.replace(/_/g, ' ') })) : []}
              rows={inspections}
            />
          </>
        ) : null}

        {!isLoading && activeTab === 'Complaints' ? (
          <>
            <label className="mb-3 flex items-center gap-2 text-sm text-slate-300/85">
              Status filter:
              <select
                value={complaintStatusFilter}
                onChange={(e) => setComplaintStatusFilter(e.target.value)}
                className="rounded-xl border border-teal-100/20 bg-black/30 px-3 py-2 text-sm text-white outline-none"
              >
                <option value="" className="bg-slate-900">All</option>
                <option value="open" className="bg-slate-900">Open</option>
                <option value="in_review" className="bg-slate-900">In review</option>
                <option value="resolved" className="bg-slate-900">Resolved</option>
              </select>
            </label>
            <DataTable
              columns={[
                { key: 'id', label: 'ID' },
                { key: 'name', label: 'Name' },
                { key: 'email', label: 'Email' },
                { key: 'complaint_type', label: 'Type' },
                { key: 'token_matched', label: 'Token matched' },
                { key: 'message', label: 'Message' },
                { key: 'created_at', label: 'Created' },
                { key: 'status', label: 'Status' },
              ]}
              rows={complaints}
              renderActions={(row) => (
                <select
                  value={row.status}
                  onChange={(e) => patchComplaint(row, e.target.value)}
                  className="rounded-lg border border-teal-100/20 bg-black/30 px-2 py-1 text-xs text-white outline-none"
                >
                  <option value="open" className="bg-slate-900">open</option>
                  <option value="in_review" className="bg-slate-900">in_review</option>
                  <option value="resolved" className="bg-slate-900">resolved</option>
                </select>
              )}
            />
          </>
        ) : null}

        {!isLoading && activeTab === 'Payments' ? (
          <DataTable
            columns={payments.length ? Object.keys(payments[0]).map((key) => ({ key, label: key.replace(/_/g, ' ') })) : []}
            rows={payments}
          />
        ) : null}
      </div>
    </main>
  )
}

function zipColumns(data) {
  if (!data?.columns || !data?.rows) {
    return []
  }
  return data.rows.map((row) => Object.fromEntries(data.columns.map((column, index) => [column, row[index]])))
}

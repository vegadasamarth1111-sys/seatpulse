import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Search,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import type { Pagination, Role, User } from '../types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useDebouncedValue, useDocumentTitle } from '../hooks/useCountdown';
import { formatDate, money } from '../lib/format';
import { Avatar } from '../components/Avatar';
import { RoleBadge } from '../components/Badges';
import { Skeleton } from '../components/Loaders';
import { EmptyState } from '../components/EmptyState';
import { Modal } from '../components/Modal';

const roleFilters = [
  { value: '', label: 'All roles' },
  { value: 'user', label: 'Guests' },
  { value: 'organizer', label: 'Organizers' },
  { value: 'admin', label: 'Admins' },
];

const roleOptions: Array<{ value: Role; label: string }> = [
  { value: 'user', label: 'Guest' },
  { value: 'organizer', label: 'Organizer' },
  { value: 'admin', label: 'Admin' },
];

export function AdminUsersPage() {
  useDocumentTitle('Studio users');
  const { user: me } = useAuth();
  const toast = useToast();
  const [users, setUsers] = useState<User[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ total: 0, page: 1, limit: 12, pages: 1 });
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [suspendTarget, setSuspendTarget] = useState<User | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await api.admin.users({ q: debouncedQ, role, page, limit: 12 });
      setUsers(response.users);
      setPagination(response.pagination);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [debouncedQ, role, page]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setPage(1);
  }, [debouncedQ, role]);

  const replaceUser = (updated: User) => {
    setUsers((current) => current.map((item) => (item.id === updated.id ? updated : item)));
  };

  const changeRole = async (target: User, nextRole: Role) => {
    if (nextRole === target.role) return;
    setBusyId(target.id);
    try {
      const response = await api.admin.updateUser(target.id, { role: nextRole });
      replaceUser(response.user);
      toast.success(`${target.name} is now ${nextRole === 'user' ? 'a guest' : `an ${nextRole}`}.`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const setActive = async (target: User, isActive: boolean) => {
    setBusyId(target.id);
    try {
      const response = await api.admin.updateUser(target.id, { isActive });
      replaceUser(response.user);
      toast.success(isActive ? `${target.name}'s account was restored.` : `${target.name}'s account was suspended.`);
      setSuspendTarget(null);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="studio-page">
      <header className="studio-page-head">
        <div>
          <p className="eyebrow">
            <Users size={13} /> People
          </p>
          <h1>The people behind the seats.</h1>
          <p>Review accounts, adjust roles and keep access in the right hands. Only admins can see this page.</p>
        </div>
        <div className="studio-actions">
          <span className="panel-badge">
            <UserRound size={14} /> {pagination.total.toLocaleString('en-IN')} accounts
          </span>
        </div>
      </header>

      <div className="studio-toolbar">
        <div className="search-bar compact">
          <Search size={17} />
          <input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search by name or email…"
            aria-label="Search users"
          />
          {q && (
            <button type="button" className="search-clear" onClick={() => setQ('')} aria-label="Clear search">
              <X size={15} />
            </button>
          )}
        </div>
        <div className="filter-selects">
          <label className="select-wrap">
            <select value={role} onChange={(event) => setRole(event.target.value)} aria-label="Filter by role">
              {roleFilters.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </select>
          </label>
          <span className="result-count">
            {pagination.total} {pagination.total === 1 ? 'account' : 'accounts'}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="panel table-panel">
          {Array.from({ length: 6 }).map((_, index) => (
            <div className="sk-table-row" key={index}>
              <Skeleton className="sk-line sk-line-sm" />
              <Skeleton className="sk-line sk-line-md" />
              <Skeleton className="sk-line" />
              <Skeleton className="sk-line sk-line-sm" />
            </div>
          ))}
        </div>
      ) : error ? (
        <EmptyState icon={<AlertCircle size={26} />} title="Could not load users" description={error}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => load()}>
            Try again
          </button>
        </EmptyState>
      ) : users.length === 0 ? (
        <EmptyState
          icon={<Users size={26} />}
          title="No accounts match that search"
          description="Try a different name, email or role filter."
        >
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              setQ('');
              setRole('');
            }}
          >
            Clear filters
          </button>
        </EmptyState>
      ) : (
        <div className="panel table-panel">
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Bookings</th>
                  <th>Spend</th>
                  <th>Joined</th>
                  <th className="align-right">Access</th>
                </tr>
              </thead>
              <tbody>
                {users.map((item) => {
                  const isSelf = item.id === me?.id;
                  return (
                    <tr key={item.id} className={!item.isActive ? 'row-muted' : ''}>
                      <td>
                        <div className="table-person">
                          <Avatar name={item.name} hue={item.avatarHue} size="sm" />
                          <div>
                            <strong>
                              {item.name}
                              {isSelf && <span className="you-chip">You</span>}
                            </strong>
                            <span>{item.email}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div className="role-cell">
                          <select
                            value={item.role}
                            onChange={(event) => changeRole(item, event.target.value as Role)}
                            disabled={isSelf || busyId === item.id}
                            aria-label={`Change role for ${item.name}`}
                          >
                            {roleOptions.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                          <RoleBadge role={item.role} />
                        </div>
                      </td>
                      <td>
                        <span className={`account-state ${item.isActive ? 'is-active' : 'is-suspended'}`}>
                          {item.isActive ? <CheckCircle2 size={14} /> : <Ban size={14} />}
                          {item.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td>
                        <strong>{item.bookingCount ?? 0}</strong>
                      </td>
                      <td>
                        <strong>{money(item.totalSpendCents ?? 0)}</strong>
                      </td>
                      <td>
                        <div className="table-date">
                          <strong>{formatDate(item.createdAt)}</strong>
                          <span>{item.lastLoginAt ? 'Signed in recently' : 'Never signed in'}</span>
                        </div>
                      </td>
                      <td>
                        <div className="table-actions">
                          {isSelf ? (
                            <span className="self-note" title="You cannot suspend or demote yourself">
                              <ShieldCheck size={15} /> Protected
                            </span>
                          ) : item.isActive ? (
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs danger-text"
                              onClick={() => setSuspendTarget(item)}
                              disabled={busyId === item.id}
                            >
                              <Ban size={14} /> Suspend
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => setActive(item, true)}
                              disabled={busyId === item.id}
                            >
                              <CheckCircle2 size={14} /> Restore
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination.pages > 1 && (
            <div className="pagination">
              <button type="button" className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              <span>
                Page <strong>{pagination.page}</strong> of {pagination.pages}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={page >= pagination.pages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      <p className="studio-footnote">
        <ShieldCheck size={14} /> Role and suspension changes take effect immediately. Suspending an account also
        releases any seats it is currently holding.
      </p>

      <Modal
        open={Boolean(suspendTarget)}
        onClose={() => setSuspendTarget(null)}
        title={suspendTarget ? `Suspend ${suspendTarget.name}?` : 'Suspend account?'}
        description="They will be signed out everywhere, their live holds will be released, and they cannot sign back in until restored."
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setSuspendTarget(null)}>
              Keep access
            </button>
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => suspendTarget && setActive(suspendTarget, false)}
              disabled={busyId === suspendTarget?.id}
            >
              {busyId === suspendTarget?.id ? 'Suspending…' : 'Suspend account'}
            </button>
          </>
        }
      >
        {suspendTarget && (
          <div className="modal-warning">
            <Ban size={16} />
            <span>
              {suspendTarget.name} has {suspendTarget.bookingCount ?? 0} confirmed bookings. Their tickets stay valid;
              only account access is blocked.
            </span>
          </div>
        )}
      </Modal>
    </div>
  );
}

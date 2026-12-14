import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  message: string;
  title?: string;
  tone: ToastTone;
}

interface ToastApi {
  (message: string, tone?: ToastTone, title?: string): void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

let counter = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, number>());

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((item) => item.id !== id));
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
  }, []);

  const push = useCallback(
    (message: string, tone: ToastTone = 'info', title?: string) => {
      counter += 1;
      const id = `toast-${counter}-${Date.now()}`;
      setToasts((current) => [...current.slice(-3), { id, message, tone, title }]);
      const timer = window.setTimeout(() => dismiss(id), tone === 'error' ? 6000 : 4400);
      timers.current.set(id, timer);
    },
    [dismiss],
  );

  useEffect(() => {
    const active = timers.current;
    return () => {
      active.forEach((timer) => window.clearTimeout(timer));
      active.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(() => {
    const fn = ((message: string, tone?: ToastTone, title?: string) => push(message, tone, title)) as ToastApi;
    fn.success = (message, title) => push(message, 'success', title);
    fn.error = (message, title) => push(message, 'error', title);
    fn.info = (message, title) => push(message, 'info', title);
    return fn;
  }, [push]);

  const icons = {
    success: <CheckCircle2 size={19} />,
    error: <AlertCircle size={19} />,
    info: <Info size={19} />,
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className="toast-stack" role="status" aria-live="polite">
          {toasts.map((item) => (
            <div key={item.id} className={`toast toast-${item.tone}`}>
              <span className="toast-icon">{icons[item.tone]}</span>
              <div className="toast-body">
                {item.title && <strong>{item.title}</strong>}
                <span>{item.message}</span>
              </div>
              <button type="button" className="toast-close" onClick={() => dismiss(item.id)} aria-label="Dismiss notification">
                <X size={15} />
              </button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) throw new Error('useToast must be used inside ToastProvider');
  return context;
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AlertCircle, HelpCircle, Info, X } from 'lucide-react';
import './Dialog.css';

const DialogContext = createContext(null);
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

export function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const inputRef = useRef(null);
  const cancelRef = useRef(null);
  const dialogRef = useRef(null);
  const resolverRef = useRef(null);

  const settle = useCallback((value) => {
    resolverRef.current?.(value);
    resolverRef.current = null;
    setDialog(null);
  }, []);

  const open = useCallback((config) => new Promise((resolve) => {
    resolverRef.current?.(null);
    resolverRef.current = resolve;
    setDialog(config);
  }), []);

  const confirm = useCallback((message, options = {}) => open({
    type: 'confirm',
    title: options.title || 'Confirmer cette action',
    message,
    confirmLabel: options.confirmLabel || 'Confirmer',
    cancelLabel: options.cancelLabel || 'Annuler',
    danger: options.danger ?? true,
  }), [open]);

  const prompt = useCallback((message, options = {}) => open({
    type: 'prompt',
    title: options.title || 'Saisie requise',
    message,
    label: options.label || 'Votre saisie',
    placeholder: options.placeholder || '',
    confirmLabel: options.confirmLabel || 'Confirmer',
    cancelLabel: options.cancelLabel || 'Annuler',
    danger: options.danger ?? false,
  }), [open]);

  const info = useCallback((message, options = {}) => open({
    type: 'info',
    title: options.title || 'Information',
    message,
    confirmLabel: options.confirmLabel || 'Compris',
  }), [open]);

  useEffect(() => {
    if (!dialog) return undefined;
    const previouslyFocused = document.activeElement;
    const initial = dialog.type === 'prompt' ? inputRef.current : cancelRef.current;
    requestAnimationFrame(() => (initial || dialogRef.current)?.focus());

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        settle(dialog.type === 'prompt' ? null : false);
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)]
        .filter((item) => item.getClientRects().length > 0);
      if (!items.length) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (previouslyFocused?.isConnected) previouslyFocused.focus({ preventScroll: true });
    };
  }, [dialog, settle]);

  const value = { confirm, prompt, info };
  const Icon = dialog?.type === 'info' ? Info : dialog?.type === 'prompt' ? AlertCircle : HelpCircle;

  return (
    <DialogContext.Provider value={value}>
      {children}
      {dialog && (
        <div className="app-dialog-backdrop">
          <section
            ref={dialogRef}
            className="app-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="app-dialog-title"
            aria-describedby="app-dialog-message"
            tabIndex={-1}
          >
            <div className={`app-dialog-icon app-dialog-icon-${dialog.type}`} aria-hidden="true"><Icon size={21} /></div>
            <button className="app-dialog-close" type="button" aria-label="Fermer" onClick={() => settle(dialog.type === 'prompt' ? null : false)}><X size={18} /></button>
            <h2 id="app-dialog-title">{dialog.title}</h2>
            <p id="app-dialog-message">{dialog.message}</p>
            {dialog.type === 'prompt' && (
              <label className="app-dialog-field">
                <span>{dialog.label}</span>
                <input
                  ref={inputRef}
                  autoFocus
                  type="text"
                  value={dialog.value ?? ''}
                  placeholder={dialog.placeholder}
                  onChange={(event) => setDialog((current) => ({ ...current, value: event.target.value }))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && dialog.value?.length) settle(dialog.value);
                  }}
                />
              </label>
            )}
            <div className="app-dialog-actions">
              {dialog.type !== 'info' && <button ref={cancelRef} className="app-dialog-button app-dialog-button-secondary" type="button" onClick={() => settle(dialog.type === 'prompt' ? null : false)}>{dialog.cancelLabel}</button>}
              <button
                className={`app-dialog-button ${dialog.danger ? 'app-dialog-button-danger' : 'app-dialog-button-primary'}`}
                type="button"
                disabled={dialog.type === 'prompt' && !(dialog.value?.length)}
                onClick={() => settle(dialog.type === 'prompt' ? dialog.value : true)}
              >{dialog.confirmLabel}</button>
            </div>
          </section>
        </div>
      )}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  const context = useContext(DialogContext);
  if (!context) throw new Error('useDialog doit être utilisé dans DialogProvider.');
  return context;
}

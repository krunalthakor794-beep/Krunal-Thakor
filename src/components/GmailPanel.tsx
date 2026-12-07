import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { buildApiUrl } from '../utils/apiConfig';
import type { LanguageCode } from '../types/assistant';

interface GmailMessage {
  id: string;
  from: string;
  to: string;
  subject: string;
  date: string;
  snippet: string;
}

interface GmailEmail extends GmailMessage {
  body: string;
  htmlBody?: string;
}

function buildSafeEmailDocument(html: string): string {
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; img-src https: data:; style-src &#39;unsafe-inline&#39; https:; font-src https: data:; script-src &#39;none&#39;; connect-src &#39;none&#39;; form-action &#39;none&#39;; base-uri &#39;none&#39;">';
  if (/<head[\\s>]/i.test(html)) {
    return html.replace(/<head([^>]*)>/i, (_match, attrs) => '<head' + attrs + '>' + policy);
  }
  return '<!doctype html><html><head><meta charset="utf-8">' + policy + '</head><body>' + html + '</body></html>';
}

interface GmailPanelProps {
  language: LanguageCode;
}

export function GmailPanel({ language }: GmailPanelProps) {
  const isHindi = language === 'hi-IN';
  const [connected, setConnected] = useState(false);
  const [emailAddress, setEmailAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<GmailMessage[]>([]);
  const [selected, setSelected] = useState<GmailEmail | null>(null);
  const [query, setQuery] = useState('in:inbox');
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [showCompose, setShowCompose] = useState(false);
  const [notice, setNotice] = useState('');

  const apiFetch = useCallback((path: string, init?: RequestInit) => fetch(buildApiUrl(path), {
    ...init,
    credentials: 'include',
    headers: {
      ...(init?.headers || {}),
      ...(localStorage.getItem('jarvis_gmail_mobile_token')
        ? { Authorization: `Bearer ${localStorage.getItem('jarvis_gmail_mobile_token')}` }
        : {}),
    },
  }), []);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await apiFetch('/api/gmail/status');
      const data = await response.json();
      if (response.ok && data.connected) {
        setConnected(true);
        setEmailAddress(data.email || '');
      } else {
        setConnected(false);
        setEmailAddress('');
        if (response.status !== 401) setError(data.error || (isHindi ? 'Gmail स्थिति नहीं मिल सकी।' : 'Could not check Gmail status.'));
      }
    } catch {
      setError(isHindi ? 'Gmail सर्वर से कनेक्ट नहीं हो सका।' : 'Could not connect to Gmail server.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch, isHindi]);

  const loadInbox = useCallback(async (search = query) => {
    setBusy(true);
    setError('');
    setSelected(null);
    try {
      const response = await apiFetch('/api/gmail/search?q=' + encodeURIComponent(search || 'in:inbox'));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Gmail inbox could not be loaded.');
      setMessages(data.messages || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gmail inbox could not be loaded.');
    } finally {
      setBusy(false);
    }
  }, [apiFetch]);

  useEffect(() => { void loadStatus(); }, [loadStatus]);

  useEffect(() => {
    if (connected) void loadInbox('in:inbox');
  }, [connected, loadInbox]);

  const openMessage = async (id: string) => {
    setBusy(true);
    setError('');
    try {
      const response = await apiFetch('/api/gmail/read/' + encodeURIComponent(id));
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not read email.');
      setSelected(data.email);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read email.');
    } finally {
      setBusy(false);
    }
  };

  const sendEmail = async (event: FormEvent) => {
    event.preventDefault();
    const confirmed = window.confirm(isHindi
      ? `क्या आप यह ईमेल ${to} को भेजना चाहते हैं?\nविषय: ${subject}`
      : `Send this email to ${to}?\nSubject: ${subject}`);
    if (!confirmed) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await apiFetch('/api/gmail/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, subject, body, confirmed: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Email could not be sent.');
      setNotice(isHindi ? 'ईमेल सफलतापूर्वक भेज दिया गया।' : 'Email sent successfully.');
      setTo('');
      setSubject('');
      setBody('');
      setShowCompose(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email could not be sent.');
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    try {
      await apiFetch('/api/gmail/logout', { method: 'POST' });
      setConnected(false);
      setEmailAddress('');
      setMessages([]);
      setSelected(null);
      setNotice(isHindi ? 'Gmail डिस्कनेक्ट हो गया।' : 'Gmail disconnected.');
    } catch {
      setError(isHindi ? 'लॉगआउट नहीं हो सका।' : 'Could not log out.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-cyan-500/25 bg-[#0F1B33]/75 p-4 space-y-3" data-testid="gmail-panel">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-sky-100">Gmail</h3>
          <p className="mt-1 text-xs text-slate-300">
            {loading ? (isHindi ? 'जांच हो रही है…' : 'Checking connection…')
              : connected ? (isHindi ? 'कनेक्टेड: ' : 'Connected: ') + emailAddress
              : (isHindi ? 'अभी Google अकाउंट कनेक्ट नहीं है।' : 'No Google account connected.')}
          </p>
        </div>
        {connected && <span className="rounded-full border border-emerald-400/40 px-2 py-1 text-[11px] text-emerald-300">CONNECTED</span>}
      </div>

      {!connected && !loading && (
        <a href={buildApiUrl('/auth/google?platform=android')} className="flex min-h-[44px] items-center justify-center rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950">
          {isHindi ? 'Google से Gmail कनेक्ट करें' : 'Connect Gmail with Google'}
        </a>
      )}

      {connected && (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void loadInbox('in:inbox')} disabled={busy} className="min-h-[40px] rounded-lg bg-cyan-500 px-3 text-xs font-semibold text-slate-950">
              {isHindi ? 'इनबॉक्स रिफ्रेश' : 'Refresh Inbox'}
            </button>
            <button type="button" onClick={() => { setShowCompose(v => !v); setSelected(null); }} className="min-h-[40px] rounded-lg border border-cyan-400/40 px-3 text-xs font-semibold text-cyan-100">
              {isHindi ? 'ईमेल लिखें' : 'Compose Email'}
            </button>
            <button type="button" onClick={() => void logout()} disabled={busy} className="min-h-[40px] rounded-lg border border-slate-600 px-3 text-xs text-slate-300">
              {isHindi ? 'डिस्कनेक्ट' : 'Disconnect'}
            </button>
          </div>

          {showCompose && (
            <form onSubmit={sendEmail} className="space-y-2">
              <input type="email" required value={to} onChange={e => setTo(e.target.value)} placeholder={isHindi ? 'प्राप्तकर्ता का ईमेल' : 'Recipient email'} className="w-full rounded-lg border border-cyan-500/25 bg-[#060A13] p-3 text-sm text-white" />
              <input required value={subject} onChange={e => setSubject(e.target.value)} placeholder={isHindi ? 'विषय' : 'Subject'} className="w-full rounded-lg border border-cyan-500/25 bg-[#060A13] p-3 text-sm text-white" />
              <textarea required rows={4} value={body} onChange={e => setBody(e.target.value)} placeholder={isHindi ? 'ईमेल संदेश' : 'Email message'} className="w-full rounded-lg border border-cyan-500/25 bg-[#060A13] p-3 text-sm text-white" />
              <p className="text-[11px] text-amber-200">{isHindi ? 'भेजने से पहले पुष्टि मांगी जाएगी।' : 'You will be asked to confirm before sending.'}</p>
              <button type="submit" disabled={busy} className="min-h-[42px] rounded-lg bg-cyan-500 px-4 text-sm font-semibold text-slate-950">{busy ? '…' : isHindi ? 'पुष्टि करके भेजें' : 'Confirm & Send'}</button>
            </form>
          )}

          {!showCompose && (
            <>
              <form onSubmit={e => { e.preventDefault(); void loadInbox(query); }} className="flex gap-2">
                <input value={query} onChange={e => setQuery(e.target.value)} placeholder="in:inbox / from:someone" className="min-w-0 flex-1 rounded-lg border border-cyan-500/25 bg-[#060A13] px-3 py-2 text-xs text-white" />
                <button type="submit" disabled={busy} className="rounded-lg border border-cyan-400/40 px-3 text-xs text-cyan-100">{isHindi ? 'खोजें' : 'Search'}</button>
              </form>
              {selected ? (
                <div className="rounded-xl border border-cyan-500/20 bg-[#060A13] p-3 space-y-2">
                  <button type="button" onClick={() => setSelected(null)} className="text-xs text-cyan-300">← {isHindi ? 'इनबॉक्स' : 'Inbox'}</button>
                  <p className="text-sm font-semibold text-white">{selected.subject || '(No subject)'}</p>
                  <p className="text-[11px] text-slate-400">{selected.from} · {selected.date}</p>
                  {selected.htmlBody ? (
                    <iframe
                      title={selected.subject || 'Email content'}
                      srcDoc={buildSafeEmailDocument(selected.htmlBody)}
                      sandbox=""
                      referrerPolicy="no-referrer"
                      className="w-full rounded-lg bg-white"
                      style={{ minHeight: 420, height: 560, border: 0 }}
                    />
                  ) : (
                    <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed text-slate-200">{selected.body}</pre>
                  )}
                </div>
              ) : (
                <div className="max-h-64 space-y-2 overflow-y-auto">
                  {messages.map(message => (
                    <button key={message.id} type="button" onClick={() => void openMessage(message.id)} className="block w-full rounded-xl border border-cyan-500/15 bg-[#060A13] p-3 text-left">
                      <span className="block truncate text-xs font-semibold text-cyan-100">{message.subject || '(No subject)'}</span>
                      <span className="mt-1 block truncate text-[11px] text-slate-400">{message.from}</span>
                      <span className="mt-1 block line-clamp-2 text-[11px] text-slate-300">{message.snippet}</span>
                    </button>
                  ))}
                  {!messages.length && <p className="text-xs text-slate-400">{isHindi ? 'कोई ईमेल नहीं मिला।' : 'No emails found.'}</p>}
                </div>
              )}
            </>
          )}
        </>
      )}
      {busy && <p className="text-xs text-cyan-200">{isHindi ? 'कृपया प्रतीक्षा करें…' : 'Please wait…'}</p>}
      {error && <p role="alert" className="text-xs text-rose-300">{error}</p>}
      {notice && <p role="status" className="text-xs text-emerald-300">{notice}</p>}
    </section>
  );
}

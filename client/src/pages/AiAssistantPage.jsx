import { useEffect, useState, useRef } from 'react';
import {
  Sparkles,
  Send,
  ShieldCheck,
  Info,
  Trash2,
  Database,
  Clock,
  AlertCircle,
} from 'lucide-react';
import Card from '../components/ui/Card.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { fetchAiStatus, askAiAssistant } from '../services/apiClient.js';

const SUGGESTED_QUESTIONS = [
  'What actions should I prioritise today?',
  'Which products should I reorder this week?',
  'Which products are at risk of expiring?',
  'How much money is currently tied up in risky inventory?',
  'Which products are selling the fastest?',
  'Which products have not sold recently?',
  'Why did my sales increase or decrease?',
  'Which categories generate the highest gross profit?',
  'Which products have the highest stockout frequency?',
  'Which suppliers account for most of my purchasing expenditure?',
];

export default function AiAssistantPage() {
  const [aiStatus, setAiStatus] = useState(null);
  const [range, setRange] = useState('30d');
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef(null);

  useEffect(() => {
    fetchAiStatus()
      .then((s) => setAiStatus(s))
      .catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendQuestion = async (rawText) => {
    const trimmed = String(rawText ?? question).trim();
    if (!trimmed || loading) return;

    setError('');
    setQuestion('');

    const priorHistory = messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content.slice(0, 600),
    }));

    const userMsg = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await askAiAssistant({
        question: trimmed,
        range,
        history: priorHistory,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: res.answer,
          mode: res.mode,
          model: res.model,
          fallbackReason: res.fallbackReason,
          asOf: res.asOf,
          period: res.period,
          dataSources: res.dataSources || [],
        },
      ]);
    } catch (err) {
      setError(err.message || 'Could not reach the AI assistant.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendQuestion(question);
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold text-slate-900">AI Business Assistant</h2>
            <StatusBadge variant="neutral" dot>
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3 w-3" />
                Read-Only Advisory
              </span>
            </StatusBadge>
            {aiStatus && (
              <StatusBadge variant={aiStatus.configured ? 'success' : 'warning'}>
                {aiStatus.configured
                  ? `Gemini Live (${aiStatus.model})`
                  : 'Deterministic Mode (No API Key)'}
              </StatusBadge>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Ask plain-language questions grounded strictly in your authenticated store’s live
            analytics and intelligence summaries.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            aria-label="Analysis period"
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-800"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="90d">Last 90 days</option>
          </select>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError('');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Transparency notice */}
      <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 flex items-start gap-2.5 text-xs text-sky-900">
        <Info className="h-4 w-4 text-sky-600 flex-shrink-0 mt-0.5" />
        <p>
          <strong>Data privacy & safety:</strong> Only store-level summaries and SKU names are sent
          to the backend advisor — never passwords, tokens, emails, or customer data. This
          assistant is strictly <strong>read-only</strong> and cannot create purchases, adjust
          stock, or issue bills.
        </p>
      </div>

      {/* Conversation Card */}
      <Card bodyClassName="p-4 sm:p-5 space-y-4">
        {messages.length === 0 ? (
          <div className="space-y-4 py-4">
            <div className="text-center max-w-md mx-auto">
              <div className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-2.5">
                <Sparkles className="h-5 w-5" />
              </div>
              <h3 className="text-sm font-semibold text-slate-900">
                Ask about your store performance
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Every answer cites verified periods and separates actual records from forecasts and
                estimates.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => sendQuestion(q)}
                  className="text-left rounded-lg border border-slate-200 bg-slate-50/60 hover:bg-emerald-50/60 hover:border-emerald-200 px-3 py-2 text-xs text-slate-700 transition-colors cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4 max-h-[55vh] overflow-y-auto pr-1">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[90%] sm:max-w-[80%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-50 border border-slate-200 text-slate-800'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>

                  {msg.role === 'assistant' && (
                    <div className="mt-2.5 pt-2 border-t border-slate-200/80 space-y-1 text-[10px] text-slate-500">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          Period: {msg.period?.dateFrom} → {msg.period?.dateTo}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Database className="h-3 w-3" />
                          Sources: {msg.dataSources.join(', ')}
                        </span>
                        <span>Engine: {msg.model}</span>
                      </div>
                      {msg.fallbackReason && (
                        <p className="text-amber-700 font-medium">
                          Fallback notice: {msg.fallbackReason}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-500">
                  Analyzing verified store records...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex gap-2 pt-2 border-t border-slate-100">
          <input
            type="text"
            maxLength={600}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question about reorders, expiry risk, sales, profit, suppliers, or stockouts..."
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20"
          />
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            Ask
          </button>
        </form>
      </Card>
    </div>
  );
}

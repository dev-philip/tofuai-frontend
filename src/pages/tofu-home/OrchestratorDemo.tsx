import React, { useEffect, useMemo, useState } from "react";

// --- Minimal helper types to match your backend responses ---
type Task = {
  id: string;
  case_event_id: string;
  specialist: string; // client_comm_guru | evidence_sorter | legal_researcher | records_wrangler | ...
  task_type: string;  // client_comm | organize_evidence | legal_research | collect_records | ...
  status: string;     // proposed | approved | executed
  preview_markdown?: string;
  payload: any;
  created_at: string;
};

type ApproveResponse = {
  ok: boolean;
  task: Task & { execution_result?: any; approved_by?: string; approved_at?: string };
};

type EvidenceListResponse = {
  total: number;
  page: number;
  page_size: number;
  items: EvidenceItem[];
};

type EvidenceItem = {
  id: string;
  case_id: string;
  task_id: string;
  stored_path: string;
  src_path: string;
  mime: string;
  bytes: number;
  sha256: string;
  label_type: string;
  date_of_service?: string | null;
  provider?: string | null;
  created_at: string;
};

type EvidenceSummary = {
  by_type: { label_type: string; count: number }[];
  by_provider: { provider: string; count: number }[];
};

// --- Small Markdown renderer (very minimal) ---
function MiniMarkdown({ md }: { md?: string }) {
  if (!md) return null;
  // Extremely light parsing for demo (###, **, bullets) – avoids bringing in a lib
  const html = md
    .replace(/^### (.*$)/gim, '<h3 class="text-lg font-semibold mt-2">$1</h3>')
    .replace(/^#### (.*$)/gim, '<h4 class="font-semibold mt-2">$1</h4>')
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/^\- (.*$)/gim, '<li>$1</li>')
    .replace(/\n\n/g, '<br/><br/>' )
    .replace(/\n/g, '<br/>');
  return <div className="prose prose-sm max-w-none" dangerouslySetInnerHTML={{ __html: html }} />;
}

// --- Utility: pretty bytes ---
const prettyBytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024*1024)).toFixed(1)} MB`;
  return `${(n / (1024*1024*1024)).toFixed(1)} GB`;
};

// --- API base ---
function useApiBase() {
  const [apiBase, setApiBase] = useState<string>(() =>
    (typeof window !== 'undefined' && (localStorage.getItem('apiBase') || 'http://127.0.0.1:8000/api/v1')) || 'http://127.0.0.1:8000/api/v1'
  );
  useEffect(() => { try { localStorage.setItem('apiBase', apiBase); } catch {} }, [apiBase]);
  return { apiBase, setApiBase } as const;
}

// --- Fetch hooks ---
function usePendingTasks(apiBase: string, thunkKey: number) {
  const [loading, setLoading] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true); setError(null);
      try {
        const r = await fetch(`${apiBase}/orchestrator/tasks/pending`);
        if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
        const data = await r.json();
        if (alive) setTasks(data);
      } catch (e: any) {
        if (alive) setError(e.message || 'failed');
      } finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; };
  }, [apiBase, thunkKey]);
  return { loading, tasks, error } as const;
}

function useEvidence(apiBase: string, caseId: string) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<EvidenceItem[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<EvidenceSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = async () => {
    if (!caseId) return;
    setLoading(true); setError(null);
    try {
      const [listR, sumR] = await Promise.all([
        fetch(`${apiBase}/evidence/items?case_id=${encodeURIComponent(caseId)}&page=1&page_size=50`),
        fetch(`${apiBase}/evidence/summary?case_id=${encodeURIComponent(caseId)}`),
      ]);
      if (!listR.ok) throw new Error(`items: ${listR.status}`);
      if (!sumR.ok) throw new Error(`summary: ${sumR.status}`);
      const list: EvidenceListResponse = await listR.json();
      const sum: EvidenceSummary = await sumR.json();
      setItems(list.items); setTotal(list.total); setSummary(sum);
    } catch (e: any) {
      setError(e.message || 'failed');
    } finally { setLoading(false); }
  };

  useEffect(() => { fetchAll(); /* eslint-disable-next-line */ }, [apiBase, caseId]);

  return { loading, items, total, summary, error, refresh: fetchAll } as const;
}

// --- Main UI Component ---
export default function OrchestratorDemo() {
  const { apiBase, setApiBase } = useApiBase();
  const [caseIdFilter, setCaseIdFilter] = useState<string>("");
  const [tab, setTab] = useState<'tasks' | 'evidence'>('tasks');
  const [thunkKey, setThunkKey] = useState(0);
  const { loading, tasks, error } = usePendingTasks(apiBase, thunkKey);
  const [approving, setApproving] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<ApproveResponse | null>(null);

  const tasksForCase = useMemo(() => {
    return caseIdFilter ? tasks.filter(t => t.case_event_id === caseIdFilter) : tasks;
  }, [tasks, caseIdFilter]);

  const approveTask = async (taskId: string) => {
    setApproving(taskId);
    setLastResult(null);
    try {
      const r = await fetch(`${apiBase}/orchestrator/tasks/${taskId}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ approver: 'demo_user' }),
      });
      const data: ApproveResponse = await r.json();
      setLastResult(data);
      // refresh pending list
      setThunkKey(k => k + 1);
    } catch (e: any) {
      setLastResult({ ok: false, task: { id: taskId, case_event_id: '', specialist: '', task_type: '', status: 'proposed', payload: {}, created_at: '' } as any });
    } finally {
      setApproving(null);
    }
  };

  // Evidence hook (for the Evidence tab)
  const { loading: evLoading, items: evItems, total: evTotal, summary: evSummary, error: evError, refresh: evRefresh } = useEvidence(apiBase, caseIdFilter);

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900">
      {/* Header */}
      <div className="border-b bg-white">
        <div className="max-w-6xl mx-auto p-4 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <div className="text-xl font-semibold">Morgan & Morgan – Orchestrator Demo</div>
            <span className="text-xs px-2 py-1 rounded-full bg-emerald-100 text-emerald-700">Hackathon Build</span>
          </div>
          <div className="flex items-center gap-2 w-full md:w-auto">
            <label className="text-sm text-neutral-600">API Base</label>
            <input
              className="w-full md:w-[420px] border rounded-lg px-3 py-2 text-sm"
              value={apiBase}
              onChange={e => setApiBase(e.target.value)}
              placeholder="http://127.0.0.1:8000/api/v1"
            />
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="max-w-6xl mx-auto p-4">
        <div className="grid md:grid-cols-3 gap-3">
          <div className="col-span-2 flex items-center gap-2">
            <div className="text-sm text-neutral-700">Case filter:</div>
            <input
              value={caseIdFilter}
              onChange={e => setCaseIdFilter(e.target.value)}
              className="border rounded-lg px-3 py-2 text-sm w-[260px]"
              placeholder="e.g., CASE-5001 (optional)"
            />
            <div className="flex items-center border rounded-lg overflow-hidden">
              <button
                onClick={() => setTab('tasks')}
                className={`px-4 py-2 text-sm ${tab==='tasks' ? 'bg-neutral-900 text-white' : 'bg-white'}`}
              >Tasks</button>
              <button
                onClick={() => setTab('evidence')}
                className={`px-4 py-2 text-sm ${tab==='evidence' ? 'bg-neutral-900 text-white' : 'bg-white'}`}
              >Evidence</button>
            </div>
          </div>
          <div className="text-right">
            <button
              onClick={() => setThunkKey(k => k + 1)}
              className="px-3 py-2 rounded-lg bg-neutral-900 text-white text-sm hover:opacity-90"
            >Refresh</button>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="max-w-6xl mx-auto p-4">
        {tab === 'tasks' ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Pending list */}
            <div className="lg:col-span-1 bg-white rounded-2xl shadow-sm border p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="font-semibold">Pending Tasks</div>
                {loading && <div className="text-xs text-neutral-500">Loading…</div>}
              </div>
              {error && <div className="text-sm text-red-600">{error}</div>}
              <div className="space-y-2 max-h-[70vh] overflow-auto pr-1">
                {tasksForCase.map((t) => (
                  <TaskRow key={t.id} t={t} onApprove={() => approveTask(t.id)} approving={approving===t.id} />
                ))}
                {!loading && tasksForCase.length === 0 && (
                  <div className="text-sm text-neutral-600">No pending tasks.</div>
                )}
              </div>
            </div>

            {/* Preview / Result */}
            <div className="lg:col-span-2 space-y-4">
              {lastResult ? (
                <div className="bg-white rounded-2xl shadow-sm border p-4">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold">Last Approval Result</div>
                    <button className="text-xs text-neutral-500 hover:underline" onClick={() => setLastResult(null)}>clear</button>
                  </div>
                  <pre className="text-xs bg-neutral-50 p-3 rounded-lg overflow-auto max-h-[48vh]">{JSON.stringify(lastResult, null, 2)}</pre>
                </div>
              ) : (
                <div className="bg-white rounded-2xl shadow-sm border p-8 text-center text-neutral-500">
                  Approve a task to view execution result here.
                </div>
              )}
            </div>
          </div>
        ) : (
          // Evidence Tab
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-1 bg-white rounded-2xl shadow-sm border p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="font-semibold">Evidence Summary</div>
                <button onClick={evRefresh} className="text-xs px-2 py-1 rounded bg-neutral-900 text-white">Refresh</button>
              </div>
              {!caseIdFilter && (
                <div className="text-sm text-neutral-600">Enter a Case ID above to view evidence.</div>
              )}
              {evError && <div className="text-sm text-red-600">{evError}</div>}
              {evSummary && (
                <div className="space-y-4">
                  <div>
                    <div className="text-sm font-medium mb-1">By Type</div>
                    <ul className="text-sm list-disc pl-5">
                      {evSummary.by_type.map((x) => (
                        <li key={x.label_type}>{x.label_type} — <span className="font-mono">{x.count}</span></li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <div className="text-sm font-medium mb-1">By Provider</div>
                    <ul className="text-sm list-disc pl-5">
                      {evSummary.by_provider.map((x, i) => (
                        <li key={i}>{x.provider || '(unknown)'} — <span className="font-mono">{x.count}</span></li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="font-semibold">Evidence Items {caseIdFilter ? `for ${caseIdFilter}` : ''}</div>
                {evLoading && <div className="text-xs text-neutral-500">Loading…</div>}
              </div>
              {evItems.length === 0 ? (
                <div className="text-sm text-neutral-600">{caseIdFilter ? 'No evidence found.' : 'Enter a Case ID above.'}</div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {evItems.map((it) => (
                    <EvidenceCard key={it.id} item={it} apiBase={apiBase} />
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="text-center text-xs text-neutral-500 py-6">© {new Date().getFullYear()} TofuAI – Demo UI</div>
    </div>
  );
}

function TaskRow({ t, onApprove, approving }: { t: Task; onApprove: () => void; approving: boolean }) {
  return (
    <div className="border rounded-xl p-3 hover:shadow-sm transition bg-white">
      <div className="flex items-center justify-between mb-1">
        <div className="text-sm font-medium">{t.specialist}</div>
        <div className="text-xs px-2 py-0.5 rounded-full bg-neutral-100 font-mono">{t.task_type}</div>
      </div>
      <div className="text-[11px] text-neutral-500">CaseEvent: {t.case_event_id}</div>
      {t.preview_markdown && (
        <div className="mt-2 bg-neutral-50 p-2 rounded-lg border">
          <MiniMarkdown md={t.preview_markdown} />
        </div>
      )}
      <div className="mt-2 flex items-center justify-between">
        <div className="text-[11px] text-neutral-500">Created {new Date(t.created_at).toLocaleString()}</div>
        <button
          onClick={onApprove}
          disabled={approving}
          className="px-3 py-1.5 rounded-lg text-sm bg-emerald-600 text-white hover:opacity-90 disabled:opacity-50"
        >{approving ? 'Approving…' : 'Approve'}</button>
      </div>
    </div>
  );
}

function EvidenceCard({ item, apiBase }: { item: EvidenceItem; apiBase: string }) {
  const isImg = item.mime.startsWith('image/');
  return (
    <div className="border rounded-xl p-3 bg-white">
      <div className="flex items-center justify-between mb-2">
        <div className="text-sm font-medium truncate" title={item.stored_path}>{item.label_type}</div>
        <div className="text-[10px] text-neutral-500">{new Date(item.created_at).toLocaleDateString()}</div>
      </div>
      <div className="text-xs text-neutral-600 mb-2">
        <div className="truncate" title={item.provider || ''}><span className="text-neutral-500">Provider:</span> {item.provider || '(unknown)'}</div>
        {item.date_of_service && <div><span className="text-neutral-500">DOS:</span> {item.date_of_service}</div>}
        <div className="text-neutral-500">{item.mime} • {prettyBytes(item.bytes)}</div>
      </div>
      <div className="bg-neutral-50 border rounded-lg aspect-video flex items-center justify-center overflow-hidden">
        {isImg ? (
          // NOTE: This demo shows a local file path. In prod, create a secure /download endpoint and use it here.
          <div className="text-[11px] p-2 text-center text-neutral-500">
            <div className="font-mono break-all">{item.stored_path}</div>
            <div className="mt-1">(Serve via a /download endpoint in prod)</div>
          </div>
        ) : (
          <div className="text-[11px] p-2 text-center text-neutral-500">
            <div className="font-mono break-all">{item.stored_path}</div>
            <div className="mt-1">{item.label_type.toUpperCase()}</div>
          </div>
        )}
      </div>
    </div>
  );
}

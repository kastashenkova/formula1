import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import type { AnalysisStatus, CarAnalysisResponse, PageResponse } from '../types/api';

export function CarVisionView() {
    const [file, setFile] = useState<File | null>(null);
    const [uploading, setUploading] = useState(false);
    const [latestAnalysis, setLatestAnalysis] = useState<CarAnalysisResponse | null>(null);

    const [statusFilter, setStatusFilter] = useState<AnalysisStatus | ''>('');
    const [teamFilter, setTeamFilter] = useState('');
    const [driverFilter, setDriverFilter] = useState('');
    const [historyPage, setHistoryPage] = useState<PageResponse<CarAnalysisResponse> | null>(null);
    const [page, setPage] = useState(0);
    const [loadingHistory, setLoadingHistory] = useState(false);

    const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

    const loadHistory = useCallback(
        async (targetPage: number) => {
            setLoadingHistory(true);
            try {
                const res = await api.getCarAnalyzes({
                    status: statusFilter,
                    team: teamFilter,
                    driver: driverFilter,
                    page: targetPage,
                    size: 10,
                });
                setHistoryPage(res);
                setPage(res.number);
            } catch (err) {
                setFeedback({
                    type: 'err',
                    text: err instanceof ApiError ? err.message : 'Failed to load vision history',
                });
            } finally {
                setLoadingHistory(false);
            }
        },
        [statusFilter, teamFilter, driverFilter]
    );

    useEffect(() => {
        void loadHistory(0);
    }, [loadHistory]);

    const handleAnalyze = async (e: FormEvent) => {
        e.preventDefault();
        if (!file) {
            return;
        }
        setUploading(true);
        setFeedback(null);
        try {
            const result = await api.analyzeCarImage(file);
            setLatestAnalysis(result);
            setFeedback({
                type: 'ok',
                text: `Recognition completed with status ${result.status}`,
            });
            await loadHistory(0);
        } catch (err) {
            setFeedback({
                type: 'err',
                text: err instanceof ApiError ? err.message : 'Car recognition failed',
            });
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="panel-stack">
            {feedback && (
                <div className={`alert ${feedback.type === 'ok' ? 'alert-ok' : 'alert-err'}`}>
                    {feedback.text}
                </div>
            )}

            <section className="card">
                <div className="card-header">
                    <span className="endpoint-badge post">POST /api/vision/cars</span>
                    <h2>F1 Livery &amp; Car Recognition</h2>
                </div>

                <form onSubmit={handleAnalyze} className="form-grid">
                    <label className="upload-dropzone">
                        <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                        />
                        <span className="strong">
              {file ? file.name : 'Choose JPEG, PNG, or WebP car image (max 5 MB)'}
            </span>
                        <span className="mono dim">
              {file ? `${(file.size / 1024).toFixed(1)} KB` : 'Click to browse local file'}
            </span>
                    </label>

                    <button type="submit" className="btn btn-primary" disabled={!file || uploading}>
                        {uploading ? 'Running Vision Model...' : 'Analyze Car Photo'}
                    </button>
                </form>

                {latestAnalysis && (
                    <div className="vision-result-box">
                        <div className="kv-row">
                            <span className="kv-label">Status</span>
                            <span
                                className={`pill ${
                                    latestAnalysis.status === 'SUCCESS' ? 'pill-cyan' : 'pill-amber'
                                }`}
                            >
                {latestAnalysis.status}
              </span>
                        </div>
                        <div className="kv-row">
                            <span className="kv-label">Recognized Team</span>
                            <span className="strong">{latestAnalysis.team ?? 'N/A'}</span>
                        </div>
                        <div className="kv-row">
                            <span className="kv-label">Recognized Driver</span>
                            <span>{latestAnalysis.driver ?? 'N/A'}</span>
                        </div>
                        <pre className="json-box">{JSON.stringify(latestAnalysis, null, 2)}</pre>
                    </div>
                )}
            </section>

            <section className="card">
                <div className="card-header space-between">
                    <div>
                        <span className="endpoint-badge get">GET /api/vision/cars</span>
                        <h2>Recognition History</h2>
                    </div>
                    <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => loadHistory(page)}
                        disabled={loadingHistory}
                    >
                        Refresh
                    </button>
                </div>

                <div className="grid-3-tight filter-bar">
                    <label className="field">
                        <span>Status</span>
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value as AnalysisStatus | '')}
                        >
                            <option value="">ALL</option>
                            <option value="SUCCESS">SUCCESS</option>
                            <option value="FALLBACK">FALLBACK</option>
                        </select>
                    </label>
                    <label className="field">
                        <span>Team Enum</span>
                        <input
                            value={teamFilter}
                            onChange={(e) => setTeamFilter(e.target.value)}
                            placeholder="e.g. FERRARI, MCLAREN"
                        />
                    </label>
                    <label className="field">
                        <span>Driver Enum</span>
                        <input
                            value={driverFilter}
                            onChange={(e) => setDriverFilter(e.target.value)}
                            placeholder="e.g. VERSTAPPEN, NORRIS"
                        />
                    </label>
                </div>

                <div className="table-wrap">
                    <table className="data-table">
                        <thead>
                        <tr>
                            <th>ID</th>
                            <th>Status</th>
                            <th>Team</th>
                            <th>Driver</th>
                            <th>Created At</th>
                        </tr>
                        </thead>
                        <tbody>
                        {historyPage?.content.length ? (
                            historyPage.content.map((item) => (
                                <tr key={item.id}>
                                    <td className="mono dim">{item.id}</td>
                                    <td>
                      <span
                          className={`pill ${
                              item.status === 'SUCCESS' ? 'pill-cyan' : 'pill-amber'
                          }`}
                      >
                        {item.status}
                      </span>
                                    </td>
                                    <td className="strong">{item.team ?? '—'}</td>
                                    <td>{item.driver ?? '—'}</td>
                                    <td className="mono">{item.createdAt ?? '—'}</td>
                                </tr>
                            ))
                        ) : (
                            <tr>
                                <td colSpan={5} className="empty-cell">
                                    {loadingHistory ? 'Loading analysis history...' : 'No recognition records found.'}
                                </td>
                            </tr>
                        )}
                        </tbody>
                    </table>
                </div>

                {historyPage && historyPage.totalPages > 1 && (
                    <div className="pagination-bar">
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={historyPage.first}
                            onClick={() => loadHistory(page - 1)}
                        >
                            Prev
                        </button>
                        <span className="mono">
              Page {historyPage.number + 1} / {historyPage.totalPages}
            </span>
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={historyPage.last}
                            onClick={() => loadHistory(page + 1)}
                        >
                            Next
                        </button>
                    </div>
                )}
            </section>
        </div>
    );
}
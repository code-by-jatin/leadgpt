'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getJobs } from '../../lib/api.js';

export default function Jobs() {
  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { getJobs().then((result) => setJobs(result.data)).catch((reason) => setError(reason.message)).finally(() => setLoading(false)); }, []);
  return <>
    {error && <p className="notice" role="alert">{error} <button className="retry-button" onClick={() => window.location.reload()}>Try again</button></p>}<section className="panel rounded-xl border border-ui-border bg-surface"><div className="section-heading"><div><p className="eyebrow">QUEUE ACTIVITY</p><h2>Execution state</h2></div></div>{loading && <div className="skeleton-list" role="status" aria-label="Loading send jobs">{Array.from({ length: 3 }, (_, index) => <div className="skeleton-row" key={index}><i className="skeleton skeleton-title" /><i className="skeleton skeleton-copy" /></div>)}</div>}{!loading && jobs.map((job) => <article className="list-row" key={job._id}><div><strong>Step {job.stepNumber}</strong><p>Due {new Date(job.dueAt).toLocaleString()} · attempts {job.attempts}/{job.maxAttempts}</p>{job.lastError && <p className="notice">{job.lastError}</p>}</div><span className={`pill ${job.status}`}>{job.status}</span></article>)}{!loading && !error && jobs.length === 0 && <div className="empty-state compact"><div><h3>No queued sends</h3><p>Send jobs appear here after you import prospects and activate a campaign.</p></div><Link className="secondary-button" href="/campaigns">View campaigns</Link></div>}</section>
  </>;
}

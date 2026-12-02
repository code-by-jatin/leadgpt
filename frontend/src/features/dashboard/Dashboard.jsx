'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getDashboard } from '../../lib/api.js';

const initial = { prospects: 0, sent: 0, replies: 0, interested: 0, failed: 0, activeCampaigns: 0, dryRun: false };

export default function Dashboard() {
  const [stats, setStats] = useState(initial);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    getDashboard().then(setStats).catch((reason) => setError(reason.message)).finally(() => setLoading(false));
  }, []);
  const cards = Object.entries(stats).filter(([key]) => key !== 'dryRun');
  const nextStep = stats.prospects === 0
    ? { heading: 'Connect a mailbox to get started.', body: 'Authorize the Google account you want to send from. Then create a sequence and import your prospects.', label: 'Connect mailbox', href: '/mailboxes' }
    : { heading: stats.activeCampaigns ? 'Your campaigns are running.' : 'Continue setting up your outreach.', body: 'Review campaign activity, import prospects, and check replies from one workspace.', label: stats.activeCampaigns ? 'View send jobs' : 'View campaigns', href: stats.activeCampaigns ? '/jobs' : '/campaigns' };
  return <>
    {error && <p className="notice" role="alert">{error} <button className="retry-button" onClick={() => window.location.reload()}>Try again</button></p>}
    {stats.dryRun && <p className="warning-notice" role="status"><strong>Test mode is on.</strong> Emails are simulated and won’t be delivered.</p>}
    {loading ? <section className="stats grid gap-4" role="status" aria-label="Loading workspace summary">{Array.from({ length: 6 }, (_, index) => <article className="stat skeleton-card" key={index}><span className="skeleton skeleton-label" /><strong className="skeleton skeleton-value" /></article>)}</section> : <section className="stats grid gap-4">{cards.map(([label, value]) => <article className="stat rounded-xl border border-ui-border bg-surface" key={label}><span>{label.replace(/[A-Z]/g, (letter) => ` ${letter}`).toUpperCase()}</span><strong>{value}</strong></article>)}</section>}
    <section className="welcome"><p className="eyebrow">NEXT STEP</p><h2>{nextStep.heading}</h2><p>{nextStep.body}</p><Link className="button" href={nextStep.href}>{nextStep.label}</Link></section>
  </>;
}

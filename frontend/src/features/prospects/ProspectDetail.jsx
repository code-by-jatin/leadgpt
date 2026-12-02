'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getProspect } from '../../lib/api.js';

export default function ProspectDetail({ prospectId }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { getProspect(prospectId).then((result) => setDetail(result.data)).catch((reason) => setError(reason.message)); }, [prospectId]);
  if (!detail) return error ? <section className="empty-state"><div><h2>This prospect could not be opened</h2><p>{error}</p></div><Link className="secondary-button" href="/campaigns">Back to campaigns</Link></section> : <div className="skeleton-list" role="status" aria-label="Loading prospect"><div className="skeleton-row"><i className="skeleton skeleton-title" /><i className="skeleton skeleton-copy" /></div></div>;
  const { prospect, conversations } = detail;
  return <>
    <section className="detail-heading"><div><p className="eyebrow">PROSPECT</p><h2>{prospect.firstName} {prospect.lastName}</h2></div><Link className="secondary-button" href={`/campaigns/${prospect.campaignId}`}>Back to campaign</Link></section>
    <section className="panel profile rounded-xl border border-ui-border bg-surface"><div><p>{prospect.email}</p><p>{prospect.company} · {prospect.title}</p></div><span className={`pill ${prospect.status}`}>{prospect.status} · step {prospect.currentStep}</span></section>
    <section className="panel rounded-xl border border-ui-border bg-surface"><div className="section-heading"><div><p className="eyebrow">HISTORY</p><h2>Conversation timeline</h2></div></div>{conversations.map((message) => <article className="message-card" key={message._id}><div className="message-heading"><strong>{message.direction === 'outbound' ? 'You' : message.sender || 'Prospect'} · {message.direction}</strong><span>{new Date(message.sentAt || message.receivedAt || message.createdAt).toLocaleString()}</span></div><h3>{message.subject}</h3><p className="message-body">{message.bodyText || message.snippet}</p>{message.classification && <span className="pill">{message.classification}</span>}</article>)}{conversations.length === 0 && <div className="empty-state compact"><div><h3>No messages yet</h3><p>Outbound emails and replies will appear here after the campaign starts.</p></div><Link className="secondary-button" href="/campaigns">View campaign</Link></div>}</section>
  </>;
}

'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getInbox } from '../../lib/api.js';

export default function Inbox() {
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { getInbox().then((result) => setMessages(result.data)).catch((reason) => setError(reason.message)).finally(() => setLoading(false)); }, []);
  return <>
    {error && <p className="notice" role="alert">{error} <button className="retry-button" onClick={() => window.location.reload()}>Try again</button></p>}<section className="panel rounded-xl border border-ui-border bg-surface"><div className="section-heading"><div><p className="eyebrow">REPLY TRACKING</p><h2>Prospect replies</h2></div></div>
      {!loading && messages.map((message) => <article className="message-card" key={message._id}><div className="message-heading"><div><strong>{message.sender || message.prospectId?.email}</strong><p>{message.campaignId?.name} · {new Date(message.receivedAt || message.createdAt).toLocaleString()}</p></div><span className="pill">{message.classification || 'OTHER'}</span></div><h3>{message.subject || '(no subject)'}</h3><p>{message.snippet}</p><Link href={`/prospects/${message.prospectId?._id}`}>View conversation</Link></article>)}
      {loading && <div className="skeleton-list" role="status" aria-label="Loading replies">{Array.from({ length: 3 }, (_, index) => <div className="skeleton-row" key={index}><i className="skeleton skeleton-title" /><i className="skeleton skeleton-copy" /></div>)}</div>}{!loading && !error && messages.length === 0 && <div className="empty-state compact"><span className="empty-icon" aria-hidden="true">↩</span><div><h3>Your replies will appear here</h3><p>Connect a mailbox and start a campaign. Replies are added automatically when your Nylas webhook is active.</p></div><Link className="secondary-button" href="/campaigns">Go to campaigns</Link></div>}
    </section></>;
}

'use client';

import { useEffect, useState } from 'react';
import { connectMailbox, disconnectMailbox, getMailboxes } from '../../lib/api.js';

export default function Mailboxes() {
  const [mailboxes, setMailboxes] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { getMailboxes().then((result) => setMailboxes(result.data)).catch((reason) => setError(reason.message)).finally(() => setLoading(false)); }, []);
  async function connect() {
    try { const result = await connectMailbox(); window.location.assign(result.data.url); }
    catch (reason) { setError(reason.message); }
  }
  async function disconnect(id) {
    try { const result = await disconnectMailbox(id); setMailboxes((items) => items.map((item) => item._id === id ? result.data : item)); }
    catch (reason) { setError(reason.message); }
  }
  return <>
    {error && <p className="notice" role="alert">{error} <button className="retry-button" onClick={() => window.location.reload()}>Try again</button></p>}<section className="panel rounded-xl border border-ui-border bg-surface"><div className="section-heading"><div><p className="eyebrow">SENDING ACCOUNTS</p><h2>Mailbox connections</h2></div>{mailboxes.length > 0 && <button className="secondary-button" onClick={connect}>Connect mailbox</button>}</div><p>Connect a Google mailbox to send campaigns and receive replies in this workspace.</p>{loading && <div className="skeleton-list" role="status" aria-label="Loading connected mailboxes">{Array.from({ length: 2 }, (_, index) => <div className="skeleton-row" key={index}><i className="skeleton skeleton-title" /><i className="skeleton skeleton-copy" /></div>)}</div>}{!loading && !error && mailboxes.length === 0 && <div className="empty-state compact"><div><h3>No mailboxes connected</h3><p>Connect with Nylas to authorize the Google account you want to send from.</p></div><button className="button" onClick={connect}>Connect with Google</button></div>}
      {mailboxes.map((mailbox) => <article className="list-row" key={mailbox._id}><div><strong>{mailbox.email}</strong><p><span className={`pill ${mailbox.status}`}>{mailbox.status}</span> · {mailbox.sentToday}/{mailbox.dailyLimit} sent today</p></div>{mailbox.status === 'connected' && <button onClick={() => disconnect(mailbox._id)}>Disconnect</button>}</article>)}
    </section></>;
}

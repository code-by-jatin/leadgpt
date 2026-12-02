'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { activateCampaign, createCampaign as createCampaignRequest, getCampaigns, getMailboxes, resumeCampaign } from '../../lib/api.js';

export default function Campaigns() {
  const [campaigns, setCampaigns] = useState([]);
  const [mailboxes, setMailboxes] = useState([]);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    Promise.all([getCampaigns(), getMailboxes()]).then(([campaignResult, mailboxResult]) => {
      setCampaigns(campaignResult.data); setMailboxes(mailboxResult.data);
    }).catch((reason) => { setError(reason.message); setLoadError(reason.message); }).finally(() => setLoading(false));
  }, []);
  async function createCampaign(event) {
    event.preventDefault();
    setSaving(true); setError(''); setNotice('');
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const steps = [1, 2].map((stepNumber) => ({ stepNumber, subject: form.get(`subject${stepNumber}`),
      body: form.get(`body${stepNumber}`), delayMinutes: Number(form.get(`delay${stepNumber}`)) }));
    try {
      const result = await createCampaignRequest({ name: form.get('name'), mailboxId: form.get('mailboxId'), steps });
      setCampaigns((current) => [result.data, ...current]);
      formElement.reset();
      setNotice('Draft saved. Open it to import prospects, then activate when you are ready.');
    } catch (reason) { setError(reason.message); }
    finally { setSaving(false); }
  }
  async function activate(id) {
    try { const result = await activateCampaign(id); setCampaigns((items) => items.map((item) => item._id === id ? result.data : item)); }
    catch (reason) { setError(reason.message); }
  }
  async function resume(id) {
    try { const result = await resumeCampaign(id); setCampaigns((items) => items.map((item) => item._id === id ? result.data : item)); }
    catch (reason) { setError(reason.message); }
  }
  return <>
    {error && !loadError && <p className="notice" role="alert">{error}</p>}{notice && <p className="success-notice" role="status">{notice}</p>}
    {loading ? <section className="panel skeleton-list" role="status" aria-label="Loading campaigns and mailboxes">{Array.from({ length: 3 }, (_, index) => <div className="skeleton-row" key={index}><i className="skeleton skeleton-title" /><i className="skeleton skeleton-copy" /></div>)}</section> : loadError ? <section className="empty-state"><div><h2>Campaigns could not be loaded</h2><p>Check your connection to the API and try again.</p></div><button className="secondary-button" onClick={() => window.location.reload()}>Try again</button></section> : mailboxes.some((mailbox) => mailbox.status === 'connected') ? <section id="campaign-builder" className="panel rounded-xl border border-ui-border bg-surface"><div className="section-heading"><div><p className="eyebrow">NEW CAMPAIGN</p><h2>Create a sequence</h2><p>Write the messages and timing. You can review the draft before activating it.</p></div></div><form className="campaign-form grid gap-4" onSubmit={createCampaign}>
      <label>Campaign name<input name="name" required /></label><label>Mailbox<select name="mailboxId" required><option value="">Select connected mailbox</option>{mailboxes.filter((mailbox) => mailbox.status === 'connected').map((mailbox) => <option key={mailbox._id} value={mailbox._id}>{mailbox.email}</option>)}</select></label>
      {[1, 2].map((number) => <fieldset key={number}><legend>Step {number}</legend><label>Subject<input name={`subject${number}`} required defaultValue={number === 1 ? 'Quick idea for {{company}}' : 'Following up, {{firstName}}'} /></label><label>Body<textarea name={`body${number}`} required defaultValue={number === 1 ? 'Hi {{firstName}},\n\nI had an idea that may help {{company}}. Open to a short conversation?' : 'Hi {{firstName}},\n\nJust following up in case this got buried.'} /></label><label>Delay minutes<input type="number" name={`delay${number}`} min="0" defaultValue={number === 1 ? 0 : 5} required /></label></fieldset>)}
      <button className="button" disabled={saving}>{saving ? 'Saving draft…' : 'Save draft'}</button>
    </form></section> : <section className="empty-state"><span className="empty-icon" aria-hidden="true">✉</span><div><p className="eyebrow">FIRST, CONNECT A SENDER</p><h2>A mailbox is needed to create a campaign</h2><p>Connect a Google mailbox so this workspace can send messages and track replies.</p></div><Link className="button" href="/mailboxes">Connect mailbox</Link></section>}
    <section className="panel rounded-xl border border-ui-border bg-surface"><div className="section-heading"><div><p className="eyebrow">WORKSPACE</p><h2>Your campaigns <span className="count">{campaigns.length}</span></h2></div></div>{campaigns.map((campaign) => <article className="list-row" key={campaign._id}><div><strong>{campaign.name}</strong><p><span className={`pill ${campaign.status}`}>{campaign.status}</span> · {campaign.steps.length} steps</p></div><div className="row-actions"><Link href={`/campaigns/${campaign._id}`}>Open</Link>{campaign.status === 'draft' && <button onClick={() => activate(campaign._id)}>Activate</button>}{campaign.status === 'paused' && <button onClick={() => resume(campaign._id)}>Resume</button>}</div></article>)}{!loading && !error && campaigns.length === 0 && <div className="empty-state compact"><div><h3>No campaigns yet</h3><p>Create a sequence to get started. You can import prospects after saving it.</p></div>{mailboxes.some((mailbox) => mailbox.status === 'connected') && <Link className="secondary-button" href="#campaign-builder">Create a campaign</Link>}</div>}</section>
  </>;
}

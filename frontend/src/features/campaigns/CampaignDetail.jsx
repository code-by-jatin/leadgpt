'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getCampaign, getCampaignProspects, importProspects } from '../../lib/api.js';

export default function CampaignDetail({ campaignId }) {
  const [campaign, setCampaign] = useState(null);
  const [prospects, setProspects] = useState([]);
  const [message, setMessage] = useState('');
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);
  async function refreshProspects() {
    const result = await getCampaignProspects(campaignId);
    setProspects(result.data);
  }
  useEffect(() => {
    Promise.all([getCampaign(campaignId), getCampaignProspects(campaignId)]).then(([c, p]) => {
      setCampaign(c.data); setProspects(p.data);
    }).catch((error) => setMessage(error.message));
  }, [campaignId]);
  async function upload(event) {
    event.preventDefault();
    setImporting(true);
    setMessage('');
    setImportResult(null);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      const result = await importProspects(campaignId, form);
      setImportResult(result.data);
      formElement.reset();
      await refreshProspects();
    } catch (error) { setMessage(error.message); }
    finally { setImporting(false); }
  }
  if (!campaign) return message ? <section className="empty-state"><div><h2>This campaign could not be opened</h2><p>{message}</p></div><button className="secondary-button" onClick={() => window.location.reload()}>Try again</button></section> : <div className="skeleton-list" role="status" aria-label="Loading campaign"><div className="skeleton-row"><i className="skeleton skeleton-title" /><i className="skeleton skeleton-copy" /></div></div>;
  return <>
    <section className="detail-heading"><div><p className="eyebrow">CAMPAIGN STATUS</p><span className={`pill ${campaign.status}`}>{campaign.status}</span></div><h2>{campaign.name}</h2></section>
    <section id="import-prospects" className="panel rounded-xl border border-ui-border bg-surface"><div className="section-heading"><div><p className="eyebrow">STEP 1 · ADD AUDIENCE</p><h2>Import prospects</h2><p>Choose a CSV with these columns: firstName, lastName, email, company, title.</p><p>Import adds contacts to this campaign; it does not send email.</p></div></div><form className="grid w-full min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={upload}><label className="grid min-w-0 gap-2 text-sm font-semibold text-slate-700">CSV file<input className="block min-h-11 w-full min-w-0 cursor-pointer rounded-lg border border-slate-200 bg-white p-1.5 text-sm text-slate-600 file:mr-3 file:min-h-8 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:font-semibold file:text-blue-700 hover:file:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600" name="file" type="file" accept=".csv,text/csv" required /></label><button className="button w-full sm:w-auto sm:min-w-40" disabled={importing}>{importing ? 'Importing prospects…' : 'Import prospects'}</button></form>{message && <p className="notice" role="alert">{message}</p>}{importResult && <div className="success-notice import-result" role="status"><strong>{importResult.imported ? 'Import complete.' : 'Import checked.'}</strong> {importResult.imported} added, {importResult.duplicates} already in this campaign, {importResult.invalid} invalid.{campaign.status === 'active' ? <> This campaign is active; check <Link href="/jobs">Send jobs</Link> for queued work.</> : <> Next, <Link href="/campaigns">activate the campaign</Link> to start sending.</>}</div>}</section>
    <section className="panel rounded-xl border border-ui-border bg-surface"><div className="section-heading"><div><p className="eyebrow">AUDIENCE</p><h2>Prospects <span className="count">{prospects.length}</span></h2></div></div>{prospects.map((prospect) => <article className="list-row" key={prospect._id}><div><strong>{prospect.firstName} {prospect.lastName}</strong><p>{prospect.email} · {prospect.company || 'No company'}</p></div><div className="row-actions"><span className={`pill ${prospect.status}`}>{prospect.status}</span><Link href={`/prospects/${prospect._id}`}>View</Link></div></article>)}{prospects.length === 0 && <div className="empty-state compact"><div><h3>No prospects in this campaign</h3><p>Upload a CSV with email addresses and the fields your sequence uses.</p></div><Link className="secondary-button" href="#import-prospects">Import a CSV</Link></div>}</section>
  </>;
}

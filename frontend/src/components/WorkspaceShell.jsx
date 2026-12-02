'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import { clearSessionToken, getSessionToken } from '../lib/api.js';

const links = [['/', 'Overview'], ['/campaigns', 'Campaigns'], ['/mailboxes', 'Mailboxes'], ['/inbox', 'Inbox'], ['/jobs', 'Send jobs']];
const pageTitles = { '/': ['Overview', 'Campaign overview'], '/campaigns': ['Workspace', 'Campaigns'], '/mailboxes': ['Sending accounts', 'Mailboxes'], '/inbox': ['Reply tracking', 'Inbox'], '/jobs': ['Queue activity', 'Send jobs'] };

export default function WorkspaceShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (pathname === '/login') return;
    if (!getSessionToken()) return router.replace('/login');
    setReady(true);
  }, [pathname, router]);
  function logout() { clearSessionToken(); router.replace('/login'); }
  if (pathname === '/login') return children;
  if (!ready) return <main className="session-loading" aria-label="Checking your session">Loading workspace…</main>;
  const [eyebrow, title] = pageTitles[pathname] || (pathname.startsWith('/campaigns/') ? ['Campaign', 'Campaign details'] : ['Prospect', 'Prospect details']);
  return <div className="workspace-shell grid min-h-screen bg-app text-text-primary">
    <aside className="sidebar sticky top-0 flex h-screen flex-col bg-sidebar"><div className="sidebar-top"><Link className="brand" href="/"><span className="brand-mark">L</span><span>LeadGPT<small>OUTREACH</small></span></Link><button aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'} aria-expanded={menuOpen} aria-controls="workspace-nav" className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)}><span /><span /><span /></button></div>
      <p className="sidebar-label">WORKSPACE</p><nav id="workspace-nav" className={menuOpen ? 'open' : ''} aria-label="Main navigation">{links.map(([href, label]) => { const active = pathname === href || (href !== '/' && pathname.startsWith(href)); return <Link aria-current={active ? 'page' : undefined} className={active ? 'active' : ''} href={href} key={href} onClick={() => setMenuOpen(false)}><span className="nav-icon" aria-hidden="true">{label.slice(0, 1)}</span>{label}</Link>; })}</nav>
      <div className="sidebar-footer"><span className="online-dot" />Workspace</div><button className="logout-button" type="button" onClick={logout}>Sign out</button>
    </aside>
    <main className="workspace-content min-w-0 bg-app"><header className="page-header"><div><p className="eyebrow">{eyebrow}</p><h1>{title}</h1></div></header>{children}</main>
  </div>;
}

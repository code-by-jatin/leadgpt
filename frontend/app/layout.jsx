import './styles.css';
import './components.css';
import WorkspaceShell from '../src/components/WorkspaceShell.jsx';

export const metadata = { title: 'LeadGPT Outreach', description: 'Mailbox outreach control panel' };

export default function RootLayout({ children }) {
  return <html lang="en"><body><WorkspaceShell>{children}</WorkspaceShell></body></html>;
}

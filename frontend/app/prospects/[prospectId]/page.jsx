import ProspectDetail from '../../../src/features/prospects/ProspectDetail.jsx';

export default async function ProspectDetailPage({ params }) {
  const { prospectId } = await params;
  return <ProspectDetail prospectId={prospectId} />;
}

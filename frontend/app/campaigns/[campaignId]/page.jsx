import CampaignDetail from '../../../src/features/campaigns/CampaignDetail.jsx';

export default async function CampaignDetailPage({ params }) {
  const { campaignId } = await params;
  return <CampaignDetail campaignId={campaignId} />;
}

import { AccountDetail } from '@/components/AccountDetail';

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AccountDetail kind="COMPANY" id={id} />;
}

import { AccountDetail } from '@/components/AccountDetail';

export default async function DriverPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AccountDetail kind="DRIVER" id={id} />;
}

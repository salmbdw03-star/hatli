'use client';

import { CompanyPage } from '@/components/CompanyPage';
import { MessagesView } from '@/components/MessagesView';

export default function MessagesPage() {
  return <CompanyPage back="/company/more" title="رسائل الإدارة"><MessagesView /></CompanyPage>;
}

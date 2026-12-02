import { redirect } from 'next/navigation';

export default function BoletinRedirectPage() {
  redirect('/reports?tab=boletin_vice');
}

import CertificateVerifierView from '@/components/CertificateVerifierView';

export default async function VerificarCodePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  return <CertificateVerifierView initialCode={decodeURIComponent(code || '')} />;
}

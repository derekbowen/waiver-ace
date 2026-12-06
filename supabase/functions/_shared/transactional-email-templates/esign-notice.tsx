import * as React from 'npm:react@18.3.1';
import { Body, Button, Container, Head, Heading, Html, Preview, Text } from 'npm:@react-email/components@0.0.22';
import type { TemplateEntry } from './registry.ts';
interface Props { kind?: string; name?: string; orgName?: string; title?: string; message?: string; actionUrl?: string }
const Email = ({ kind, name, orgName, title, message, actionUrl }: Props) => {
  const complete = kind === 'completed';
  const closed = ['declined', 'voided', 'expired'].includes(kind ?? '');
  const heading = complete ? 'Your signed waiver is ready' : closed ? `Waiver ${kind}` : 'A waiver is ready for your signature';
  return <Html lang="en"><Head /><Preview>{heading}: {title || 'Waiver'}</Preview>
    <Body style={{ backgroundColor: '#ffffff', fontFamily: "'DM Sans', Arial, sans-serif" }}>
      <Container style={{ padding: '36px 24px', maxWidth: '560px' }}>
        <Text style={{ fontFamily: "'Space Grotesk', Arial, sans-serif", fontWeight: 'bold' }}>RentalWaivers · {orgName || 'Your rental operator'}</Text>
        <Heading style={{ fontFamily: "'Space Grotesk', Arial, sans-serif", fontSize: '24px' }}>{heading}</Heading>
        <Text>Hi {name || 'there'},</Text><Text>{title || 'Waiver'}</Text>
        <Text>{complete ? 'Everyone has signed. The PDF includes the signatures and completion certificate. This private download link is valid for seven days.' : closed ? 'This request is closed and can no longer be signed. Contact your rental operator if you need a new request.' : 'Please review the complete waiver and sign using your private link. You do not need an account.'}</Text>
        {message && !complete && !closed && <Text>{message}</Text>}
        {actionUrl && <Button href={actionUrl} style={{ backgroundColor: '#172236', color: '#ffffff', padding: '14px 22px', borderRadius: '6px', fontWeight: 'bold' }}>{complete ? 'Download signed PDF' : closed ? 'View waiver' : 'Review and sign waiver'}</Button>}
      </Container>
    </Body></Html>;
};
export const template = {
  component: Email,
  subject: (data: Record<string, any>) => `${data.kind === 'completed' ? 'Signed waiver' : ['declined', 'voided', 'expired'].includes(data.kind) ? `Waiver ${data.kind}` : 'Signature requested'}: ${data.title || 'Waiver'}`,
  displayName: 'Waiver signature notice', previewData: { kind: 'invitation', name: 'Jane', orgName: 'Equipment Rentals', title: 'Rental Agreement', actionUrl: 'https://www.rentalwaivers.com' },
} satisfies TemplateEntry;

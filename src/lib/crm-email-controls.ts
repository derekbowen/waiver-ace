export type EmailVerification = {
  webhook_verified_at: string | null;
  webhook_configured_at: string | null;
  dns_verified_at: string | null;
};

// These are UI prerequisites only; the server also verifies the sender and secret.
export function emailControlBlockers(controls: EmailVerification) {
  const activation: string[] = [];
  if (!controls.webhook_configured_at) activation.push('Emailit callback verification is pending.');
  if (!controls.webhook_verified_at) activation.push('A successful signed webhook test is required.');
  return {
    activation,
    inbound: [...activation, ...(!controls.dns_verified_at ? ['Incoming reply DNS verification is pending.'] : [])],
  };
}
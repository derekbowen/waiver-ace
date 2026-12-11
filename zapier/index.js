// Rental Waivers for Zapier. Authentication: a regular API key (starts with wf_) sent as X-API-KEY.
const { version: platformVersion } = require('zapier-platform-core');
const { version } = require('./package.json');

const BASE = 'https://sibwbzhpyiwmhigskgtr.supabase.co/functions/v1/waiverflow-api';

const addApiKey = (request, z, bundle) => {
  if (bundle.authData && bundle.authData.api_key) request.headers['X-API-KEY'] = bundle.authData.api_key;
  return request;
};

const explainErrors = (response, z) => {
  if (response.status === 401) {
    throw new z.errors.Error(
      'That API key was not accepted. Use a regular key starting with "wf_" from Settings → API Keys in Rental Waivers (keys starting with "rwa_" are Agent Access keys and will not work here).',
      'AuthenticationError',
      401,
    );
  }
  if (response.status === 429 && response.data && response.data.error) {
    throw new z.errors.Error(response.data.error, 'OutOfCredits', 429);
  }
  return response;
};

const waiverSample = {
  id: '7cf838d1-e92b-4dab-9109-c2195dd1aefc',
  waiver_id: '7cf838d1-e92b-4dab-9109-c2195dd1aefc',
  status: 'completed',
  signer_name: 'Jane Smith',
  signer_email: 'jane@example.com',
  booking_id: 'BK-1001',
  listing_id: null,
  template_id: 'ebaf55f7-55cd-474f-a64b-6ec62bcb2b0f',
  template_name: 'Vacation Rental Pool Liability Waiver',
  is_group_waiver: false,
  created_at: '2026-12-06T13:13:57.038Z',
  signed_at: '2026-12-06T13:20:11.000Z',
};
const waiverFields = [
  { key: 'id', label: 'Signature ID' },
  { key: 'waiver_id', label: 'Waiver ID' },
  { key: 'status', label: 'Status' },
  { key: 'signer_name', label: 'Signer Name' },
  { key: 'signer_email', label: 'Signer Email' },
  { key: 'booking_id', label: 'Booking Reference' },
  { key: 'listing_id', label: 'Listing ID' },
  { key: 'template_id', label: 'Template ID' },
  { key: 'template_name', label: 'Template Name' },
  { key: 'is_group_waiver', label: 'Group Waiver', type: 'boolean' },
  { key: 'created_at', label: 'Sent At', type: 'datetime' },
  { key: 'signed_at', label: 'Signed At', type: 'datetime' },
];
const templateFilter = {
  key: 'template_id',
  label: 'Template',
  helpText: 'Only trigger for this waiver template. Leave empty for all templates.',
  dynamic: 'template.id.name',
  required: false,
};

// ---- Triggers ----
const waiverCompleted = {
  key: 'waiver_completed',
  noun: 'Waiver',
  display: {
    label: 'Waiver Completed',
    description: 'Triggers when a guest finishes signing a waiver. Runs instantly; group waivers trigger once for each person who signs.',
  },
  operation: {
    type: 'hook',
    inputFields: [templateFilter],
    performSubscribe: async (z, bundle) => {
      const response = await z.request({
        url: `${BASE}/hooks`,
        method: 'POST',
        body: { target_url: bundle.targetUrl, event: 'envelope.completed' },
      });
      return { id: response.data.id };
    },
    performUnsubscribe: async (z, bundle) => {
      const response = await z.request({ url: `${BASE}/hooks/${bundle.subscribeData.id}`, method: 'DELETE' });
      return response.data;
    },
    // Zapier does not remove repeats on instant triggers, so each notification is confirmed with Rental Waivers
    // first. If Zapier already had this event (its earlier answer was lost and it was sent again), nothing runs.
    // If the confirmation itself cannot be made, the Zap runs rather than being skipped.
    perform: async (z, bundle) => {
      const waiver = bundle.cleanedRequest;
      const wanted = bundle.inputData.template_id;
      if (!waiver || !waiver.id) return [];
      if (wanted && waiver.template_id !== wanted) return [];
      const hookId = bundle.subscribeData && bundle.subscribeData.id;
      if (waiver.event_id && hookId) {
        try {
          const response = await z.request({
            url: `${BASE}/hooks/${hookId}/receipts`,
            method: 'POST',
            body: { event_id: waiver.event_id },
            skipThrowForStatus: true,
          });
          if (response.status === 200 && response.data && response.data.status === 'repeat') return [];
        } catch (e) {
          z.console.log(`Could not confirm receipt of ${waiver.event_id}: ${e.message}`);
        }
      }
      return [waiver];
    },
    // Used only for sample data while building a Zap.
    performList: async (z, bundle) => {
      const params = { format: 'array', limit: 5 };
      if (bundle.inputData.template_id) params.template_id = bundle.inputData.template_id;
      const response = await z.request({ url: `${BASE}/completions`, params });
      return response.data;
    },
    sample: { event: 'envelope.completed', event_id: '0b7e2a44-52a1-4c2e-9d0e-1f5f5f1f9a10', occurred_at: '2026-12-06T13:20:11.000Z', ...waiverSample },
    outputFields: [{ key: 'event_id', label: 'Event ID' }, { key: 'occurred_at', label: 'Event Time', type: 'datetime' }, ...waiverFields],
  },
};

const waiverSent = {
  key: 'waiver_sent',
  noun: 'Waiver',
  display: {
    label: 'New Waiver Sent',
    description: 'Triggers when a waiver is sent to a guest (checked every few minutes). Drafts that have not been sent do not trigger.',
  },
  operation: {
    type: 'polling',
    inputFields: [templateFilter],
    perform: async (z, bundle) => {
      const params = { sent: 'true', format: 'array', page_size: 100 };
      if (bundle.inputData.template_id) params.template_id = bundle.inputData.template_id;
      const response = await z.request({ url: `${BASE}/envelopes`, params });
      return response.data;
    },
    sample: { ...waiverSample, status: 'sent', signed_at: null },
    outputFields: waiverFields,
  },
};

// Hidden: fills the Template dropdowns.
const templateList = {
  key: 'template',
  noun: 'Template',
  display: { label: 'List Templates', description: 'Lists active waiver templates.', hidden: true },
  operation: {
    type: 'polling',
    canPaginate: true,
    perform: async (z, bundle) => {
      const response = await z.request({
        url: `${BASE}/templates`,
        params: { active: 'true', format: 'array', page_size: 100, page: (bundle.meta.page || 0) + 1 },
      });
      return response.data;
    },
    sample: { id: 'ebaf55f7-55cd-474f-a64b-6ec62bcb2b0f', name: 'Vacation Rental Pool Liability Waiver' },
    outputFields: [{ key: 'id', label: 'Template ID' }, { key: 'name', label: 'Template Name' }],
  },
};

// ---- Actions ----
const sendWaiver = {
  key: 'send_waiver',
  noun: 'Waiver',
  display: {
    label: 'Send Waiver',
    description: 'Emails a waiver to a guest for signing. A credit is used only when the guest completes it.',
  },
  operation: {
    inputFields: [
      { key: 'template_id', label: 'Template', dynamic: 'template.id.name', required: true, helpText: 'The waiver the guest will sign.' },
      { key: 'signer_email', label: 'Signer Email', required: true },
      { key: 'signer_name', label: 'Signer Name', required: false },
      { key: 'booking_id', label: 'Booking Reference', required: false, helpText: 'Your own booking or order number. It comes back on every trigger so you can match the waiver to the booking.' },
    ],
    perform: async (z, bundle) => {
      const body = {
        template_id: bundle.inputData.template_id,
        signer_email: String(bundle.inputData.signer_email || '').trim(),
      };
      if (bundle.inputData.signer_name) body.signer_name = bundle.inputData.signer_name;
      if (bundle.inputData.booking_id) body.booking_id = String(bundle.inputData.booking_id);
      const response = await z.request({ url: `${BASE}/envelopes`, method: 'POST', body });
      const { signing_token, ...waiver } = response.data; // the private link token stays out of Zap history
      return waiver;
    },
    sample: {
      id: '7cf838d1-e92b-4dab-9109-c2195dd1aefc',
      status: 'sent',
      signing_url: 'https://rentalwaivers.com/sign/00000000-0000-0000-0000-000000000000',
      created_at: '2026-12-06T13:13:57.038Z',
      email_sent: true,
      credits_remaining: 141,
    },
    outputFields: [
      { key: 'id', label: 'Waiver ID' },
      { key: 'status', label: 'Status' },
      { key: 'signing_url', label: 'Signing Link' },
      { key: 'created_at', label: 'Sent At', type: 'datetime' },
      { key: 'email_sent', label: 'Invitation Email Accepted', type: 'boolean' },
      { key: 'email_error', label: 'Email Error' },
      { key: 'credits_remaining', label: 'Credits Remaining', type: 'integer' },
    ],
  },
};

// ---- Searches ----
const findWaiver = {
  key: 'find_waiver',
  noun: 'Waiver',
  display: { label: 'Find Waiver', description: 'Looks up a waiver and its current status by its ID.' },
  operation: {
    inputFields: [{ key: 'waiver_id', label: 'Waiver ID', required: true }],
    perform: async (z, bundle) => {
      const response = await z.request({
        url: `${BASE}/envelopes/${encodeURIComponent(bundle.inputData.waiver_id)}`,
        skipThrowForStatus: true,
      });
      if (response.status === 404) return [];
      response.throwForStatus();
      return [response.data];
    },
    sample: waiverSample,
    outputFields: waiverFields,
  },
};

module.exports = {
  version,
  platformVersion,
  authentication: {
    type: 'custom',
    fields: [
      {
        key: 'api_key',
        label: 'API Key',
        type: 'password',
        required: true,
        helpText: 'In Rental Waivers go to **Settings → API Keys**, create a key and paste it here. It starts with `wf_`.',
        url: 'https://www.rentalwaivers.com/docs',
      },
    ],
    test: { url: `${BASE}/me` },
    connectionLabel: '{{organization}}',
  },
  beforeRequest: [addApiKey],
  afterResponse: [explainErrors],
  triggers: { [waiverCompleted.key]: waiverCompleted, [waiverSent.key]: waiverSent, [templateList.key]: templateList },
  creates: { [sendWaiver.key]: sendWaiver },
  searches: { [findWaiver.key]: findWaiver },
};

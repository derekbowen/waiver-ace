/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'

export interface TemplateEntry {
  component: React.ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  to?: string
  displayName?: string
  previewData?: Record<string, any>
}

import { template as welcomeEmail } from './welcome-email.tsx'
import { template as waiverCompleted } from './waiver-completed.tsx'
import { template as creditsPurchased } from './credits-purchased.tsx'
import { template as bonusCredits } from './bonus-credits.tsx'
import { template as esignNotice } from './esign-notice.tsx'

export const TEMPLATES: Record<string, TemplateEntry> = {
  'welcome-email': welcomeEmail,
  'waiver-completed': waiverCompleted,
  'credits-purchased': creditsPurchased,
  'bonus-credits': bonusCredits,
  'esign-notice': esignNotice,
}

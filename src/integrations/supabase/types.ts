export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      agent_keys: {
        Row: {
          access: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          org_id: string
        }
        ComputedFields: never
        Insert: {
          access?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          org_id: string
        }
        Update: {
          access?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_keys_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_waiver_generations: {
        Row: {
          created_at: string
          credits_charged: number
          finished_at: string | null
          id: string
          is_free: boolean
          org_id: string
          result: Json | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credits_charged: number
          finished_at?: string | null
          id: string
          is_free: boolean
          org_id: string
          result?: Json | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credits_charged?: number
          finished_at?: string | null
          id?: string
          is_free?: boolean
          org_id?: string
          result?: Json | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_waiver_generations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      api_keys: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          org_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          org_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          org_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_keys_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      check_in_passes: {
        Row: {
          activity_name: string
          check_in_count: number
          checked_in_at: string | null
          covered_names: string[]
          created_at: string
          envelope_id: string
          guest_name: string
          id: string
          org_id: string
          org_name: string
          pass_code: string
          valid_until: string | null
        }
        ComputedFields: never
        Insert: {
          activity_name?: string
          check_in_count?: number
          checked_in_at?: string | null
          covered_names?: string[]
          created_at?: string
          envelope_id: string
          guest_name: string
          id?: string
          org_id: string
          org_name?: string
          pass_code: string
          valid_until?: string | null
        }
        Update: {
          activity_name?: string
          check_in_count?: number
          checked_in_at?: string | null
          covered_names?: string[]
          created_at?: string
          envelope_id?: string
          guest_name?: string
          id?: string
          org_id?: string
          org_name?: string
          pass_code?: string
          valid_until?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "check_in_passes_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "check_in_passes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      completion_email_dispatches: {
        Row: {
          created_at: string
          envelope_id: string
          message_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          envelope_id: string
          message_id: string
        }
        Update: {
          created_at?: string
          envelope_id?: string
          message_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "completion_email_dispatches_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
        ]
      }
      contract_scans: {
        Row: {
          analysis_json: Json | null
          created_at: string
          credits_charged: number
          error_message: string | null
          filename: string
          id: string
          org_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_json?: Json | null
          created_at?: string
          credits_charged?: number
          error_message?: string | null
          filename?: string
          id?: string
          org_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          analysis_json?: Json | null
          created_at?: string
          credits_charged?: number
          error_message?: string | null
          filename?: string
          id?: string
          org_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "contract_scans_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_disputes: {
        Row: {
          created_at: string
          credits_granted: number
          credits_requested: number
          details: string | null
          id: string
          org_id: string
          reason: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credits_granted?: number
          credits_requested: number
          details?: string | null
          id?: string
          org_id: string
          reason: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          credits_granted?: number
          credits_requested?: number
          details?: string | null
          id?: string
          org_id?: string
          reason?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_disputes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_transactions: {
        Row: {
          balance_after: number
          created_at: string
          credits_delta: number
          id: string
          notes: string | null
          notified_at: string | null
          org_id: string
          reference_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          balance_after: number
          created_at?: string
          credits_delta: number
          id?: string
          notes?: string | null
          notified_at?: string | null
          org_id: string
          reference_id?: string | null
          type: string
        }
        Update: {
          balance_after?: number
          created_at?: string
          credits_delta?: number
          id?: string
          notes?: string | null
          notified_at?: string | null
          org_id?: string
          reference_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_transactions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_activities: {
        Row: {
          actor_id: string | null
          content: string
          conversation_id: string | null
          created_at: string
          event_key: string | null
          id: string
          kind: string
          metadata: NonNullable<Json>
          record_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          content?: string
          conversation_id?: string | null
          created_at?: string
          event_key?: string | null
          id?: string
          kind: string
          metadata?: NonNullable<Json>
          record_id?: string | null
        }
        Update: {
          actor_id?: string | null
          content?: string
          conversation_id?: string | null
          created_at?: string
          event_key?: string | null
          id?: string
          kind?: string
          metadata?: NonNullable<Json>
          record_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_activities_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "crm_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_activities_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "crm_records"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_administrators: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      crm_ai_usage: {
        Row: {
          actual_credits: number | null
          conversation_id: string | null
          created_at: string
          input_tokens: number | null
          output_tokens: number | null
          request_id: string
          reserved_credits: number
          status: string
        }
        ComputedFields: never
        Insert: {
          actual_credits?: number | null
          conversation_id?: string | null
          created_at?: string
          input_tokens?: number | null
          output_tokens?: number | null
          request_id: string
          reserved_credits: number
          status?: string
        }
        Update: {
          actual_credits?: number | null
          conversation_id?: string | null
          created_at?: string
          input_tokens?: number | null
          output_tokens?: number | null
          request_id?: string
          reserved_credits?: number
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_ai_usage_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "crm_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_api_keys: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          key_hash: string
          key_prefix: string
          last_used_at: string | null
          name: string
          scopes: string[]
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          key_hash: string
          key_prefix: string
          last_used_at?: string | null
          name: string
          scopes?: string[]
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          last_used_at?: string | null
          name?: string
          scopes?: string[]
        }
        Relationships: []
      }
      crm_api_usage: {
        Row: {
          day: string
          key_id: string
          rejected: number
          requests: number
        }
        ComputedFields: never
        Insert: {
          day?: string
          key_id: string
          rejected?: number
          requests?: number
        }
        Update: {
          day?: string
          key_id?: string
          rejected?: number
          requests?: number
        }
        Relationships: [
          {
            foreignKeyName: "crm_api_usage_key_id_fkey"
            columns: ["key_id"]
            isOneToOne: false
            referencedRelation: "crm_api_keys"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_campaigns: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          approved_config_hash: string | null
          config: NonNullable<Json>
          created_at: string
          emailit_id: string | null
          id: string
          kind: string
          name: string
          status: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          approved_config_hash?: string | null
          config?: NonNullable<Json>
          created_at?: string
          emailit_id?: string | null
          id?: string
          kind?: string
          name: string
          status?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          approved_config_hash?: string | null
          config?: NonNullable<Json>
          created_at?: string
          emailit_id?: string | null
          id?: string
          kind?: string
          name?: string
          status?: string
        }
        Relationships: []
      }
      crm_conversations: {
        Row: {
          account_user_id: string | null
          assigned_to: string | null
          control: string
          created_at: string
          expires_at: string
          first_touch: NonNullable<Json>
          id: string
          last_activity_at: string
          last_touch: NonNullable<Json>
          origin_path: string
          record_id: string | null
          session_hash: string
          status: string
        }
        ComputedFields: never
        Insert: {
          account_user_id?: string | null
          assigned_to?: string | null
          control?: string
          created_at?: string
          expires_at?: string
          first_touch?: NonNullable<Json>
          id?: string
          last_activity_at?: string
          last_touch?: NonNullable<Json>
          origin_path?: string
          record_id?: string | null
          session_hash: string
          status?: string
        }
        Update: {
          account_user_id?: string | null
          assigned_to?: string | null
          control?: string
          created_at?: string
          expires_at?: string
          first_touch?: NonNullable<Json>
          id?: string
          last_activity_at?: string
          last_touch?: NonNullable<Json>
          origin_path?: string
          record_id?: string | null
          session_hash?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_conversations_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "crm_records"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_email_events: {
        Row: {
          created_at: string
          id: string
          metadata: NonNullable<Json>
          provider_id: string | null
          record_id: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id: string
          metadata?: NonNullable<Json>
          provider_id?: string | null
          record_id?: string | null
          type: string
        }
        Update: {
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          provider_id?: string | null
          record_id?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_events_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "crm_records"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_email_messages: {
        Row: {
          body_text: string
          conversation_id: string | null
          created_at: string
          direction: string
          id: string
          provider_id: string | null
          read_at: string | null
          recipient: string
          record_id: string
          rfc_message_id: string | null
          sender: string
          status: string
          subject: string
        }
        ComputedFields: never
        Insert: {
          body_text?: string
          conversation_id?: string | null
          created_at?: string
          direction: string
          id?: string
          provider_id?: string | null
          read_at?: string | null
          recipient: string
          record_id: string
          rfc_message_id?: string | null
          sender: string
          status?: string
          subject?: string
        }
        Update: {
          body_text?: string
          conversation_id?: string | null
          created_at?: string
          direction?: string
          id?: string
          provider_id?: string | null
          read_at?: string | null
          recipient?: string
          record_id?: string
          rfc_message_id?: string | null
          sender?: string
          status?: string
          subject?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "crm_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_email_messages_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "crm_records"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_email_reservations: {
        Row: {
          created_at: string
          direction: string
          message_count: number
          request_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          direction: string
          message_count: number
          request_id: string
        }
        Update: {
          created_at?: string
          direction?: string
          message_count?: number
          request_id?: string
        }
        Relationships: []
      }
      crm_email_resources: {
        Row: {
          approved_by: string | null
          created_at: string
          isolation_approved_at: string | null
          kind: string
          name: string
          provider_id: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          isolation_approved_at?: string | null
          kind: string
          name: string
          provider_id: string
          verified_at?: string | null
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          isolation_approved_at?: string | null
          kind?: string
          name?: string
          provider_id?: string
          verified_at?: string | null
        }
        Relationships: []
      }
      crm_email_routes: {
        Row: {
          active: boolean
          conversation_id: string
          created_at: string
          record_id: string
          reply_address: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          conversation_id: string
          created_at?: string
          record_id: string
          reply_address: string
        }
        Update: {
          active?: boolean
          conversation_id?: string
          created_at?: string
          record_id?: string
          reply_address?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_email_routes_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: true
            referencedRelation: "crm_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_email_routes_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "crm_records"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_email_settings: {
        Row: {
          daily_budget: number
          dns_verified_at: string | null
          id: number
          ignored_events: number
          inbound_enabled: boolean
          last_event_at: string | null
          monthly_budget: number
          recorded_events: number
          suspended: boolean
          updated_at: string
          webhook_configured_at: string | null
          webhook_verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          daily_budget?: number
          dns_verified_at?: string | null
          id?: number
          ignored_events?: number
          inbound_enabled?: boolean
          last_event_at?: string | null
          monthly_budget?: number
          recorded_events?: number
          suspended?: boolean
          updated_at?: string
          webhook_configured_at?: string | null
          webhook_verified_at?: string | null
        }
        Update: {
          daily_budget?: number
          dns_verified_at?: string | null
          id?: number
          ignored_events?: number
          inbound_enabled?: boolean
          last_event_at?: string | null
          monthly_budget?: number
          recorded_events?: number
          suspended?: boolean
          updated_at?: string
          webhook_configured_at?: string | null
          webhook_verified_at?: string | null
        }
        Relationships: []
      }
      crm_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          request_id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          request_id: string
          role: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          request_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "crm_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_notifications: {
        Row: {
          conversation_id: string | null
          created_at: string
          event_key: string
          id: string
          kind: string
          resolved: boolean
        }
        ComputedFields: never
        Insert: {
          conversation_id?: string | null
          created_at?: string
          event_key: string
          id?: string
          kind: string
          resolved?: boolean
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          event_key?: string
          id?: string
          kind?: string
          resolved?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "crm_notifications_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "crm_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_payment_events: {
        Row: {
          amount_cents: number
          attribution: NonNullable<Json>
          credits: number
          currency: string
          id: string
          org_id: string
          paid_at: string
          record_id: string | null
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          amount_cents: number
          attribution?: NonNullable<Json>
          credits: number
          currency: string
          id: string
          org_id: string
          paid_at: string
          record_id?: string | null
          verified_at?: string
        }
        Update: {
          amount_cents?: number
          attribution?: NonNullable<Json>
          credits?: number
          currency?: string
          id?: string
          org_id?: string
          paid_at?: string
          record_id?: string | null
          verified_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_payment_events_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "crm_records"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_rate_limits: {
        Row: {
          count: number
          expires_at: string
          key_hash: string
          scope: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          expires_at: string
          key_hash: string
          scope: string
          window_start: string
        }
        Update: {
          count?: number
          expires_at?: string
          key_hash?: string
          scope?: string
          window_start?: string
        }
        Relationships: []
      }
      crm_records: {
        Row: {
          account_user_id: string | null
          business_category: string | null
          business_name: string
          consent_at: string | null
          consent_source: string | null
          contact_name: string | null
          created_at: string
          email: string | null
          emailit_contact_id: string | null
          estimated_volume: number | null
          id: string
          last_activity_at: string
          location: string | null
          marketing_consent: string
          normalized_domain: string | null
          org_id: string | null
          phone: string | null
          qualification_score: number
          research_evidence: NonNullable<Json>
          social_profiles: NonNullable<Json>
          source: string
          stage: string
          tags: string[]
          updated_at: string
          website: string | null
        }
        ComputedFields: never
        Insert: {
          account_user_id?: string | null
          business_category?: string | null
          business_name?: string
          consent_at?: string | null
          consent_source?: string | null
          contact_name?: string | null
          created_at?: string
          email?: string | null
          emailit_contact_id?: string | null
          estimated_volume?: number | null
          id?: string
          last_activity_at?: string
          location?: string | null
          marketing_consent?: string
          normalized_domain?: string | null
          org_id?: string | null
          phone?: string | null
          qualification_score?: number
          research_evidence?: NonNullable<Json>
          social_profiles?: NonNullable<Json>
          source?: string
          stage?: string
          tags?: string[]
          updated_at?: string
          website?: string | null
        }
        Update: {
          account_user_id?: string | null
          business_category?: string | null
          business_name?: string
          consent_at?: string | null
          consent_source?: string | null
          contact_name?: string | null
          created_at?: string
          email?: string | null
          emailit_contact_id?: string | null
          estimated_volume?: number | null
          id?: string
          last_activity_at?: string
          location?: string | null
          marketing_consent?: string
          normalized_domain?: string | null
          org_id?: string | null
          phone?: string | null
          qualification_score?: number
          research_evidence?: NonNullable<Json>
          social_profiles?: NonNullable<Json>
          source?: string
          stage?: string
          tags?: string[]
          updated_at?: string
          website?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "crm_records_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_requests: {
        Row: {
          actor: string
          body_hash: string
          created_at: string
          expires_at: string
          request_key: string
          response: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          body_hash: string
          created_at?: string
          expires_at?: string
          request_key: string
          response?: Json | null
          status?: string
        }
        Update: {
          actor?: string
          body_hash?: string
          created_at?: string
          expires_at?: string
          request_key?: string
          response?: Json | null
          status?: string
        }
        Relationships: []
      }
      crm_settings: {
        Row: {
          bulk_limit: number
          daily_ai_limit: number
          id: number
          ip_per_hour: number
          marketing_enabled: boolean
          monthly_ai_limit: number
          muse_enabled: boolean
          muse_per_minute: number
          public_chat_enabled: boolean
          retention_days: number
          target_industries: string[]
          visitor_per_minute: number
        }
        ComputedFields: never
        Insert: {
          bulk_limit?: number
          daily_ai_limit?: number
          id: number
          ip_per_hour?: number
          marketing_enabled?: boolean
          monthly_ai_limit?: number
          muse_enabled?: boolean
          muse_per_minute?: number
          public_chat_enabled?: boolean
          retention_days?: number
          target_industries?: string[]
          visitor_per_minute?: number
        }
        Update: {
          bulk_limit?: number
          daily_ai_limit?: number
          id?: number
          ip_per_hour?: number
          marketing_enabled?: boolean
          monthly_ai_limit?: number
          muse_enabled?: boolean
          muse_per_minute?: number
          public_chat_enabled?: boolean
          retention_days?: number
          target_industries?: string[]
          visitor_per_minute?: number
        }
        Relationships: []
      }
      crm_tasks: {
        Row: {
          assigned_key_id: string | null
          assigned_to: string | null
          created_at: string
          due_at: string | null
          id: string
          record_id: string | null
          status: string
          title: string
        }
        ComputedFields: never
        Insert: {
          assigned_key_id?: string | null
          assigned_to?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          record_id?: string | null
          status?: string
          title: string
        }
        Update: {
          assigned_key_id?: string | null
          assigned_to?: string | null
          created_at?: string
          due_at?: string | null
          id?: string
          record_id?: string | null
          status?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "crm_tasks_assigned_key_id_fkey"
            columns: ["assigned_key_id"]
            isOneToOne: false
            referencedRelation: "crm_api_keys"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "crm_tasks_record_id_fkey"
            columns: ["record_id"]
            isOneToOne: false
            referencedRelation: "crm_records"
            referencedColumns: ["id"]
          },
        ]
      }
      documents: {
        Row: {
          content_type: string
          created_at: string
          envelope_id: string | null
          file_size: number
          filename: string
          id: string
          org_id: string
          source: string
          storage_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content_type: string
          created_at?: string
          envelope_id?: string | null
          file_size?: number
          filename: string
          id?: string
          org_id: string
          source?: string
          storage_key: string
          user_id: string
        }
        Update: {
          content_type?: string
          created_at?: string
          envelope_id?: string | null
          file_size?: number
          filename?: string
          id?: string
          org_id?: string
          source?: string
          storage_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "documents_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      email_send_log: {
        Row: {
          created_at: string
          error_message: string | null
          id: string
          message_id: string | null
          metadata: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email: string
          status: string
          template_name: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          id?: string
          message_id?: string | null
          metadata?: Json | null
          recipient_email?: string
          status?: string
          template_name?: string
        }
        Relationships: []
      }
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number
          batch_size: number
          id: number
          retry_after_until: string | null
          send_delay_ms: number
          transactional_email_ttl_minutes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Update: {
          auth_email_ttl_minutes?: number
          batch_size?: number
          id?: number
          retry_after_until?: string | null
          send_delay_ms?: number
          transactional_email_ttl_minutes?: number
          updated_at?: string
        }
        Relationships: []
      }
      email_unsubscribe_tokens: {
        Row: {
          created_at: string
          email: string
          id: string
          token: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          token: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          token?: string
          used_at?: string | null
        }
        Relationships: []
      }
      envelope_access_log: {
        Row: {
          caller_email: string | null
          created_at: string
          envelope_id: string | null
          id: string
          ip_address: string | null
          outcome: string
          signing_token: string | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          caller_email?: string | null
          created_at?: string
          envelope_id?: string | null
          id?: string
          ip_address?: string | null
          outcome: string
          signing_token?: string | null
          user_agent?: string | null
        }
        Update: {
          caller_email?: string | null
          created_at?: string
          envelope_id?: string | null
          id?: string
          ip_address?: string | null
          outcome?: string
          signing_token?: string | null
          user_agent?: string | null
        }
        Relationships: []
      }
      envelope_events: {
        Row: {
          created_at: string
          envelope_id: string
          event_type: string
          id: string
          ip_address: string | null
          metadata: Json | null
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          envelope_id: string
          event_type: string
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          envelope_id?: string
          event_type?: string
          id?: string
          ip_address?: string | null
          metadata?: Json | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "envelope_events_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
        ]
      }
      envelope_rate_limits: {
        Row: {
          count: number
          id: string
          key: string
          scope: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          count?: number
          id?: string
          key: string
          scope: string
          window_start: string
        }
        Update: {
          count?: number
          id?: string
          key?: string
          scope?: string
          window_start?: string
        }
        Relationships: []
      }
      envelopes: {
        Row: {
          booking_id: string | null
          completion_credit_cost: number | null
          created_at: string
          credits_charged: number
          customer_id: string | null
          expires_at: string | null
          group_token: string | null
          host_id: string | null
          id: string
          ip_address: string | null
          is_group_waiver: boolean
          listing_id: string | null
          org_id: string
          payload: NonNullable<Json>
          pdf_hash: string | null
          pdf_storage_key: string | null
          photo_storage_key: string | null
          reminder_count: number
          signature_data: Json | null
          signed_at: string | null
          signer_email: string
          signer_name: string | null
          signing_token: string
          status: Database["public"]["Enums"]["envelope_status"]
          template_version_id: string
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          booking_id?: string | null
          completion_credit_cost?: number | null
          created_at?: string
          credits_charged?: number
          customer_id?: string | null
          expires_at?: string | null
          group_token?: string | null
          host_id?: string | null
          id?: string
          ip_address?: string | null
          is_group_waiver?: boolean
          listing_id?: string | null
          org_id: string
          payload?: NonNullable<Json>
          pdf_hash?: string | null
          pdf_storage_key?: string | null
          photo_storage_key?: string | null
          reminder_count?: number
          signature_data?: Json | null
          signed_at?: string | null
          signer_email: string
          signer_name?: string | null
          signing_token?: string
          status?: Database["public"]["Enums"]["envelope_status"]
          template_version_id: string
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          booking_id?: string | null
          completion_credit_cost?: number | null
          created_at?: string
          credits_charged?: number
          customer_id?: string | null
          expires_at?: string | null
          group_token?: string | null
          host_id?: string | null
          id?: string
          ip_address?: string | null
          is_group_waiver?: boolean
          listing_id?: string | null
          org_id?: string
          payload?: NonNullable<Json>
          pdf_hash?: string | null
          pdf_storage_key?: string | null
          photo_storage_key?: string | null
          reminder_count?: number
          signature_data?: Json | null
          signed_at?: string | null
          signer_email?: string
          signer_name?: string | null
          signing_token?: string
          status?: Database["public"]["Enums"]["envelope_status"]
          template_version_id?: string
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "envelopes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "envelopes_template_version_id_fkey"
            columns: ["template_version_id"]
            isOneToOne: false
            referencedRelation: "template_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      esign_email_dispatches: {
        Row: {
          created_at: string
          kind: string
          message_id: string
          recipient_id: string | null
          request_id: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          kind: string
          message_id: string
          recipient_id?: string | null
          request_id: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          kind?: string
          message_id?: string
          recipient_id?: string | null
          request_id?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "esign_email_dispatches_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "esign_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      esign_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          ip_address: string | null
          metadata: NonNullable<Json>
          org_id: string
          recipient_id: string | null
          request_id: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          ip_address?: string | null
          metadata?: NonNullable<Json>
          org_id: string
          recipient_id?: string | null
          request_id: string
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          ip_address?: string | null
          metadata?: NonNullable<Json>
          org_id?: string
          recipient_id?: string | null
          request_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "esign_events_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "esign_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      esign_fields: {
        Row: {
          h: number
          id: string
          label: string | null
          org_id: string
          page: number
          recipient_id: string
          request_id: string
          required: boolean
          type: string
          value: Json | null
          w: number
          x: number
          y: number
        }
        ComputedFields: never
        Insert: {
          h: number
          id: string
          label?: string | null
          org_id: string
          page: number
          recipient_id: string
          request_id: string
          required?: boolean
          type: string
          value?: Json | null
          w: number
          x: number
          y: number
        }
        Update: {
          h?: number
          id?: string
          label?: string | null
          org_id?: string
          page?: number
          recipient_id?: string
          request_id?: string
          required?: boolean
          type?: string
          value?: Json | null
          w?: number
          x?: number
          y?: number
        }
        Relationships: [
          {
            foreignKeyName: "esign_fields_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: false
            referencedRelation: "esign_recipients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "esign_fields_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "esign_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      esign_recipient_tokens: {
        Row: {
          recipient_id: string
          request_id: string
          revoked_at: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          recipient_id: string
          request_id: string
          revoked_at?: string | null
          token?: string
        }
        Update: {
          recipient_id?: string
          request_id?: string
          revoked_at?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "esign_recipient_tokens_recipient_id_fkey"
            columns: ["recipient_id"]
            isOneToOne: true
            referencedRelation: "esign_recipients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "esign_recipient_tokens_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "esign_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      esign_recipients: {
        Row: {
          consent_text: string | null
          decline_reason: string | null
          declined_at: string | null
          email: string
          id: string
          ip_address: string | null
          name: string
          org_id: string
          request_id: string
          sign_order: number
          signed_at: string | null
          status: string
          user_agent: string | null
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          consent_text?: string | null
          decline_reason?: string | null
          declined_at?: string | null
          email: string
          id: string
          ip_address?: string | null
          name: string
          org_id: string
          request_id: string
          sign_order: number
          signed_at?: string | null
          status?: string
          user_agent?: string | null
          viewed_at?: string | null
        }
        Update: {
          consent_text?: string | null
          decline_reason?: string | null
          declined_at?: string | null
          email?: string
          id?: string
          ip_address?: string | null
          name?: string
          org_id?: string
          request_id?: string
          sign_order?: number
          signed_at?: string | null
          status?: string
          user_agent?: string | null
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "esign_recipients_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "esign_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      esign_requests: {
        Row: {
          close_reason: string | null
          closed_at: string | null
          completed_at: string | null
          created_at: string
          created_by: string
          credits_charged: number
          credits_held: number
          expires_at: string | null
          expires_in_days: number
          final_sha256: string | null
          final_size: number | null
          final_storage_key: string | null
          finalized_at: string | null
          id: string
          message: string | null
          org_id: string
          page_count: number | null
          pages: Json | null
          sent_at: string | null
          signing_order: string
          source_sha256: string | null
          source_size: number | null
          source_storage_key: string | null
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          close_reason?: string | null
          closed_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by: string
          credits_charged?: number
          credits_held?: number
          expires_at?: string | null
          expires_in_days?: number
          final_sha256?: string | null
          final_size?: number | null
          final_storage_key?: string | null
          finalized_at?: string | null
          id: string
          message?: string | null
          org_id: string
          page_count?: number | null
          pages?: Json | null
          sent_at?: string | null
          signing_order?: string
          source_sha256?: string | null
          source_size?: number | null
          source_storage_key?: string | null
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          close_reason?: string | null
          closed_at?: string | null
          completed_at?: string | null
          created_at?: string
          created_by?: string
          credits_charged?: number
          credits_held?: number
          expires_at?: string | null
          expires_in_days?: number
          final_sha256?: string | null
          final_size?: number | null
          final_storage_key?: string | null
          finalized_at?: string | null
          id?: string
          message?: string | null
          org_id?: string
          page_count?: number | null
          pages?: Json | null
          sent_at?: string | null
          signing_order?: string
          source_sha256?: string | null
          source_size?: number | null
          source_storage_key?: string | null
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "esign_requests_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      esign_settings: {
        Row: {
          enabled: boolean
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          org_id: string
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "esign_settings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      group_signatures: {
        Row: {
          envelope_id: string
          id: string
          initials: string | null
          ip_address: string | null
          photo_storage_key: string | null
          signature_data: Json | null
          signed_at: string
          signer_email: string | null
          signer_name: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          envelope_id: string
          id?: string
          initials?: string | null
          ip_address?: string | null
          photo_storage_key?: string | null
          signature_data?: Json | null
          signed_at?: string
          signer_email?: string | null
          signer_name: string
          user_agent?: string | null
        }
        Update: {
          envelope_id?: string
          id?: string
          initials?: string | null
          ip_address?: string | null
          photo_storage_key?: string | null
          signature_data?: Json | null
          signed_at?: string
          signer_email?: string | null
          signer_name?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "group_signatures_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_bookings: {
        Row: {
          attempts: number
          claimed_at: string
          created_at: string
          envelope_id: string | null
          id: string
          integration_id: string | null
          last_error: string | null
          org_id: string
          platform: string
          reservation_id: string
          sent_at: string | null
          state: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          claimed_at?: string
          created_at?: string
          envelope_id?: string | null
          id?: string
          integration_id?: string | null
          last_error?: string | null
          org_id: string
          platform: string
          reservation_id: string
          sent_at?: string | null
          state?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          claimed_at?: string
          created_at?: string
          envelope_id?: string | null
          id?: string
          integration_id?: string | null
          last_error?: string | null
          org_id?: string
          platform?: string
          reservation_id?: string
          sent_at?: string | null
          state?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "integration_bookings_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_bookings_integration_id_fkey"
            columns: ["integration_id"]
            isOneToOne: false
            referencedRelation: "marketplace_integrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_bookings_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_secrets: {
        Row: {
          credentials: NonNullable<Json>
          integration_id: string
          org_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          credentials?: NonNullable<Json>
          integration_id: string
          org_id: string
          updated_at?: string
        }
        Update: {
          credentials?: NonNullable<Json>
          integration_id?: string
          org_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "integration_secrets_integration_id_fkey"
            columns: ["integration_id"]
            isOneToOne: true
            referencedRelation: "marketplace_integrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_secrets_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      integration_status: {
        Row: {
          auth_verified_at: string | null
          integration_id: string
          last_booking_at: string | null
          last_error: string | null
          last_error_at: string | null
          last_event_at: string | null
          last_success_at: string | null
          org_id: string
          setup_checked_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auth_verified_at?: string | null
          integration_id: string
          last_booking_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          last_event_at?: string | null
          last_success_at?: string | null
          org_id: string
          setup_checked_at?: string | null
          updated_at?: string
        }
        Update: {
          auth_verified_at?: string | null
          integration_id?: string
          last_booking_at?: string | null
          last_error?: string | null
          last_error_at?: string | null
          last_event_at?: string | null
          last_success_at?: string | null
          org_id?: string
          setup_checked_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "integration_status_integration_id_fkey"
            columns: ["integration_id"]
            isOneToOne: true
            referencedRelation: "marketplace_integrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integration_status_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      listing_analyses: {
        Row: {
          categories: Json | null
          created_at: string
          credits_charged: number
          estimated_revenue_increase: string | null
          id: string
          listing_url: string
          org_id: string
          overall_score: number | null
          platform: string
          potential_score: number | null
          status: string
          summary: string | null
          top_priorities: Json | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          categories?: Json | null
          created_at?: string
          credits_charged?: number
          estimated_revenue_increase?: string | null
          id?: string
          listing_url: string
          org_id: string
          overall_score?: number | null
          platform: string
          potential_score?: number | null
          status?: string
          summary?: string | null
          top_priorities?: Json | null
          updated_at?: string
          user_id: string
        }
        Update: {
          categories?: Json | null
          created_at?: string
          credits_charged?: number
          estimated_revenue_increase?: string | null
          id?: string
          listing_url?: string
          org_id?: string
          overall_score?: number | null
          platform?: string
          potential_score?: number | null
          status?: string
          summary?: string | null
          top_priorities?: Json | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      marketplace_integrations: {
        Row: {
          api_base_url: string | null
          client_id: string | null
          client_secret: string | null
          created_at: string
          default_template_id: string | null
          id: string
          is_active: boolean
          org_id: string
          platform: string
          updated_at: string
          webhook_secret: string | null
        }
        ComputedFields: never
        Insert: {
          api_base_url?: string | null
          client_id?: string | null
          client_secret?: string | null
          created_at?: string
          default_template_id?: string | null
          id?: string
          is_active?: boolean
          org_id: string
          platform?: string
          updated_at?: string
          webhook_secret?: string | null
        }
        Update: {
          api_base_url?: string | null
          client_id?: string | null
          client_secret?: string | null
          created_at?: string
          default_template_id?: string | null
          id?: string
          is_active?: boolean
          org_id?: string
          platform?: string
          updated_at?: string
          webhook_secret?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "marketplace_integrations_default_template_id_fkey"
            columns: ["default_template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marketplace_integrations_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          brand_color: string | null
          brand_font: string | null
          completion_email_button_label: string | null
          completion_email_button_url: string | null
          completion_email_message: string | null
          completion_email_subject: string | null
          created_at: string
          email_sender_domain: string | null
          id: string
          logo_url: string | null
          name: string
          retention_years: number
          social_url: string | null
          tier_override: string | null
          updated_at: string
          website_url: string | null
        }
        ComputedFields: never
        Insert: {
          brand_color?: string | null
          brand_font?: string | null
          completion_email_button_label?: string | null
          completion_email_button_url?: string | null
          completion_email_message?: string | null
          completion_email_subject?: string | null
          created_at?: string
          email_sender_domain?: string | null
          id?: string
          logo_url?: string | null
          name: string
          retention_years?: number
          social_url?: string | null
          tier_override?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Update: {
          brand_color?: string | null
          brand_font?: string | null
          completion_email_button_label?: string | null
          completion_email_button_url?: string | null
          completion_email_message?: string | null
          completion_email_subject?: string | null
          created_at?: string
          email_sender_domain?: string | null
          id?: string
          logo_url?: string | null
          name?: string
          retention_years?: number
          social_url?: string | null
          tier_override?: string | null
          updated_at?: string
          website_url?: string | null
        }
        Relationships: []
      }
      page_views: {
        Row: {
          created_at: string
          id: string
          path: string
          referrer: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          path: string
          referrer?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          path?: string
          referrer?: string | null
        }
        Relationships: []
      }
      photo_jobs: {
        Row: {
          analysis_json: Json | null
          completed_at: string | null
          created_at: string
          credits_used: number
          error_message: string | null
          id: string
          org_id: string
          original_content_type: string | null
          original_filename: string | null
          original_storage_key: string | null
          processed_keys: Json | null
          processing_time_ms: number | null
          settings: Json | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          analysis_json?: Json | null
          completed_at?: string | null
          created_at?: string
          credits_used?: number
          error_message?: string | null
          id?: string
          org_id: string
          original_content_type?: string | null
          original_filename?: string | null
          original_storage_key?: string | null
          processed_keys?: Json | null
          processing_time_ms?: number | null
          settings?: Json | null
          status?: string
          user_id: string
        }
        Update: {
          analysis_json?: Json | null
          completed_at?: string | null
          created_at?: string
          credits_used?: number
          error_message?: string | null
          id?: string
          org_id?: string
          original_content_type?: string | null
          original_filename?: string | null
          original_storage_key?: string | null
          processed_keys?: Json | null
          processing_time_ms?: number | null
          settings?: Json | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "photo_jobs_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          org_id: string | null
          referral_code: string | null
          signup_source_path: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          org_id?: string | null
          referral_code?: string | null
          signup_source_path?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          org_id?: string | null
          referral_code?: string | null
          signup_source_path?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      qr_codes: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          credits_charged: number
          id: string
          is_active: boolean
          label: string
          last_scanned_at: string | null
          location_note: string | null
          org_id: string
          scan_count: number
          template_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          credits_charged?: number
          id?: string
          is_active?: boolean
          label?: string
          last_scanned_at?: string | null
          location_note?: string | null
          org_id: string
          scan_count?: number
          template_id: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          credits_charged?: number
          id?: string
          is_active?: boolean
          label?: string
          last_scanned_at?: string | null
          location_note?: string | null
          org_id?: string
          scan_count?: number
          template_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "qr_codes_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "qr_codes_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
      referrals: {
        Row: {
          completed_at: string | null
          created_at: string
          id: string
          referral_code: string
          referred_email: string
          referred_org_id: string | null
          referrer_org_id: string
          reward_credited: boolean
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          id?: string
          referral_code: string
          referred_email: string
          referred_org_id?: string | null
          referrer_org_id: string
          reward_credited?: boolean
          status?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          id?: string
          referral_code?: string
          referred_email?: string
          referred_org_id?: string | null
          referrer_org_id?: string
          reward_credited?: boolean
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "referrals_referred_org_id_fkey"
            columns: ["referred_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "referrals_referrer_org_id_fkey"
            columns: ["referrer_org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      suppressed_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          metadata: Json | null
          reason: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          metadata?: Json | null
          reason: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          metadata?: Json | null
          reason?: string
        }
        Relationships: []
      }
      team_invites: {
        Row: {
          accepted_at: string | null
          created_at: string
          email: string
          id: string
          invited_by: string
          org_id: string
          role: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          email: string
          id?: string
          invited_by: string
          org_id: string
          role?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          email?: string
          id?: string
          invited_by?: string
          org_id?: string
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_invites_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      template_versions: {
        Row: {
          content: NonNullable<Json>
          created_at: string
          id: string
          is_current: boolean
          template_id: string
          variables: string[]
          version: number
        }
        ComputedFields: never
        Insert: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          is_current?: boolean
          template_id: string
          variables?: string[]
          version?: number
        }
        Update: {
          content?: NonNullable<Json>
          created_at?: string
          id?: string
          is_current?: boolean
          template_id?: string
          variables?: string[]
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "template_versions_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "templates"
            referencedColumns: ["id"]
          },
        ]
      }
      templates: {
        Row: {
          allow_minors: boolean
          brand_color: string | null
          brand_font: string | null
          created_at: string
          created_by: string | null
          default_expiration_days: number | null
          description: string | null
          id: string
          is_active: boolean
          name: string
          org_id: string
          require_photo: boolean
          require_video: boolean
          updated_at: string
          video_url: string | null
        }
        ComputedFields: never
        Insert: {
          allow_minors?: boolean
          brand_color?: string | null
          brand_font?: string | null
          created_at?: string
          created_by?: string | null
          default_expiration_days?: number | null
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          org_id: string
          require_photo?: boolean
          require_video?: boolean
          updated_at?: string
          video_url?: string | null
        }
        Update: {
          allow_minors?: boolean
          brand_color?: string | null
          brand_font?: string | null
          created_at?: string
          created_by?: string | null
          default_expiration_days?: number | null
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          org_id?: string
          require_photo?: boolean
          require_video?: boolean
          updated_at?: string
          video_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "templates_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      unlimited_plan_purchases: {
        Row: {
          created_at: string
          ends_at: string
          org_id: string
          reference_id: string
          starts_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          ends_at: string
          org_id: string
          reference_id: string
          starts_at: string
        }
        Update: {
          created_at?: string
          ends_at?: string
          org_id?: string
          reference_id?: string
          starts_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "unlimited_plan_purchases_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          org_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          org_id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          org_id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_roles_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      waiver_document_versions: {
        Row: {
          envelope_id: string
          evidence_hash: string
          file_size: number
          id: string
          org_id: string
          page_count: number
          pdf_hash: string
          previous_storage_key: string | null
          reason: string
          reconstructed_at: string
          signed_at: string | null
          storage_key: string
        }
        ComputedFields: never
        Insert: {
          envelope_id: string
          evidence_hash: string
          file_size: number
          id?: string
          org_id: string
          page_count: number
          pdf_hash: string
          previous_storage_key?: string | null
          reason: string
          reconstructed_at?: string
          signed_at?: string | null
          storage_key: string
        }
        Update: {
          envelope_id?: string
          evidence_hash?: string
          file_size?: number
          id?: string
          org_id?: string
          page_count?: number
          pdf_hash?: string
          previous_storage_key?: string | null
          reason?: string
          reconstructed_at?: string
          signed_at?: string | null
          storage_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "waiver_document_versions_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiver_document_versions_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      waiver_lifecycle_dispatches: {
        Row: {
          envelope_id: string
          kind: string
          message_id: string
          ordinal: number
          queued_at: string
        }
        ComputedFields: never
        Insert: {
          envelope_id: string
          kind: string
          message_id: string
          ordinal: number
          queued_at?: string
        }
        Update: {
          envelope_id?: string
          kind?: string
          message_id?: string
          ordinal?: number
          queued_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "waiver_lifecycle_dispatches_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
        ]
      }
      waiver_original_documents: {
        Row: {
          envelope_id: string
          file_size: number
          observed_at: string
          observed_sha256: string
          org_id: string
          recorded_sha256: string | null
          storage_key: string
        }
        ComputedFields: never
        Insert: {
          envelope_id: string
          file_size: number
          observed_at?: string
          observed_sha256: string
          org_id: string
          recorded_sha256?: string | null
          storage_key: string
        }
        Update: {
          envelope_id?: string
          file_size?: number
          observed_at?: string
          observed_sha256?: string
          org_id?: string
          recorded_sha256?: string | null
          storage_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "waiver_original_documents_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "waiver_original_documents_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      waiver_reminder_policy: {
        Row: {
          activated_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          activated_at?: string
          id: number
        }
        Update: {
          activated_at?: string
          id?: number
        }
        Relationships: []
      }
      wallets: {
        Row: {
          auto_recharge_enabled: boolean
          auto_recharge_package: string
          auto_recharge_threshold: number
          created_at: string
          credits: number
          id: string
          org_id: string
          storage_plan_renews_at: string | null
          storage_subscription_active: boolean
          storage_used_bytes: number
          stripe_customer_id: string | null
          stripe_payment_method_id: string | null
          stripe_subscription_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_recharge_enabled?: boolean
          auto_recharge_package?: string
          auto_recharge_threshold?: number
          created_at?: string
          credits?: number
          id?: string
          org_id: string
          storage_plan_renews_at?: string | null
          storage_subscription_active?: boolean
          storage_used_bytes?: number
          stripe_customer_id?: string | null
          stripe_payment_method_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Update: {
          auto_recharge_enabled?: boolean
          auto_recharge_package?: string
          auto_recharge_threshold?: number
          created_at?: string
          credits?: number
          id?: string
          org_id?: string
          storage_plan_renews_at?: string | null
          storage_subscription_active?: boolean
          storage_used_bytes?: number
          stripe_customer_id?: string | null
          stripe_payment_method_id?: string | null
          stripe_subscription_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "wallets_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_deliveries: {
        Row: {
          attempt: number
          claimed_until: string | null
          created_at: string
          delivered_at: string | null
          envelope_id: string | null
          event_id: string | null
          event_type: string
          id: string
          next_attempt_at: string | null
          payload: NonNullable<Json>
          received_at: string | null
          response_body: string | null
          response_status: number | null
          state: string
          webhook_endpoint_id: string
        }
        ComputedFields: never
        Insert: {
          attempt?: number
          claimed_until?: string | null
          created_at?: string
          delivered_at?: string | null
          envelope_id?: string | null
          event_id?: string | null
          event_type: string
          id?: string
          next_attempt_at?: string | null
          payload: NonNullable<Json>
          received_at?: string | null
          response_body?: string | null
          response_status?: number | null
          state?: string
          webhook_endpoint_id: string
        }
        Update: {
          attempt?: number
          claimed_until?: string | null
          created_at?: string
          delivered_at?: string | null
          envelope_id?: string | null
          event_id?: string | null
          event_type?: string
          id?: string
          next_attempt_at?: string | null
          payload?: NonNullable<Json>
          received_at?: string | null
          response_body?: string | null
          response_status?: number | null
          state?: string
          webhook_endpoint_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_deliveries_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhook_deliveries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "webhook_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhook_deliveries_webhook_endpoint_id_fkey"
            columns: ["webhook_endpoint_id"]
            isOneToOne: false
            referencedRelation: "webhook_endpoints"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_endpoints: {
        Row: {
          created_at: string
          events: string[]
          id: string
          is_active: boolean
          org_id: string
          secret: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          events?: string[]
          id?: string
          is_active?: boolean
          org_id: string
          secret: string
          updated_at?: string
          url: string
        }
        Update: {
          created_at?: string
          events?: string[]
          id?: string
          is_active?: boolean
          org_id?: string
          secret?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "webhook_endpoints_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_events: {
        Row: {
          created_at: string
          dedupe_key: string
          envelope_id: string
          event_type: string
          id: string
          org_id: string
          payload: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dedupe_key: string
          envelope_id: string
          event_type: string
          id?: string
          org_id: string
          payload: NonNullable<Json>
        }
        Update: {
          created_at?: string
          dedupe_key?: string
          envelope_id?: string
          event_type?: string
          id?: string
          org_id?: string
          payload?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "webhook_events_envelope_id_fkey"
            columns: ["envelope_id"]
            isOneToOne: false
            referencedRelation: "envelopes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "webhook_events_org_id_fkey"
            columns: ["org_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      webhook_worker_token: {
        Row: {
          created_at: string
          only_row: boolean
          retry_active: boolean | null
          retry_job_id: number | null
          token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          only_row?: boolean
          retry_active?: boolean | null
          retry_job_id?: number | null
          token?: string
        }
        Update: {
          created_at?: string
          only_row?: boolean
          retry_active?: boolean | null
          retry_job_id?: number | null
          token?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      add_credits:
        | {
            Args: {
              p_amount: number
              p_notes?: string
              p_org_id: string
              p_reference_id?: string
              p_type?: Database["public"]["Enums"]["credit_transaction_type"]
            }
            Returns: {
              new_balance: number
              success: boolean
            }[]
          }
        | {
            Args: {
              p_amount: number
              p_notes?: string
              p_org_id: string
              p_reference_id: string
              p_type: string
            }
            Returns: number
          }
      add_credits_internal: {
        Args: {
          p_amount: number
          p_notes?: string
          p_org_id: string
          p_reference_id: string
          p_type: string
        }
        Returns: number
      }
      authorize_document_maintenance: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      begin_ai_waiver_generation: {
        Args: {
          p_cost: number
          p_org_id: string
          p_request_id: string
          p_user_id: string
        }
        Returns: Json
      }
      bump_rate_limit: {
        Args: { p_key: string; p_scope: string }
        Returns: number
      }
      can_upload_signer_photo: { Args: { _folder: string }; Returns: boolean }
      charge_completed_waiver: {
        Args: { p_envelope_id: string; p_signature_id?: string }
        Returns: undefined
      }
      claim_integration_booking: {
        Args: {
          p_integration_id: string
          p_org_id: string
          p_platform: string
          p_reservation_id: string
        }
        Returns: {
          action: string
          attempt: number
          booking_id: string
          envelope_id: string
        }[]
      }
      cleanup_envelope_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      create_integration_waiver: {
        Args: {
          p_attempt: number
          p_booking_id: string
          p_credits_charged: number
          p_customer_id: string
          p_host_id: string
          p_listing_id: string
          p_payload: Json
          p_signer_email: string
          p_signer_name: string
          p_template_version_id: string
        }
        Returns: {
          envelope_id: string
          outcome: string
          signing_token: string
          status: string
        }[]
      }
      crm_approve_campaign: {
        Args: { p_admin_id: string; p_campaign_id: string }
        Returns: boolean
      }
      crm_cleanup_expired: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      crm_consumed_credits: { Args: { p_org: string }; Returns: number }
      crm_email_health: { Args: Record<PropertyKey, never>; Returns: Json }
      crm_ingest_email_event: {
        Args: {
          p_body?: string
          p_event_id: string
          p_in_reply_to?: string
          p_provider_id: string
          p_recipient: string
          p_sender: string
          p_subject?: string
          p_type: string
        }
        Returns: Json
      }
      crm_issue_reply_route: {
        Args: { p_conversation_id: string }
        Returns: string
      }
      crm_note_email_webhook: {
        Args: { p_ignored: number }
        Returns: undefined
      }
      crm_overview: { Args: { p_from: string; p_to: string }; Returns: Json }
      crm_process_email_event: { Args: { p_event: Json }; Returns: Json }
      crm_record_api_usage: {
        Args: { p_key: string; p_status: number }
        Returns: undefined
      }
      crm_reserve_ai: {
        Args: {
          p_conversation_id: string
          p_request_id: string
          p_reserve: number
        }
        Returns: boolean
      }
      crm_reserve_email: {
        Args: { p_count: number; p_direction: string; p_request_id: string }
        Returns: boolean
      }
      crm_take_limit: {
        Args: {
          p_key: string
          p_limit: number
          p_scope: string
          p_seconds: number
        }
        Returns: Json
      }
      crm_upsert_prospect: { Args: { p_data: Json }; Returns: string }
      crm_workflow_preview: { Args: { p_page: number }; Returns: Json }
      deduct_credit:
        | {
            Args: {
              p_amount?: number
              p_notes?: string
              p_org_id: string
              p_reference_id?: string
              p_type?: Database["public"]["Enums"]["credit_transaction_type"]
            }
            Returns: {
              error_message: string
              needs_recharge: boolean
              new_balance: number
              success: boolean
            }[]
          }
        | {
            Args: { p_org_id: string; p_reference_id: string; p_type?: string }
            Returns: {
              error_message: string
              success: boolean
            }[]
          }
      delete_email: {
        Args: { message_id: number; queue_name: string }
        Returns: boolean
      }
      email_queue_dispatch: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      enqueue_completion_email: {
        Args: { p_envelope_id: string; p_message_id: string; p_payload: Json }
        Returns: boolean
      }
      enqueue_email: {
        Args: { payload: Json; queue_name: string }
        Returns: number
      }
      enqueue_waiver_lifecycle_email: {
        Args: {
          p_envelope_id: string
          p_expected_count: number
          p_kind: string
          p_message_id: string
          p_payload: Json
        }
        Returns: boolean
      }
      esign_close: {
        Args: {
          p_reason: string
          p_recipient_id?: string
          p_request_id: string
          p_status: string
        }
        Returns: boolean
      }
      esign_delete_draft: {
        Args: { p_org_id: string; p_request_id: string; p_user_id: string }
        Returns: Json
      }
      esign_expire_due: { Args: { p_limit?: number }; Returns: string[] }
      esign_finalize: {
        Args: {
          p_request_id: string
          p_sha256: string
          p_size: number
          p_storage_key: string
        }
        Returns: Json
      }
      esign_recipient_decline: {
        Args: {
          p_ip_address: string
          p_reason: string
          p_token: string
          p_user_agent: string
        }
        Returns: Json
      }
      esign_recipient_open: {
        Args: { p_ip_address: string; p_token: string; p_user_agent: string }
        Returns: Json
      }
      esign_recipient_sign: {
        Args: {
          p_consent_text: string
          p_ip_address: string
          p_token: string
          p_user_agent: string
          p_values: Json
        }
        Returns: Json
      }
      esign_save_draft: {
        Args: {
          p_data: Json
          p_org_id: string
          p_request_id: string
          p_user_id: string
        }
        Returns: Json
      }
      esign_send: {
        Args: {
          p_cost: number
          p_org_id: string
          p_request_id: string
          p_user_id: string
        }
        Returns: Json
      }
      esign_void: {
        Args: {
          p_org_id: string
          p_reason: string
          p_request_id: string
          p_user_id: string
        }
        Returns: Json
      }
      finalize_waiver_document: {
        Args: {
          p_envelope_id: string
          p_evidence_hash: string
          p_expected_updated_at: string
          p_file_size: number
          p_page_count: number
          p_pdf_hash: string
          p_reason: string
          p_storage_key: string
        }
        Returns: undefined
      }
      find_waivers_by_email: {
        Args: { p_email: string }
        Returns: {
          created_at: string
          envelope_id: string
          org_name: string
          signed_at: string
          signer_name: string
          status: string
          template_name: string
        }[]
      }
      finish_ai_waiver_generation: {
        Args: { p_request_id: string; p_result: Json; p_success: boolean }
        Returns: Json
      }
      finish_integration_booking: {
        Args: {
          p_attempt: number
          p_booking_id: string
          p_error: string
          p_state: string
        }
        Returns: boolean
      }
      get_check_in_pass: { Args: { p_code: string }; Returns: Json }
      get_envelope_by_token: {
        Args: { p_ip_address?: string; p_token: string; p_user_agent?: string }
        Returns: Json
      }
      get_group_waiver_by_token: {
        Args: { p_group_token: string; p_user_agent?: string }
        Returns: Json
      }
      get_marketing_page_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          path: string
          signups: number
          views: number
        }[]
      }
      get_signer_waivers_authenticated: {
        Args: Record<PropertyKey, never>
        Returns: {
          booking_id: string
          created_at: string
          envelope_id: string
          listing_id: string
          org_name: string
          payload: Json
          signed_at: string
          signer_email: string
          signer_name: string
          signing_token: string
          status: string
          template_name: string
        }[]
      }
      get_user_org_id: { Args: { _user_id: string }; Returns: string }
      grant_unlimited_year: {
        Args: { p_days?: number; p_org_id: string; p_reference_id: string }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      initialize_billing_account: {
        Args: { p_name: string; p_retention_years?: number; p_user_id: string }
        Returns: Json
      }
      is_crm_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      issue_check_in_pass: { Args: { p_token: string }; Returns: Json }
      move_to_dlq: {
        Args: {
          dlq_name: string
          message_id: number
          payload: Json
          source_queue: string
        }
        Returns: number
      }
      process_credit_dispute_atomic: {
        Args: {
          p_credits_requested: number
          p_details: string
          p_reason: string
          p_user_id: string
        }
        Returns: Json
      }
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number }
        Returns: {
          message: Json
          msg_id: number
          read_ct: number
        }[]
      }
      schema_fingerprint: { Args: Record<PropertyKey, never>; Returns: Json }
      sign_envelope: {
        Args: {
          p_ip_address?: string
          p_photo_storage_key?: string
          p_signature_data: Json
          p_signer_name: string
          p_token: string
          p_user_agent?: string
        }
        Returns: Json
      }
      sign_group_waiver: {
        Args: {
          p_group_token: string
          p_initials?: string
          p_photo_storage_key?: string
          p_signature_data?: Json
          p_signer_email?: string
          p_signer_name: string
          p_user_agent?: string
        }
        Returns: Json
      }
      unlimited_plan_until: { Args: { p_org_id: string }; Returns: string }
      verify_check_in_pass: { Args: { p_code: string }; Returns: Json }
      view_envelope: {
        Args: { p_token: string; p_user_agent?: string }
        Returns: undefined
      }
      webhook_check_wake: { Args: { p_token: string }; Returns: boolean }
      webhook_claim_deliveries: {
        Args: { p_limit?: number }
        Returns: {
          attempt: number
          delivery_id: string
          endpoint_active: boolean
          event_id: string
          event_type: string
          payload: Json
          secret: string
          url: string
        }[]
      }
      webhook_confirm_receipt: {
        Args: { p_endpoint_id: string; p_event_id: string; p_org_id: string }
        Returns: string
      }
      webhook_enqueue: {
        Args: {
          p_dedupe_key: string
          p_envelope_id: string
          p_event_type: string
          p_group_signature_id?: string
        }
        Returns: string
      }
      webhook_finish_delivery: {
        Args: {
          p_attempt: number
          p_body: string
          p_delivery_id: string
          p_permanent?: boolean
          p_status: number
        }
        Returns: string
      }
      webhook_set_retry_job: { Args: { p_job: number }; Returns: undefined }
      webhook_settle_schedule: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      webhook_wake: { Args: Record<PropertyKey, never>; Returns: undefined }
    }
    Enums: {
      app_role: "admin" | "host" | "customer"
      credit_transaction_type:
        | "purchase"
        | "waiver_deduction"
        | "group_deduction"
        | "admin_adjustment"
        | "refund"
        | "starter_bonus"
      envelope_status:
        | "draft"
        | "sent"
        | "viewed"
        | "signed"
        | "completed"
        | "expired"
        | "canceled"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "host", "customer"],
      credit_transaction_type: [
        "purchase",
        "waiver_deduction",
        "group_deduction",
        "admin_adjustment",
        "refund",
        "starter_bonus",
      ],
      envelope_status: [
        "draft",
        "sent",
        "viewed",
        "signed",
        "completed",
        "expired",
        "canceled",
      ],
    },
  },
} as const

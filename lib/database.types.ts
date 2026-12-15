// Types for the public schema, in the shape produced by
// `supabase gen types typescript --local`. Regenerate with `npm run db:types`
// after changing migrations.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type WorkspaceRole = "owner" | "member" | "viewer";
export type InvoiceStatus = "draft" | "sent" | "paid" | "overdue";
export type DiscountType = "percent" | "fixed";

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "13";
  };
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          full_name?: string | null;
        };
        Relationships: [];
      };
      platform_admins: {
        Row: { user_id: string; created_at: string };
        Insert: { user_id: string; created_at?: string };
        Update: { user_id?: string };
        Relationships: [];
      };
      workspaces: {
        Row: {
          id: string;
          name: string;
          created_by: string | null;
          logo_path: string | null;
          business_email: string | null;
          address: string | null;
          tax_id: string | null;
          bank_details: string | null;
          default_currency: string;
          default_tax_rate: number;
          invoice_prefix: string;
          invoice_counter: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          created_by?: string | null;
          logo_path?: string | null;
          business_email?: string | null;
          address?: string | null;
          tax_id?: string | null;
          bank_details?: string | null;
          default_currency?: string;
          default_tax_rate?: number;
          invoice_prefix?: string;
        };
        Update: {
          name?: string;
          logo_path?: string | null;
          business_email?: string | null;
          address?: string | null;
          tax_id?: string | null;
          bank_details?: string | null;
          default_currency?: string;
          default_tax_rate?: number;
          invoice_prefix?: string;
        };
        Relationships: [];
      };
      workspace_members: {
        Row: {
          workspace_id: string;
          user_id: string;
          role: WorkspaceRole;
          created_at: string;
        };
        Insert: {
          workspace_id: string;
          user_id: string;
          role?: WorkspaceRole;
          created_at?: string;
        };
        Update: {
          role?: WorkspaceRole;
        };
        Relationships: [
          {
            foreignKeyName: "workspace_members_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workspace_members_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      workspace_invitations: {
        Row: {
          id: string;
          workspace_id: string;
          email: string;
          role: WorkspaceRole;
          token_hash: string;
          invited_by: string | null;
          expires_at: string;
          accepted_at: string | null;
          accepted_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          email: string;
          role?: WorkspaceRole;
          token_hash: string;
          invited_by?: string | null;
          expires_at?: string;
        };
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "workspace_invitations_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      clients: {
        Row: {
          id: string;
          workspace_id: string;
          name: string;
          email: string | null;
          company: string | null;
          phone: string | null;
          address: string | null;
          portal_token: string;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          name: string;
          email?: string | null;
          company?: string | null;
          phone?: string | null;
          address?: string | null;
        };
        Update: {
          name?: string;
          email?: string | null;
          company?: string | null;
          phone?: string | null;
          address?: string | null;
          portal_token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "clients_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      invoices: {
        Row: {
          id: string;
          workspace_id: string;
          client_id: string;
          number: string;
          status: InvoiceStatus;
          currency: string;
          issue_date: string;
          due_date: string;
          notes: string | null;
          tax_rate: number;
          discount_type: DiscountType;
          discount_value: number;
          subtotal_cents: number;
          discount_cents: number;
          tax_cents: number;
          total_cents: number;
          amount_paid_cents: number;
          share_token: string;
          public_code: number;
          sent_at: string | null;
          paid_at: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          client_id: string;
          currency?: string;
          issue_date?: string;
          due_date: string;
          notes?: string | null;
          tax_rate?: number;
          discount_type?: DiscountType;
          discount_value?: number;
        };
        Update: {
          client_id?: string;
          status?: InvoiceStatus;
          currency?: string;
          issue_date?: string;
          due_date?: string;
          notes?: string | null;
          tax_rate?: number;
          discount_type?: DiscountType;
          discount_value?: number;
          share_token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "invoices_client_id_workspace_id_fkey";
            columns: ["client_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "clients";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "invoices_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      invoice_items: {
        Row: {
          id: string;
          invoice_id: string;
          workspace_id: string;
          position: number;
          description: string;
          quantity: number;
          unit_price_cents: number;
          amount_cents: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          invoice_id: string;
          workspace_id: string;
          position?: number;
          description: string;
          quantity: number;
          unit_price_cents: number;
        };
        Update: {
          position?: number;
          description?: string;
          quantity?: number;
          unit_price_cents?: number;
        };
        Relationships: [
          {
            foreignKeyName: "invoice_items_invoice_id_workspace_id_fkey";
            columns: ["invoice_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "workspace_id"];
          },
        ];
      };
      invoice_attachments: {
        Row: {
          id: string;
          invoice_id: string;
          workspace_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          size_bytes: number;
          uploaded_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          invoice_id: string;
          workspace_id: string;
          storage_path: string;
          file_name: string;
          content_type: string;
          size_bytes: number;
          uploaded_by?: string | null;
        };
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: "invoice_attachments_invoice_id_workspace_id_fkey";
            columns: ["invoice_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "workspace_id"];
          },
        ];
      };
      payments: {
        Row: {
          id: string;
          workspace_id: string;
          invoice_id: string;
          provider: string;
          stripe_checkout_session_id: string | null;
          stripe_payment_intent_id: string | null;
          amount_cents: number;
          currency: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "payments_invoice_id_workspace_id_fkey";
            columns: ["invoice_id", "workspace_id"];
            isOneToOne: false;
            referencedRelation: "invoices";
            referencedColumns: ["id", "workspace_id"];
          },
          {
            foreignKeyName: "payments_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      activity_log: {
        Row: {
          id: number;
          workspace_id: string;
          actor_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          summary: string;
          metadata: Json;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "activity_log_workspace_id_fkey";
            columns: ["workspace_id"];
            isOneToOne: false;
            referencedRelation: "workspaces";
            referencedColumns: ["id"];
          },
        ];
      };
      stripe_events: {
        Row: { id: string; type: string; received_at: string };
        Insert: { id: string; type: string; received_at?: string };
        Update: never;
        Relationships: [];
      };
      rate_limits: {
        Row: { key: string; window_start: string; count: number };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      create_workspace: { Args: { p_name: string }; Returns: string };
      get_invitation: {
        Args: { p_token: string };
        Returns: {
          workspace_id: string;
          workspace_name: string;
          email: string;
          role: WorkspaceRole;
          expired: boolean;
          accepted: boolean;
        }[];
      };
      accept_invitation: { Args: { p_token: string }; Returns: string };
      save_invoice: {
        Args: {
          p_workspace_id: string;
          p_invoice_id: string | null;
          p_client_id: string;
          p_currency: string;
          p_issue_date: string;
          p_due_date: string;
          p_notes: string | null;
          p_tax_rate: number;
          p_discount_type: DiscountType;
          p_discount_value: number;
          p_items: Json;
        };
        Returns: string;
      };
      search_invoices: {
        Args: {
          p_workspace_id: string;
          p_query?: string | null;
          p_status?: InvoiceStatus | null;
          p_client_id?: string | null;
          p_limit?: number;
          p_offset?: number;
        };
        Returns: {
          id: string;
          number: string;
          status: InvoiceStatus;
          currency: string;
          issue_date: string;
          due_date: string;
          subtotal_cents: number;
          tax_cents: number;
          discount_cents: number;
          total_cents: number;
          amount_paid_cents: number;
          client_id: string;
          client_name: string;
          client_email: string | null;
          created_at: string;
          paid_at: string | null;
          total_count: number;
        }[];
      };
      workspace_dashboard: { Args: { p_workspace_id: string }; Returns: Json };
      workspace_revenue_report: {
        Args: { p_workspace_id: string };
        Returns: {
          currency: string;
          invoice_count: number;
          paid_count: number;
          total_invoiced_cents: number;
          total_paid_cents: number;
        }[];
      };
      revenue_benchmark: { Args: { p_workspace_id: string; p_currency: string }; Returns: Json };
      join_workspace: { Args: { p_token: string; p_workspace_id: string }; Returns: string };
      apply_stripe_payment: {
        Args: {
          p_event_id: string;
          p_event_type: string;
          p_checkout_session_id: string;
          p_payment_intent_id: string | null;
          p_invoice_id: string;
          p_amount_cents: number;
          p_currency: string;
        };
        Returns: string;
      };
      mark_overdue_invoices: { Args: Record<string, never>; Returns: { invoice_id: string; workspace_id: string }[] };
      check_rate_limit: { Args: { p_key: string; p_limit: number; p_window_seconds: number }; Returns: boolean };
      purge_rate_limits: { Args: Record<string, never>; Returns: undefined };
      is_platform_admin: { Args: Record<string, never>; Returns: boolean };
      admin_workspace_overview: {
        Args: { p_limit?: number };
        Returns: {
          id: string;
          name: string;
          default_currency: string;
          created_at: string;
          member_count: number;
          invoice_count: number;
          paid_count: number;
        }[];
      };
    };
    Enums: {
      workspace_role: WorkspaceRole;
      invoice_status: InvoiceStatus;
      discount_type: DiscountType;
    };
    CompositeTypes: { [_ in never]: never };
  };
};

type PublicSchema = Database["public"];
export type Tables<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];

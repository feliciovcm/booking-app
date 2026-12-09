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
    PostgrestVersion: "14.18"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      availability_snapshot: {
        Row: {
          date: string
          fetched_at: string
          location_id: string
          times: Json
          treatment_id: string
        }
        ComputedFields: never
        Insert: {
          date: string
          fetched_at?: string
          location_id: string
          times?: Json
          treatment_id: string
        }
        Update: {
          date?: string
          fetched_at?: string
          location_id?: string
          times?: Json
          treatment_id?: string
        }
        Relationships: []
      }
      bookings: {
        Row: {
          analytics_anonymous_id: string | null
          created_at: string
          email: string
          id: string
          idempotency_key: string
          location_id: string
          provider: string
          provider_booking_id: string | null
          provider_session_id: string | null
          slot_start: string
          status: string
          treatment_id: string
          updated_at: string
          user_id: string | null
          vendor_updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          analytics_anonymous_id?: string | null
          created_at?: string
          email: string
          id?: string
          idempotency_key: string
          location_id: string
          provider: string
          provider_booking_id?: string | null
          provider_session_id?: string | null
          slot_start: string
          status?: string
          treatment_id: string
          updated_at?: string
          user_id?: string | null
          vendor_updated_at?: string | null
        }
        Update: {
          analytics_anonymous_id?: string | null
          created_at?: string
          email?: string
          id?: string
          idempotency_key?: string
          location_id?: string
          provider?: string
          provider_booking_id?: string | null
          provider_session_id?: string | null
          slot_start?: string
          status?: string
          treatment_id?: string
          updated_at?: string
          user_id?: string | null
          vendor_updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bookings_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bookings_treatment_id_fkey"
            columns: ["treatment_id"]
            isOneToOne: false
            referencedRelation: "treatments"
            referencedColumns: ["id"]
          },
        ]
      }
      consult_requests: {
        Row: {
          created_at: string
          email: string | null
          full_name: string
          id: string
          message: string | null
          phone: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          message?: string | null
          phone: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          message?: string | null
          phone?: string
        }
        Relationships: []
      }
      location_provider_mappings: {
        Row: {
          location_id: string
          provider: string
          provider_location_id: string
        }
        ComputedFields: never
        Insert: {
          location_id: string
          provider: string
          provider_location_id: string
        }
        Update: {
          location_id?: string
          provider?: string
          provider_location_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "location_provider_mappings_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: true
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          active: boolean
          address: string
          id: string
          name: string
          slug: string
          sort_order: number
          timezone: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address: string
          id?: string
          name: string
          slug: string
          sort_order?: number
          timezone: string
        }
        Update: {
          active?: boolean
          address?: string
          id?: string
          name?: string
          slug?: string
          sort_order?: number
          timezone?: string
        }
        Relationships: []
      }
      service_provider_mappings: {
        Row: {
          provider: string
          provider_service_id: string
          treatment_id: string
        }
        ComputedFields: never
        Insert: {
          provider: string
          provider_service_id: string
          treatment_id: string
        }
        Update: {
          provider?: string
          provider_service_id?: string
          treatment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_provider_mappings_treatment_id_fkey"
            columns: ["treatment_id"]
            isOneToOne: false
            referencedRelation: "treatments"
            referencedColumns: ["id"]
          },
        ]
      }
      treatments: {
        Row: {
          active: boolean
          description: string
          id: string
          name: string
          price_cents: number
          session_count: number
          slug: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          description?: string
          id?: string
          name: string
          price_cents: number
          session_count?: number
          slug: string
          sort_order?: number
        }
        Update: {
          active?: boolean
          description?: string
          id?: string
          name?: string
          price_cents?: number
          session_count?: number
          slug?: string
          sort_order?: number
        }
        Relationships: []
      }
      webhook_events: {
        Row: {
          attempts: number
          event_id: string
          last_error: string | null
          payload: NonNullable<Json>
          processed_at: string | null
          provider: string
          received_at: string
          type: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          event_id: string
          last_error?: string | null
          payload: NonNullable<Json>
          processed_at?: string | null
          provider: string
          received_at?: string
          type: string
        }
        Update: {
          attempts?: number
          event_id?: string
          last_error?: string | null
          payload?: NonNullable<Json>
          processed_at?: string | null
          provider?: string
          received_at?: string
          type?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      record_webhook_attempt: {
        Args: { p_error?: string; p_event_id: string; p_provider: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const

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
      _bkp_attendance_days_20261104: {
        Row: {
          absence_name: string | null
          balance_minutes: number | null
          employee_id: string | null
          end_time: string | null
          id: string | null
          imported_at: string | null
          on_date: string | null
          overtime_adj_minutes: number | null
          remarks: string | null
          scheduled_minutes: number | null
          source: string | null
          start_time: string | null
          worked_minutes: number | null
        }
        ComputedFields: never
        Insert: {
          absence_name?: string | null
          balance_minutes?: number | null
          employee_id?: string | null
          end_time?: string | null
          id?: string | null
          imported_at?: string | null
          on_date?: string | null
          overtime_adj_minutes?: number | null
          remarks?: string | null
          scheduled_minutes?: number | null
          source?: string | null
          start_time?: string | null
          worked_minutes?: number | null
        }
        Update: {
          absence_name?: string | null
          balance_minutes?: number | null
          employee_id?: string | null
          end_time?: string | null
          id?: string | null
          imported_at?: string | null
          on_date?: string | null
          overtime_adj_minutes?: number | null
          remarks?: string | null
          scheduled_minutes?: number | null
          source?: string | null
          start_time?: string | null
          worked_minutes?: number | null
        }
        Relationships: []
      }
      _bkp_gel_20261104: {
        Row: {
          action: string
          old: Json | null
          row_id: string
          saved_at: string
          tbl: string
        }
        ComputedFields: never
        Insert: {
          action: string
          old?: Json | null
          row_id: string
          saved_at?: string
          tbl: string
        }
        Update: {
          action?: string
          old?: Json | null
          row_id?: string
          saved_at?: string
          tbl?: string
        }
        Relationships: []
      }
      _bkp_gel_machine_20261030: {
        Row: {
          action: string
          old: NonNullable<Json>
          row_id: string
          saved_at: string
          tbl: string
        }
        ComputedFields: never
        Insert: {
          action: string
          old: NonNullable<Json>
          row_id: string
          saved_at?: string
          tbl: string
        }
        Update: {
          action?: string
          old?: NonNullable<Json>
          row_id?: string
          saved_at?: string
          tbl?: string
        }
        Relationships: []
      }
      _bkp_gel_machine_20261101: {
        Row: {
          action: string
          old: NonNullable<Json>
          row_id: string
          saved_at: string
          tbl: string
        }
        ComputedFields: never
        Insert: {
          action: string
          old: NonNullable<Json>
          row_id: string
          saved_at?: string
          tbl: string
        }
        Update: {
          action?: string
          old?: NonNullable<Json>
          row_id?: string
          saved_at?: string
          tbl?: string
        }
        Relationships: []
      }
      _bkp_gel_machines_20261104: {
        Row: {
          category: Database["public"]["Enums"]["machine_category"] | null
          code: string | null
          created_at: string | null
          current_line: string | null
          current_location: string | null
          external_id: string | null
          fixed_line: string | null
          health_score: number | null
          id: string | null
          last_maintenance_date: string | null
          line: string | null
          line_id: string | null
          machine_type: string | null
          name: string | null
          saved_at: string | null
          sector: string | null
          side: string | null
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["machine_category"] | null
          code?: string | null
          created_at?: string | null
          current_line?: string | null
          current_location?: string | null
          external_id?: string | null
          fixed_line?: string | null
          health_score?: number | null
          id?: string | null
          last_maintenance_date?: string | null
          line?: string | null
          line_id?: string | null
          machine_type?: string | null
          name?: string | null
          saved_at?: string | null
          sector?: string | null
          side?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          category?: Database["public"]["Enums"]["machine_category"] | null
          code?: string | null
          created_at?: string | null
          current_line?: string | null
          current_location?: string | null
          external_id?: string | null
          fixed_line?: string | null
          health_score?: number | null
          id?: string | null
          last_maintenance_date?: string | null
          line?: string | null
          line_id?: string | null
          machine_type?: string | null
          name?: string | null
          saved_at?: string | null
          sector?: string | null
          side?: string | null
          status?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      _rls_snapshot: {
        Row: {
          linhas: number | null
          momento: string
          tabela: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          linhas?: number | null
          momento: string
          tabela: string
          user_id: string
        }
        Update: {
          linhas?: number | null
          momento?: string
          tabela?: string
          user_id?: string
        }
        Relationships: []
      }
      admin_pin_attempts: {
        Row: {
          created_at: string
          failures: number
          last_attempt: string
          locked_until: string | null
          lockout_step: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failures?: number
          last_attempt?: string
          locked_until?: string | null
          lockout_step?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          failures?: number
          last_attempt?: string
          locked_until?: string | null
          lockout_step?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_usage_limits: {
        Row: {
          bucket: string
          count: number
          user_id: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          bucket: string
          count?: number
          user_id: string
          window_start?: string
        }
        Update: {
          bucket?: string
          count?: number
          user_id?: string
          window_start?: string
        }
        Relationships: []
      }
      announcement_reads: {
        Row: {
          acknowledged_at: string | null
          announcement_id: string
          read_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          announcement_id: string
          read_at?: string
          user_id: string
        }
        Update: {
          acknowledged_at?: string | null
          announcement_id?: string
          read_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "announcement_reads_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
        ]
      }
      announcements: {
        Row: {
          audience_department: string | null
          audience_shift_group: string | null
          body: string
          category: string
          created_by: string
          expires_at: string | null
          id: string
          image_path: string | null
          published_at: string
          requires_ack: boolean
          title: string
          urgent: boolean
          withdrawn_at: string | null
          withdrawn_by: string | null
        }
        ComputedFields: never
        Insert: {
          audience_department?: string | null
          audience_shift_group?: string | null
          body?: string
          category?: string
          created_by: string
          expires_at?: string | null
          id?: string
          image_path?: string | null
          published_at?: string
          requires_ack?: boolean
          title: string
          urgent?: boolean
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Update: {
          audience_department?: string | null
          audience_shift_group?: string | null
          body?: string
          category?: string
          created_by?: string
          expires_at?: string | null
          id?: string
          image_path?: string | null
          published_at?: string
          requires_ack?: boolean
          title?: string
          urgent?: boolean
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Relationships: []
      }
      app_owner: {
        Row: {
          created_at: string
          created_by: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          user_id?: string
        }
        Relationships: []
      }
      attendance_days: {
        Row: {
          absence_name: string | null
          balance_minutes: number | null
          employee_id: string
          end_time: string | null
          id: string
          imported_at: string | null
          on_date: string
          overtime_adj_minutes: number | null
          remarks: string | null
          scheduled_minutes: number | null
          source: string | null
          start_time: string | null
          worked_minutes: number | null
        }
        ComputedFields: never
        Insert: {
          absence_name?: string | null
          balance_minutes?: number | null
          employee_id: string
          end_time?: string | null
          id?: string
          imported_at?: string | null
          on_date: string
          overtime_adj_minutes?: number | null
          remarks?: string | null
          scheduled_minutes?: number | null
          source?: string | null
          start_time?: string | null
          worked_minutes?: number | null
        }
        Update: {
          absence_name?: string | null
          balance_minutes?: number | null
          employee_id?: string
          end_time?: string | null
          id?: string
          imported_at?: string | null
          on_date?: string
          overtime_adj_minutes?: number | null
          remarks?: string | null
          scheduled_minutes?: number | null
          source?: string | null
          start_time?: string | null
          worked_minutes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_days_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          entity_id: string | null
          entity_type: string
          id: string
          ip_address: string | null
          user_id: string | null
          user_name: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type: string
          id?: string
          ip_address?: string | null
          user_id?: string | null
          user_name: string
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          entity_id?: string | null
          entity_type?: string
          id?: string
          ip_address?: string | null
          user_id?: string | null
          user_name?: string
        }
        Relationships: []
      }
      audits: {
        Row: {
          area: string | null
          attachments: string[]
          audit_no: string | null
          audit_type: string
          auditee_name: string | null
          auditee_signature: string | null
          auditee_signed_at: string | null
          auditor_name: string | null
          auditor_signature: string | null
          auditor_signed_at: string | null
          created_at: string
          created_by: string | null
          id: string
          items: NonNullable<Json>
          performed_date: string | null
          planned_date: string | null
          result: string | null
          score: number | null
          status: string
          summary: string | null
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          area?: string | null
          attachments?: string[]
          audit_no?: string | null
          audit_type?: string
          auditee_name?: string | null
          auditee_signature?: string | null
          auditee_signed_at?: string | null
          auditor_name?: string | null
          auditor_signature?: string | null
          auditor_signed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          items?: NonNullable<Json>
          performed_date?: string | null
          planned_date?: string | null
          result?: string | null
          score?: number | null
          status?: string
          summary?: string | null
          title?: string | null
          updated_at?: string
        }
        Update: {
          area?: string | null
          attachments?: string[]
          audit_no?: string | null
          audit_type?: string
          auditee_name?: string | null
          auditee_signature?: string | null
          auditee_signed_at?: string | null
          auditor_name?: string | null
          auditor_signature?: string | null
          auditor_signed_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          items?: NonNullable<Json>
          performed_date?: string | null
          planned_date?: string | null
          result?: string | null
          score?: number | null
          status?: string
          summary?: string | null
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      batch_dispatch: {
        Row: {
          batch_code: string
          created_at: string
          created_by: string | null
          customer_name: string
          dispatch_date: string | null
          id: string
          notes: string | null
          quantity: number | null
          reference: string | null
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          batch_code: string
          created_at?: string
          created_by?: string | null
          customer_name: string
          dispatch_date?: string | null
          id?: string
          notes?: string | null
          quantity?: number | null
          reference?: string | null
          unit?: string | null
        }
        Update: {
          batch_code?: string
          created_at?: string
          created_by?: string | null
          customer_name?: string
          dispatch_date?: string | null
          id?: string
          notes?: string | null
          quantity?: number | null
          reference?: string | null
          unit?: string | null
        }
        Relationships: []
      }
      batch_material_usage: {
        Row: {
          batch_code: string
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          quantity_used: number | null
          raw_material_lot_id: string
          unit: string | null
        }
        ComputedFields: never
        Insert: {
          batch_code: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          quantity_used?: number | null
          raw_material_lot_id: string
          unit?: string | null
        }
        Update: {
          batch_code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          quantity_used?: number | null
          raw_material_lot_id?: string
          unit?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "batch_material_usage_raw_material_lot_id_fkey"
            columns: ["raw_material_lot_id"]
            isOneToOne: false
            referencedRelation: "raw_material_lots"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_attachments: {
        Row: {
          content_type: string
          created_at: string
          direct_message_id: string | null
          file_name: string
          group_message_id: string | null
          id: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
        }
        ComputedFields: never
        Insert: {
          content_type: string
          created_at?: string
          direct_message_id?: string | null
          file_name: string
          group_message_id?: string | null
          id?: string
          size_bytes: number
          storage_path: string
          uploaded_by: string
        }
        Update: {
          content_type?: string
          created_at?: string
          direct_message_id?: string | null
          file_name?: string
          group_message_id?: string | null
          id?: string
          size_bytes?: number
          storage_path?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_attachments_direct_message_id_fkey"
            columns: ["direct_message_id"]
            isOneToOne: false
            referencedRelation: "direct_messages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_attachments_group_message_id_fkey"
            columns: ["group_message_id"]
            isOneToOne: false
            referencedRelation: "chat_group_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_group_events: {
        Row: {
          action: string
          actor_id: string | null
          at: string
          detail: Json | null
          group_id: string
          id: string
          target_user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          at?: string
          detail?: Json | null
          group_id: string
          id?: string
          target_user_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          at?: string
          detail?: Json | null
          group_id?: string
          id?: string
          target_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_group_events_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "chat_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_group_members: {
        Row: {
          added_by: string | null
          group_id: string
          joined_at: string
          last_read_at: string | null
          left_at: string | null
          removed_by: string | null
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          group_id: string
          joined_at?: string
          last_read_at?: string | null
          left_at?: string | null
          removed_by?: string | null
          role?: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          group_id?: string
          joined_at?: string
          last_read_at?: string | null
          left_at?: string | null
          removed_by?: string | null
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "chat_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_group_messages: {
        Row: {
          body: string
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          group_id: string
          id: string
          reply_to_id: string | null
          sender_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          group_id: string
          id?: string
          reply_to_id?: string | null
          sender_id: string
        }
        Update: {
          body?: string
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          group_id?: string
          id?: string
          reply_to_id?: string | null
          sender_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_group_messages_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "chat_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_group_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "chat_group_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_groups: {
        Row: {
          avatar_path: string | null
          created_at: string
          created_by: string
          department: string
          description: string | null
          id: string
          kind: string
          name: string
          team: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_path?: string | null
          created_at?: string
          created_by: string
          department: string
          description?: string | null
          id?: string
          kind: string
          name: string
          team?: string | null
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          created_by?: string
          department?: string
          description?: string | null
          id?: string
          kind?: string
          name?: string
          team?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      checklist_responses: {
        Row: {
          checklist_id: string
          completed: boolean
          completed_at: string | null
          completed_by: string | null
          created_at: string
          id: string
          work_order_id: string
        }
        ComputedFields: never
        Insert: {
          checklist_id: string
          completed?: boolean
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          work_order_id: string
        }
        Update: {
          checklist_id?: string
          completed?: boolean
          completed_at?: string | null
          completed_by?: string | null
          created_at?: string
          id?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklist_responses_checklist_id_fkey"
            columns: ["checklist_id"]
            isOneToOne: false
            referencedRelation: "checklists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_responses_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "engineers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "checklist_responses_completed_by_fkey"
            columns: ["completed_by"]
            isOneToOne: false
            referencedRelation: "engineers_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      checklists: {
        Row: {
          created_at: string
          description: string
          id: string
          is_required: boolean
          problem_description_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          is_required?: boolean
          problem_description_id: string
          type?: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          is_required?: boolean
          problem_description_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "checklists_problem_description_id_fkey"
            columns: ["problem_description_id"]
            isOneToOne: false
            referencedRelation: "problem_descriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      communication_availability: {
        Row: {
          preference: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          preference?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          preference?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      communication_connection_leases: {
        Row: {
          auth_session_id: string
          expires_at: string
          tab_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_session_id: string
          expires_at: string
          tab_id: string
          user_id: string
        }
        Update: {
          auth_session_id?: string
          expires_at?: string
          tab_id?: string
          user_id?: string
        }
        Relationships: []
      }
      communication_presence_changes: {
        Row: {
          revision: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          revision?: string
          user_id: string
        }
        Update: {
          revision?: string
          user_id?: string
        }
        Relationships: []
      }
      daily_allocations: {
        Row: {
          area_id: string | null
          arrived_late_at: string | null
          arrived_late_reason: string | null
          created_at: string | null
          employee_id: string
          half_day: boolean | null
          holiday_portion: number | null
          id: string
          is_leader: boolean
          left_early_at: string | null
          left_early_reason: string | null
          note: string | null
          on_date: string
          overtime_request_id: string | null
          sheet_name: string | null
          sheet_start_time: string | null
          sheet_tag: string | null
          shift: string
          status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          area_id?: string | null
          arrived_late_at?: string | null
          arrived_late_reason?: string | null
          created_at?: string | null
          employee_id: string
          half_day?: boolean | null
          holiday_portion?: number | null
          id?: string
          is_leader?: boolean
          left_early_at?: string | null
          left_early_reason?: string | null
          note?: string | null
          on_date: string
          overtime_request_id?: string | null
          sheet_name?: string | null
          sheet_start_time?: string | null
          sheet_tag?: string | null
          shift: string
          status?: string
          updated_at?: string | null
        }
        Update: {
          area_id?: string | null
          arrived_late_at?: string | null
          arrived_late_reason?: string | null
          created_at?: string | null
          employee_id?: string
          half_day?: boolean | null
          holiday_portion?: number | null
          id?: string
          is_leader?: boolean
          left_early_at?: string | null
          left_early_reason?: string | null
          note?: string | null
          on_date?: string
          overtime_request_id?: string | null
          sheet_name?: string | null
          sheet_start_time?: string | null
          sheet_tag?: string | null
          shift?: string
          status?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "daily_allocations_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "headcount_areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_allocations_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_allocations_overtime_request_id_fkey"
            columns: ["overtime_request_id"]
            isOneToOne: false
            referencedRelation: "overtime_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          active: boolean
          budget: number
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          budget?: number
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          budget?: number
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      device_lines: {
        Row: {
          created_at: string
          device_id: string
          id: string
          line_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id: string
          id?: string
          line_id: string
        }
        Update: {
          created_at?: string
          device_id?: string
          id?: string
          line_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "device_lines_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "device_lines_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      devices: {
        Row: {
          created_at: string
          device_token: string
          id: string
          label: string | null
          last_seen_at: string | null
          line_id: string | null
          paired_at: string | null
          paired_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_token: string
          id?: string
          label?: string | null
          last_seen_at?: string | null
          line_id?: string | null
          paired_at?: string | null
          paired_by?: string | null
        }
        Update: {
          created_at?: string
          device_token?: string
          id?: string
          label?: string | null
          last_seen_at?: string | null
          line_id?: string | null
          paired_at?: string | null
          paired_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "devices_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      direct_messages: {
        Row: {
          audio_url: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          id: string
          image_url: string | null
          message: string
          read_at: string | null
          recipient_id: string
          sender_id: string
          sender_name: string
        }
        ComputedFields: never
        Insert: {
          audio_url?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          image_url?: string | null
          message?: string
          read_at?: string | null
          recipient_id: string
          sender_id: string
          sender_name: string
        }
        Update: {
          audio_url?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          id?: string
          image_url?: string | null
          message?: string
          read_at?: string | null
          recipient_id?: string
          sender_id?: string
          sender_name?: string
        }
        Relationships: []
      }
      downtime: {
        Row: {
          category: string
          created_at: string
          ended_at: string | null
          id: string
          line: string
          machine: string | null
          notes: string | null
          reason: string
          reported_by: string | null
          started_at: string
          work_order_id: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          ended_at?: string | null
          id?: string
          line: string
          machine?: string | null
          notes?: string | null
          reason: string
          reported_by?: string | null
          started_at?: string
          work_order_id?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          ended_at?: string | null
          id?: string
          line?: string
          machine?: string | null
          notes?: string | null
          reason?: string
          reported_by?: string | null
          started_at?: string
          work_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "downtime_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "downtime_reported_by_fkey"
            columns: ["reported_by"]
            isOneToOne: false
            referencedRelation: "profiles_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "downtime_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "downtime_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      downtime_corrections: {
        Row: {
          corrected_at: string
          corrected_by: string | null
          corrected_by_name: string
          downtime_event_id: string
          id: string
          new_duration_minutes: number | null
          new_resumed_at: string | null
          new_stopped_at: string
          prev_duration_minutes: number | null
          prev_resumed_at: string | null
          prev_stopped_at: string
          reason: string
          work_order_id: string
        }
        ComputedFields: never
        Insert: {
          corrected_at?: string
          corrected_by?: string | null
          corrected_by_name: string
          downtime_event_id: string
          id?: string
          new_duration_minutes?: number | null
          new_resumed_at?: string | null
          new_stopped_at: string
          prev_duration_minutes?: number | null
          prev_resumed_at?: string | null
          prev_stopped_at: string
          reason: string
          work_order_id: string
        }
        Update: {
          corrected_at?: string
          corrected_by?: string | null
          corrected_by_name?: string
          downtime_event_id?: string
          id?: string
          new_duration_minutes?: number | null
          new_resumed_at?: string | null
          new_stopped_at?: string
          prev_duration_minutes?: number | null
          prev_resumed_at?: string | null
          prev_stopped_at?: string
          reason?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "downtime_corrections_downtime_event_id_fkey"
            columns: ["downtime_event_id"]
            isOneToOne: false
            referencedRelation: "downtime_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "downtime_corrections_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "downtime_corrections_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      downtime_events: {
        Row: {
          created_at: string
          duration_minutes: number | null
          episode_number: number
          id: string
          is_recurrence: boolean
          resumed_at: string | null
          resumed_by: string | null
          resumed_by_name: string | null
          resumed_note: string | null
          stopped_at: string
          stopped_by: string | null
          stopped_by_name: string | null
          stopped_reason: string | null
          work_order_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_minutes?: never
          episode_number?: number
          id?: string
          is_recurrence?: boolean
          resumed_at?: string | null
          resumed_by?: string | null
          resumed_by_name?: string | null
          resumed_note?: string | null
          stopped_at: string
          stopped_by?: string | null
          stopped_by_name?: string | null
          stopped_reason?: string | null
          work_order_id: string
        }
        Update: {
          created_at?: string
          duration_minutes?: never
          episode_number?: number
          id?: string
          is_recurrence?: boolean
          resumed_at?: string | null
          resumed_by?: string | null
          resumed_by_name?: string | null
          resumed_note?: string | null
          stopped_at?: string
          stopped_by?: string | null
          stopped_by_name?: string | null
          stopped_reason?: string | null
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "downtime_events_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "downtime_events_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_attendance: {
        Row: {
          created_at: string
          employee_id: string
          headcount_area_id: string | null
          id: string
          note: string | null
          on_date: string
          recorded_by: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          headcount_area_id?: string | null
          id?: string
          note?: string | null
          on_date: string
          recorded_by?: string | null
          status: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          headcount_area_id?: string | null
          id?: string
          note?: string | null
          on_date?: string
          recorded_by?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_attendance_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_attendance_headcount_area_id_fkey"
            columns: ["headcount_area_id"]
            isOneToOne: false
            referencedRelation: "headcount_areas"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_movements: {
        Row: {
          employee_id: string
          from_department: string | null
          from_line: string | null
          id: string
          moved_at: string
          moved_by: string | null
          reason: string | null
          to_department: string | null
          to_line: string | null
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          from_department?: string | null
          from_line?: string | null
          id?: string
          moved_at?: string
          moved_by?: string | null
          reason?: string | null
          to_department?: string | null
          to_line?: string | null
        }
        Update: {
          employee_id?: string
          from_department?: string | null
          from_line?: string | null
          id?: string
          moved_at?: string
          moved_by?: string | null
          reason?: string | null
          to_department?: string | null
          to_line?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_movements_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_record_history: {
        Row: {
          after_values: NonNullable<Json>
          before_values: NonNullable<Json>
          changed_at: string
          changed_by: string | null
          employee_id: string
          id: string
        }
        ComputedFields: never
        Insert: {
          after_values: NonNullable<Json>
          before_values: NonNullable<Json>
          changed_at?: string
          changed_by?: string | null
          employee_id: string
          id?: string
        }
        Update: {
          after_values?: NonNullable<Json>
          before_values?: NonNullable<Json>
          changed_at?: string
          changed_by?: string | null
          employee_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_record_history_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_shift_history: {
        Row: {
          changed_by: string | null
          created_at: string
          effective_from: string
          employee_id: string
          id: string
          note: string | null
          shift_group: string | null
          shift_pattern_id: string | null
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          effective_from: string
          employee_id: string
          id?: string
          note?: string | null
          shift_group?: string | null
          shift_pattern_id?: string | null
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          effective_from?: string
          employee_id?: string
          id?: string
          note?: string | null
          shift_group?: string | null
          shift_pattern_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_shift_history_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_shift_history_shift_pattern_id_fkey"
            columns: ["shift_pattern_id"]
            isOneToOne: false
            referencedRelation: "shift_patterns"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_supervisors: {
        Row: {
          employee_id: string
          position: number
          supervisor_id: string
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          position?: number
          supervisor_id: string
        }
        Update: {
          employee_id?: string
          position?: number
          supervisor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_supervisors_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_supervisors_supervisor_id_fkey"
            columns: ["supervisor_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_fobs: {
        Row: { active: boolean; created_at: string; created_by: string | null; employee_id: string; fob_number: string; id: string }
        Insert: { active?: boolean; created_at?: string; created_by?: string | null; employee_id: string; fob_number: string; id?: string }
        Update: { active?: boolean; created_at?: string; created_by?: string | null; employee_id?: string; fob_number?: string; id?: string }
        Relationships: []
      }
      break_compliance_occurrences: {
        Row: {
          break_end_id: string | null; break_start_id: string; decided_at: string | null; decided_by: string | null; dedupe_key: string
          detected_at: string; effective_end: string; employee_id: string; id: string; justification: string | null; kind: string
          latest: Json; original: Json; overtime_request_id: string | null; shift_end: string; shift_start: string; status: string
          updated_at: string; work_date: string
        }
        Insert: { [k: string]: never }
        Update: { [k: string]: never }
        Relationships: []
      }
      break_registration_corrections: {
        Row: {
          break_start_id: string; corrected_value: string; created_at: string; created_by: string | null; employee_id: string
          field: string; id: string; justification: string; occurrence_id: string; original_value: string | null
        }
        Insert: { [k: string]: never }
        Update: { [k: string]: never }
        Relationships: []
      }
      break_compliance_runs: {
        Row: {
          alerts: number | null; auto_approved: number | null; errors: Json; finished_at: string | null; found: number | null
          id: number; skipped: boolean; started_at: string
        }
        Insert: { [k: string]: never }
        Update: { [k: string]: never }
        Relationships: []
      }
      break_compliance_audit: {
        Row: {
          action: string; actor: string | null; at: string; details: Json; employee_id: string | null; from_status: string | null
          id: string; justification: string | null; occurrence_id: string | null; to_status: string | null
        }
        Insert: { [k: string]: never }
        Update: { [k: string]: never }
        Relationships: []
      }
      punch_settings: {
        Row: { id: boolean; long_shift_break_min: number; long_shift_from_hours: number; short_shift_break_min: number; updated_at: string; updated_by: string | null; near_shift_end_min: number; recurring_threshold: number; recurring_period_days: number; clock_punches_enabled: boolean; auto_review_enabled: boolean; auto_review_grace_min: number; break_reviewers: string[] }
        Insert: { id?: boolean; long_shift_break_min?: number; long_shift_from_hours?: number; short_shift_break_min?: number; updated_at?: string; updated_by?: string | null; near_shift_end_min?: number; recurring_threshold?: number; recurring_period_days?: number; clock_punches_enabled?: boolean; auto_review_enabled?: boolean; auto_review_grace_min?: number; break_reviewers?: string[] }
        Update: { id?: boolean; long_shift_break_min?: number; long_shift_from_hours?: number; short_shift_break_min?: number; updated_at?: string; updated_by?: string | null; near_shift_end_min?: number; recurring_threshold?: number; recurring_period_days?: number; clock_punches_enabled?: boolean; auto_review_enabled?: boolean; auto_review_grace_min?: number; break_reviewers?: string[] }
        Relationships: []
      }
      time_punches: {
        Row: { created_by: string | null; device: string | null; employee_id: string; fob_number: string | null; id: string; kind: string; note: string | null; punched_at: string; source: string }
        Insert: { created_by?: string | null; device?: string | null; employee_id: string; fob_number?: string | null; id?: string; kind: string; note?: string | null; punched_at?: string; source?: string }
        Update: { created_by?: string | null; device?: string | null; employee_id?: string; fob_number?: string | null; id?: string; kind?: string; note?: string | null; punched_at?: string; source?: string }
        Relationships: []
      }
      employees: {
        Row: {
          active: boolean
          created_at: string
          current_line_id: string | null
          department: string | null
          email: string | null
          employee_ref: string | null
          employment_type: string
          full_name: string
          headcount_area_id: string | null
          id: string
          left_on: string | null
          manager_id: string | null
          notes: string | null
          position: string | null
          sheet_aliases: string | null
          shift_group: string | null
          shift_pattern_id: string | null
          source: string
          started_on: string | null
          timemoto_user_id: string | null
          timemoto_username: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          current_line_id?: string | null
          department?: string | null
          email?: string | null
          employee_ref?: string | null
          employment_type?: string
          full_name: string
          headcount_area_id?: string | null
          id?: string
          left_on?: string | null
          manager_id?: string | null
          notes?: string | null
          position?: string | null
          sheet_aliases?: string | null
          shift_group?: string | null
          shift_pattern_id?: string | null
          source?: string
          started_on?: string | null
          timemoto_user_id?: string | null
          timemoto_username?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          current_line_id?: string | null
          department?: string | null
          email?: string | null
          employee_ref?: string | null
          employment_type?: string
          full_name?: string
          headcount_area_id?: string | null
          id?: string
          left_on?: string | null
          manager_id?: string | null
          notes?: string | null
          position?: string | null
          sheet_aliases?: string | null
          shift_group?: string | null
          shift_pattern_id?: string | null
          source?: string
          started_on?: string | null
          timemoto_user_id?: string | null
          timemoto_username?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_current_line_id_fkey"
            columns: ["current_line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_headcount_area_id_fkey"
            columns: ["headcount_area_id"]
            isOneToOne: false
            referencedRelation: "headcount_areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_shift_pattern_id_fkey"
            columns: ["shift_pattern_id"]
            isOneToOne: false
            referencedRelation: "shift_patterns"
            referencedColumns: ["id"]
          },
        ]
      }
      engineer_pin_attempts: {
        Row: {
          created_at: string
          failures: number
          last_attempt: string
          locked_until: string | null
          lockout_step: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failures?: number
          last_attempt?: string
          locked_until?: string | null
          lockout_step?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          failures?: number
          last_attempt?: string
          locked_until?: string | null
          lockout_step?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      engineer_scores: {
        Row: {
          engineer_id: string
          id: string
          score: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          engineer_id: string
          id?: string
          score?: number
          updated_at?: string
        }
        Update: {
          engineer_id?: string
          id?: string
          score?: number
          updated_at?: string
        }
        Relationships: []
      }
      engineers: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          labor_rate: number
          name: string
          pin_hash: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          labor_rate?: number
          name: string
          pin_hash: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          labor_rate?: number
          name?: string
          pin_hash?: string
        }
        Relationships: []
      }
      finance_close_comments: {
        Row: {
          comment: string
          created_at: string
          employee_id: string
          id: string
          period_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          comment?: string
          created_at?: string
          employee_id: string
          id?: string
          period_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          comment?: string
          created_at?: string
          employee_id?: string
          id?: string
          period_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "finance_close_comments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_close_comments_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "workforce_payroll_periods"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_close_comments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_close_comments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "profiles_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      headcount_area_hidden: {
        Row: {
          area_id: string
          hidden_at: string
          hidden_by: string | null
          shift: string
        }
        ComputedFields: never
        Insert: {
          area_id: string
          hidden_at?: string
          hidden_by?: string | null
          shift: string
        }
        Update: {
          area_id?: string
          hidden_at?: string
          hidden_by?: string | null
          shift?: string
        }
        Relationships: [
          {
            foreignKeyName: "headcount_area_hidden_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "headcount_areas"
            referencedColumns: ["id"]
          },
        ]
      }
      headcount_areas: {
        Row: {
          active: boolean
          created_at: string
          department: string | null
          id: string
          kind: string
          line_id: string | null
          name: string
          section: string
          sheet_group: string | null
          sheet_label: string | null
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          department?: string | null
          id?: string
          kind: string
          line_id?: string | null
          name: string
          section?: string
          sheet_group?: string | null
          sheet_label?: string | null
          sort_order?: number
        }
        Update: {
          active?: boolean
          created_at?: string
          department?: string | null
          id?: string
          kind?: string
          line_id?: string | null
          name?: string
          section?: string
          sheet_group?: string | null
          sheet_label?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "headcount_areas_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      headcount_matrix: {
        Row: {
          area_id: string | null
          created_at: string
          employee_id: string
          id: string
          kind: string
          saved_by: string | null
          saved_from: string | null
          shift: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          area_id?: string | null
          created_at?: string
          employee_id: string
          id?: string
          kind?: string
          saved_by?: string | null
          saved_from?: string | null
          shift: string
          updated_at?: string
        }
        Update: {
          area_id?: string | null
          created_at?: string
          employee_id?: string
          id?: string
          kind?: string
          saved_by?: string | null
          saved_from?: string | null
          shift?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "headcount_matrix_area_id_fkey"
            columns: ["area_id"]
            isOneToOne: false
            referencedRelation: "headcount_areas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "headcount_matrix_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      identity_link_attempts: {
        Row: {
          fails: number
          last_fail: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          fails?: number
          last_fail?: string | null
          user_id: string
        }
        Update: {
          fails?: number
          last_fail?: string | null
          user_id?: string
        }
        Relationships: []
      }
      intouch_exclusion_map: {
        Row: {
          active: boolean
          activity: string
          stop_code_name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          activity: string
          stop_code_name: string
        }
        Update: {
          active?: boolean
          activity?: string
          stop_code_name?: string
        }
        Relationships: []
      }
      intouch_machine_map: {
        Row: {
          active: boolean
          created_at: string
          id: string | null
          intouch_machine_id: string
          intouch_machine_name: string | null
          last_downtime_code: string | null
          last_seen_at: string | null
          last_status: number | null
          line_id: string | null
          live_job_checked_at: string | null
          live_job_code: string | null
          live_job_name: string | null
          live_job_qty: number | null
          live_job_seen_at: string | null
          live_job_state: string | null
          machine_name: string | null
          prod_dt_code: string | null
          prod_dt_started_at: string | null
          stop_since_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string | null
          intouch_machine_id: string
          intouch_machine_name?: string | null
          last_downtime_code?: string | null
          last_seen_at?: string | null
          last_status?: number | null
          line_id?: string | null
          live_job_checked_at?: string | null
          live_job_code?: string | null
          live_job_name?: string | null
          live_job_qty?: number | null
          live_job_seen_at?: string | null
          live_job_state?: string | null
          machine_name?: string | null
          prod_dt_code?: string | null
          prod_dt_started_at?: string | null
          stop_since_at?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string | null
          intouch_machine_id?: string
          intouch_machine_name?: string | null
          last_downtime_code?: string | null
          last_seen_at?: string | null
          last_status?: number | null
          line_id?: string | null
          live_job_checked_at?: string | null
          live_job_code?: string | null
          live_job_name?: string | null
          live_job_qty?: number | null
          live_job_seen_at?: string | null
          live_job_state?: string | null
          machine_name?: string | null
          prod_dt_code?: string | null
          prod_dt_started_at?: string | null
          stop_since_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "intouch_machine_map_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      intouch_quota_status: {
        Row: {
          blocked_until: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blocked_until?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          blocked_until?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      intouch_status_log: {
        Row: {
          changed_at: string
          id: number
          line: string | null
          machine: string
          reading_at: string | null
          status: number | null
          stop_code: string | null
          stop_label: string | null
        }
        ComputedFields: never
        Insert: {
          changed_at?: string
          id?: number
          line?: string | null
          machine: string
          reading_at?: string | null
          status?: number | null
          stop_code?: string | null
          stop_label?: string | null
        }
        Update: {
          changed_at?: string
          id?: number
          line?: string | null
          machine?: string
          reading_at?: string | null
          status?: number | null
          stop_code?: string | null
          stop_label?: string | null
        }
        Relationships: []
      }
      intouch_stop_code_catalog: {
        Row: {
          active: boolean
          code_id: number
          name: string
          parent_id: number | null
          planned: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code_id: number
          name: string
          parent_id?: number | null
          planned?: boolean
          updated_at?: string
        }
        Update: {
          active?: boolean
          code_id?: number
          name?: string
          parent_id?: number | null
          planned?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "intouch_stop_code_catalog_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "intouch_stop_code_catalog"
            referencedColumns: ["code_id"]
          },
        ]
      }
      intouch_stop_code_map: {
        Row: {
          active: boolean
          category: string | null
          code: string | null
          created_at: string
          default_priority: string
          description: string | null
          id: string
          label: string
          line_hint: string | null
          priority: string | null
          raises_warehouse_wo: boolean
          requires_wo: boolean
          stop_code: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string | null
          code?: string | null
          created_at?: string
          default_priority?: string
          description?: string | null
          id?: string
          label: string
          line_hint?: string | null
          priority?: string | null
          raises_warehouse_wo?: boolean
          requires_wo?: boolean
          stop_code: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: string | null
          code?: string | null
          created_at?: string
          default_priority?: string
          description?: string | null
          id?: string
          label?: string
          line_hint?: string | null
          priority?: string | null
          raises_warehouse_wo?: boolean
          requires_wo?: boolean
          stop_code?: string
          updated_at?: string
        }
        Relationships: []
      }
      intouch_sync_runs: {
        Row: {
          created_at: string
          details: NonNullable<Json>
          error_message: string | null
          finished_at: string | null
          function_name: string
          id: string
          started_at: string
          status: string
          trigger_source: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: NonNullable<Json>
          error_message?: string | null
          finished_at?: string | null
          function_name: string
          id?: string
          started_at?: string
          status: string
          trigger_source?: string | null
        }
        Update: {
          created_at?: string
          details?: NonNullable<Json>
          error_message?: string | null
          finished_at?: string | null
          function_name?: string
          id?: string
          started_at?: string
          status?: string
          trigger_source?: string | null
        }
        Relationships: []
      }
      intouch_webhook_logs: {
        Row: {
          created_at: string
          created_wo_id: string | null
          error_message: string | null
          headers: Json | null
          id: string
          parsed_ok: boolean
          payload: Json | null
          received_at: string
          source_ip: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_wo_id?: string | null
          error_message?: string | null
          headers?: Json | null
          id?: string
          parsed_ok?: boolean
          payload?: Json | null
          received_at?: string
          source_ip?: string | null
        }
        Update: {
          created_at?: string
          created_wo_id?: string | null
          error_message?: string | null
          headers?: Json | null
          id?: string
          parsed_ok?: boolean
          payload?: Json | null
          received_at?: string
          source_ip?: string | null
        }
        Relationships: []
      }
      itouch_cycle_times: {
        Row: {
          cavities: number | null
          cycle_seconds: number | null
          id: string
          imported_at: string
          imported_by: string | null
          machine: string
          sku: string
          source: string
        }
        ComputedFields: never
        Insert: {
          cavities?: number | null
          cycle_seconds?: number | null
          id?: string
          imported_at?: string
          imported_by?: string | null
          machine: string
          sku: string
          source: string
        }
        Update: {
          cavities?: number | null
          cycle_seconds?: number | null
          id?: string
          imported_at?: string
          imported_by?: string | null
          machine?: string
          sku?: string
          source?: string
        }
        Relationships: []
      }
      leader_line_assignment: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          leader_id: string
          line_id: string
          valid_from: string
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          leader_id: string
          line_id: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          leader_id?: string
          line_id?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "leader_line_assignment_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leader_line_assignment_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      leader_pins: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          line: string | null
          line_leader_id: string | null
          lines: string[]
          name: string
          pin_hash: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          line?: string | null
          line_leader_id?: string | null
          lines?: string[]
          name: string
          pin_hash: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          line?: string | null
          line_leader_id?: string | null
          lines?: string[]
          name?: string
          pin_hash?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leader_pins_line_leader_id_fkey"
            columns: ["line_leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
        ]
      }
      leader_score_weights: {
        Row: {
          documentation_pct: number
          id: boolean
          production_pct: number
          quality_pct: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          documentation_pct?: number
          id?: boolean
          production_pct?: number
          quality_pct?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          documentation_pct?: number
          id?: boolean
          production_pct?: number
          quality_pct?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      leader_scorecard_threshold: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          note: string | null
          pillar: string
          valid_from: string
          valid_to: string | null
          value: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          note?: string | null
          pillar: string
          valid_from: string
          valid_to?: string | null
          value: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          note?: string | null
          pillar?: string
          valid_from?: string
          valid_to?: string | null
          value?: number
        }
        Relationships: []
      }
      leader_weekly_scorecard: {
        Row: {
          actual_volume: number | null
          approved_at: string | null
          approved_by: string | null
          capa_due_date: string | null
          capa_owner: string | null
          capa_status:
            | Database["public"]["Enums"]["scorecard_capa_status"]
            | null
          ccp_check_status:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          corrective_action: string | null
          created_at: string
          created_by: string | null
          downtime_reason:
            | Database["public"]["Enums"]["scorecard_downtime_reason"]
            | null
          effectiveness_verified_by: string | null
          effectiveness_verified_on: string | null
          first_aid_cases: number | null
          hs_training_compliance_pct: number | null
          id: string
          leader_attendance_pct: number | null
          leader_id: string
          leader_lateness_incidents: number | null
          leader_punctuality_pct: number | null
          line_id: string | null
          lost_time_injuries: number | null
          month_start: string | null
          near_misses_reported: number | null
          overdue_hs_actions: number | null
          planned_volume: number | null
          ppe_compliance_pct: number | null
          quarter_start: string | null
          reportable_accidents: number | null
          root_cause: string | null
          safety_observations_done: number | null
          starter_check_status:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          submitted_at: string | null
          submitted_by: string | null
          team_attendance_pct: number | null
          team_lateness_incidents: number | null
          team_punctuality_pct: number | null
          toolbox_talks_done: number | null
          unplanned_downtime_minutes: number | null
          updated_at: string
          updated_by: string | null
          volume_source:
            | Database["public"]["Enums"]["scorecard_volume_source"]
            | null
          volume_weight_check_status:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          week_ending: string
        }
        ComputedFields: never
        Insert: {
          actual_volume?: number | null
          approved_at?: string | null
          approved_by?: string | null
          capa_due_date?: string | null
          capa_owner?: string | null
          capa_status?:
            | Database["public"]["Enums"]["scorecard_capa_status"]
            | null
          ccp_check_status?:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          corrective_action?: string | null
          created_at?: string
          created_by?: string | null
          downtime_reason?:
            | Database["public"]["Enums"]["scorecard_downtime_reason"]
            | null
          effectiveness_verified_by?: string | null
          effectiveness_verified_on?: string | null
          first_aid_cases?: number | null
          hs_training_compliance_pct?: number | null
          id?: string
          leader_attendance_pct?: number | null
          leader_id: string
          leader_lateness_incidents?: number | null
          leader_punctuality_pct?: number | null
          line_id?: string | null
          lost_time_injuries?: number | null
          month_start?: never
          near_misses_reported?: number | null
          overdue_hs_actions?: number | null
          planned_volume?: number | null
          ppe_compliance_pct?: number | null
          quarter_start?: never
          reportable_accidents?: number | null
          root_cause?: string | null
          safety_observations_done?: number | null
          starter_check_status?:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          submitted_at?: string | null
          submitted_by?: string | null
          team_attendance_pct?: number | null
          team_lateness_incidents?: number | null
          team_punctuality_pct?: number | null
          toolbox_talks_done?: number | null
          unplanned_downtime_minutes?: number | null
          updated_at?: string
          updated_by?: string | null
          volume_source?:
            | Database["public"]["Enums"]["scorecard_volume_source"]
            | null
          volume_weight_check_status?:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          week_ending: string
        }
        Update: {
          actual_volume?: number | null
          approved_at?: string | null
          approved_by?: string | null
          capa_due_date?: string | null
          capa_owner?: string | null
          capa_status?:
            | Database["public"]["Enums"]["scorecard_capa_status"]
            | null
          ccp_check_status?:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          corrective_action?: string | null
          created_at?: string
          created_by?: string | null
          downtime_reason?:
            | Database["public"]["Enums"]["scorecard_downtime_reason"]
            | null
          effectiveness_verified_by?: string | null
          effectiveness_verified_on?: string | null
          first_aid_cases?: number | null
          hs_training_compliance_pct?: number | null
          id?: string
          leader_attendance_pct?: number | null
          leader_id?: string
          leader_lateness_incidents?: number | null
          leader_punctuality_pct?: number | null
          line_id?: string | null
          lost_time_injuries?: number | null
          month_start?: never
          near_misses_reported?: number | null
          overdue_hs_actions?: number | null
          planned_volume?: number | null
          ppe_compliance_pct?: number | null
          quarter_start?: never
          reportable_accidents?: number | null
          root_cause?: string | null
          safety_observations_done?: number | null
          starter_check_status?:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          submitted_at?: string | null
          submitted_by?: string | null
          team_attendance_pct?: number | null
          team_lateness_incidents?: number | null
          team_punctuality_pct?: number | null
          toolbox_talks_done?: number | null
          unplanned_downtime_minutes?: number | null
          updated_at?: string
          updated_by?: string | null
          volume_source?:
            | Database["public"]["Enums"]["scorecard_volume_source"]
            | null
          volume_weight_check_status?:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          week_ending?: string
        }
        Relationships: [
          {
            foreignKeyName: "leader_weekly_scorecard_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leader_weekly_scorecard_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_requests: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          employee_id: string
          end_date: string
          id: string
          kind: string
          note: string | null
          requested_by: string | null
          start_date: string
          status: string
          working_days: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          employee_id: string
          end_date: string
          id?: string
          kind?: string
          note?: string | null
          requested_by?: string | null
          start_date: string
          status?: string
          working_days?: number | null
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          employee_id?: string
          end_date?: string
          id?: string
          kind?: string
          note?: string | null
          requested_by?: string | null
          start_date?: string
          status?: string
          working_days?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "leave_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      line_chat_messages: {
        Row: {
          created_at: string
          id: string
          line_id: string
          message: string
          user_id: string
          user_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          line_id: string
          message: string
          user_id: string
          user_name: string
        }
        Update: {
          created_at?: string
          id?: string
          line_id?: string
          message?: string
          user_id?: string
          user_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_chat_messages_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      line_leaders: {
        Row: {
          active: boolean
          created_at: string
          employee_id: string | null
          id: string
          line: string | null
          name: string
          shift: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          employee_id?: string | null
          id?: string
          line?: string | null
          name: string
          shift: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          employee_id?: string | null
          id?: string
          line?: string | null
          name?: string
          shift?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_leaders_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      line_problem_descriptions: {
        Row: {
          created_at: string
          id: string
          line_id: string
          problem_description_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          line_id: string
          problem_description_id: string
        }
        Update: {
          created_at?: string
          id?: string
          line_id?: string
          problem_description_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "line_problem_descriptions_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "line_problem_descriptions_problem_description_id_fkey"
            columns: ["problem_description_id"]
            isOneToOne: false
            referencedRelation: "problem_descriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      line_production_baselines: {
        Row: {
          active_days: number
          created_at: string
          daily_avg_units: number
          daily_max_units: number
          daily_p75_units: number
          daily_p90_units: number
          data_period: string | null
          id: string
          line_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active_days: number
          created_at?: string
          daily_avg_units: number
          daily_max_units: number
          daily_p75_units: number
          daily_p90_units: number
          data_period?: string | null
          id?: string
          line_name: string
          updated_at?: string
        }
        Update: {
          active_days?: number
          created_at?: string
          daily_avg_units?: number
          daily_max_units?: number
          daily_p75_units?: number
          daily_p90_units?: number
          data_period?: string | null
          id?: string
          line_name?: string
          updated_at?: string
        }
        Relationships: []
      }
      lines: {
        Row: {
          active: boolean
          created_at: string
          display_order: number
          has_sides: boolean
          id: string
          is_warehouse: boolean
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          display_order?: number
          has_sides?: boolean
          id?: string
          is_warehouse?: boolean
          name: string
          updated_at?: string | null
        }
        Update: {
          active?: boolean
          created_at?: string
          display_order?: number
          has_sides?: boolean
          id?: string
          is_warehouse?: boolean
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      login_branding: {
        Row: {
          mode: string
          updated_at: string
          updated_by: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          mode: string
          updated_at?: string
          updated_by?: string | null
          url: string
        }
        Update: {
          mode?: string
          updated_at?: string
          updated_by?: string | null
          url?: string
        }
        Relationships: []
      }
      machine_assignments: {
        Row: {
          assigned_from: string
          assigned_line: string
          assigned_until: string | null
          id: string
          machine_id: string
          moved_by: string | null
          notes: string | null
        }
        ComputedFields: never
        Insert: {
          assigned_from?: string
          assigned_line: string
          assigned_until?: string | null
          id?: string
          machine_id: string
          moved_by?: string | null
          notes?: string | null
        }
        Update: {
          assigned_from?: string
          assigned_line?: string
          assigned_until?: string | null
          id?: string
          machine_id?: string
          moved_by?: string | null
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "machine_assignments_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_events: {
        Row: {
          action_taken: string | null
          created_at: string
          engineer_id: string | null
          engineer_name: string | null
          event_type: string
          id: string
          machine_id: string | null
          part_used: string | null
          problem_description: string | null
          work_order_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_taken?: string | null
          created_at?: string
          engineer_id?: string | null
          engineer_name?: string | null
          event_type?: string
          id?: string
          machine_id?: string | null
          part_used?: string | null
          problem_description?: string | null
          work_order_id?: string | null
        }
        Update: {
          action_taken?: string | null
          created_at?: string
          engineer_id?: string | null
          engineer_name?: string | null
          event_type?: string
          id?: string
          machine_id?: string | null
          part_used?: string | null
          problem_description?: string | null
          work_order_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "machine_events_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      machine_location_log: {
        Row: {
          created_at: string
          from_location: string
          id: string
          machine_id: string
          moved_by: string | null
          to_location: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          from_location?: string
          id?: string
          machine_id: string
          moved_by?: string | null
          to_location: string
        }
        Update: {
          created_at?: string
          from_location?: string
          id?: string
          machine_id?: string
          moved_by?: string | null
          to_location?: string
        }
        Relationships: [
          {
            foreignKeyName: "machine_location_log_machine_id_fkey"
            columns: ["machine_id"]
            isOneToOne: false
            referencedRelation: "machines"
            referencedColumns: ["id"]
          },
        ]
      }
      machines: {
        Row: {
          category: Database["public"]["Enums"]["machine_category"] | null
          code: string | null
          created_at: string
          current_line: string | null
          current_location: string
          external_id: string | null
          fixed_line: string | null
          health_score: number
          id: string
          last_maintenance_date: string | null
          line: string | null
          line_id: string | null
          machine_type: string
          name: string
          sector: string | null
          side: string
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category?: Database["public"]["Enums"]["machine_category"] | null
          code?: string | null
          created_at?: string
          current_line?: string | null
          current_location?: string
          external_id?: string | null
          fixed_line?: string | null
          health_score?: number
          id?: string
          last_maintenance_date?: string | null
          line?: string | null
          line_id?: string | null
          machine_type?: string
          name: string
          sector?: string | null
          side?: string
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          category?: Database["public"]["Enums"]["machine_category"] | null
          code?: string | null
          created_at?: string
          current_line?: string | null
          current_location?: string
          external_id?: string | null
          fixed_line?: string | null
          health_score?: number
          id?: string
          last_maintenance_date?: string | null
          line?: string | null
          line_id?: string | null
          machine_type?: string
          name?: string
          sector?: string | null
          side?: string
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "machines_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      materials: {
        Row: {
          active: boolean
          ap_code: string | null
          barcode: string | null
          country: string | null
          created_at: string
          created_by: string | null
          description: string | null
          flavour: string | null
          id: string
          material_type: string
          pack_type: string | null
          size: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          ap_code?: string | null
          barcode?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          flavour?: string | null
          id?: string
          material_type?: string
          pack_type?: string | null
          size?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          ap_code?: string | null
          barcode?: string | null
          country?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          flavour?: string | null
          id?: string
          material_type?: string
          pack_type?: string | null
          size?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      mobile_assets: {
        Row: {
          active: boolean
          asset_number: number
          asset_type: Database["public"]["Enums"]["mobile_asset_type"]
          created_at: string
          current_line_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          asset_number: number
          asset_type: Database["public"]["Enums"]["mobile_asset_type"]
          created_at?: string
          current_line_id?: string | null
          id?: string
        }
        Update: {
          active?: boolean
          asset_number?: number
          asset_type?: Database["public"]["Enums"]["mobile_asset_type"]
          created_at?: string
          current_line_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mobile_assets_current_line_id_fkey"
            columns: ["current_line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          action_url: string | null
          announcement_id: string | null
          body: string
          created_at: string
          id: string
          kind: string | null
          overtime_request_id: string | null
          priority: string
          read_at: string | null
          title: string
          user_id: string
          wo_id: string | null
        }
        ComputedFields: never
        Insert: {
          action_url?: string | null
          announcement_id?: string | null
          body?: string
          created_at?: string
          id?: string
          kind?: string | null
          overtime_request_id?: string | null
          priority?: string
          read_at?: string | null
          title: string
          user_id: string
          wo_id?: string | null
        }
        Update: {
          action_url?: string | null
          announcement_id?: string | null
          body?: string
          created_at?: string
          id?: string
          kind?: string | null
          overtime_request_id?: string | null
          priority?: string
          read_at?: string | null
          title?: string
          user_id?: string
          wo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notifications_announcement_id_fkey"
            columns: ["announcement_id"]
            isOneToOne: false
            referencedRelation: "announcements"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_overtime_request_id_fkey"
            columns: ["overtime_request_id"]
            isOneToOne: false
            referencedRelation: "overtime_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_chat_admins: {
        Row: {
          day: boolean
          fri: boolean
          mon: boolean
          night: boolean
          sat: boolean
          sun: boolean
          thu: boolean
          tue: boolean
          updated_at: string
          user_id: string
          wed: boolean
        }
        ComputedFields: never
        Insert: {
          day?: boolean
          fri?: boolean
          mon?: boolean
          night?: boolean
          sat?: boolean
          sun?: boolean
          thu?: boolean
          tue?: boolean
          updated_at?: string
          user_id: string
          wed?: boolean
        }
        Update: {
          day?: boolean
          fri?: boolean
          mon?: boolean
          night?: boolean
          sat?: boolean
          sun?: boolean
          thu?: boolean
          tue?: boolean
          updated_at?: string
          user_id?: string
          wed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "operator_chat_admins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "operator_chat_admins_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles_safe"
            referencedColumns: ["id"]
          },
        ]
      }
      operator_line_accounts: {
        Row: {
          active: boolean | null
          created_at: string
          created_by: string | null
          email: string
          favicon_url: string | null
          id: string
          label: string
          line_ids: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          created_at?: string
          created_by?: string | null
          email: string
          favicon_url?: string | null
          id?: string
          label: string
          line_ids?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean | null
          created_at?: string
          created_by?: string | null
          email?: string
          favicon_url?: string | null
          id?: string
          label?: string
          line_ids?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      overtime_audit: {
        Row: {
          actor_id: string | null
          actor_kind: string
          actor_name: string | null
          actor_role: string | null
          employee_id: string | null
          employee_name: string | null
          ends_at: string | null
          event_type: string
          id: number
          new_value: Json | null
          note: string | null
          occurred_at: string
          old_value: Json | null
          on_date: string | null
          request_id: string | null
          response_id: string | null
          shift: string | null
          source: string
          starts_at: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          actor_kind: string
          actor_name?: string | null
          actor_role?: string | null
          employee_id?: string | null
          employee_name?: string | null
          ends_at?: string | null
          event_type: string
          id?: never
          new_value?: Json | null
          note?: string | null
          occurred_at?: string
          old_value?: Json | null
          on_date?: string | null
          request_id?: string | null
          response_id?: string | null
          shift?: string | null
          source: string
          starts_at?: string | null
        }
        Update: {
          actor_id?: string | null
          actor_kind?: string
          actor_name?: string | null
          actor_role?: string | null
          employee_id?: string | null
          employee_name?: string | null
          ends_at?: string | null
          event_type?: string
          id?: never
          new_value?: Json | null
          note?: string | null
          occurred_at?: string
          old_value?: Json | null
          on_date?: string | null
          request_id?: string | null
          response_id?: string | null
          shift?: string | null
          source?: string
          starts_at?: string | null
        }
        Relationships: []
      }
      overtime_booking_notices: {
        Row: {
          attempts: number
          created_at: string
          due_at: string
          employee_id: string
          id: string
          kind: string
          last_attempt_at: string | null
          last_error: string | null
          net_request_id: number | null
          next_attempt_at: string | null
          notification_id: string | null
          reason: string | null
          request_id: string
          response_id: string
          sent_at: string | null
          shift_starts: string
          status: string
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          due_at: string
          employee_id: string
          id?: string
          kind: string
          last_attempt_at?: string | null
          last_error?: string | null
          net_request_id?: number | null
          next_attempt_at?: string | null
          notification_id?: string | null
          reason?: string | null
          request_id: string
          response_id: string
          sent_at?: string | null
          shift_starts: string
          status: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          due_at?: string
          employee_id?: string
          id?: string
          kind?: string
          last_attempt_at?: string | null
          last_error?: string | null
          net_request_id?: number | null
          next_attempt_at?: string | null
          notification_id?: string | null
          reason?: string | null
          request_id?: string
          response_id?: string
          sent_at?: string | null
          shift_starts?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "overtime_booking_notices_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_booking_notices_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_booking_notices_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "overtime_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_booking_notices_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: false
            referencedRelation: "overtime_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_entries: {
        Row: {
          created_at: string
          employee_id: string
          hours: number
          id: string
          imported_at: string | null
          note: string | null
          period_id: string
          recorded_by: string | null
          source: string
          source_note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          hours: number
          id?: string
          imported_at?: string | null
          note?: string | null
          period_id: string
          recorded_by?: string | null
          source?: string
          source_note?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          employee_id?: string
          hours?: number
          id?: string
          imported_at?: string | null
          note?: string | null
          period_id?: string
          recorded_by?: string | null
          source?: string
          source_note?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "overtime_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_entries_period_id_fkey"
            columns: ["period_id"]
            isOneToOne: false
            referencedRelation: "workforce_payroll_periods"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_outcomes: {
        Row: {
          note: string | null
          outcome: string
          recorded_at: string
          recorded_by: string
          response_id: string
        }
        ComputedFields: never
        Insert: {
          note?: string | null
          outcome: string
          recorded_at?: string
          recorded_by: string
          response_id: string
        }
        Update: {
          note?: string | null
          outcome?: string
          recorded_at?: string
          recorded_by?: string
          response_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "overtime_outcomes_response_id_fkey"
            columns: ["response_id"]
            isOneToOne: true
            referencedRelation: "overtime_responses"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_requests: {
        Row: {
          closed_at: string | null
          created_at: string
          created_by: string
          department: string | null
          ends_at: string
          headcount: number | null
          id: string
          note: string | null
          on_date: string
          shift_group: string | null
          starts_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          created_at?: string
          created_by: string
          department?: string | null
          ends_at: string
          headcount?: number | null
          id?: string
          note?: string | null
          on_date: string
          shift_group?: string | null
          starts_at: string
          status?: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          created_by?: string
          department?: string | null
          ends_at?: string
          headcount?: number | null
          id?: string
          note?: string | null
          on_date?: string
          shift_group?: string | null
          starts_at?: string
          status?: string
        }
        Relationships: []
      }
      overtime_responses: {
        Row: {
          answer: string
          answered_at: string
          answered_for_date: string | null
          answered_for_ends_at: string | null
          answered_for_starts_at: string | null
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          employee_id: string
          id: string
          request_id: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          answered_at?: string
          answered_for_date?: string | null
          answered_for_ends_at?: string | null
          answered_for_starts_at?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          employee_id: string
          id?: string
          request_id: string
        }
        Update: {
          answer?: string
          answered_at?: string
          answered_for_date?: string | null
          answered_for_ends_at?: string | null
          answered_for_starts_at?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decision?: string | null
          employee_id?: string
          id?: string
          request_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "overtime_responses_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "overtime_responses_request_id_fkey"
            columns: ["request_id"]
            isOneToOne: false
            referencedRelation: "overtime_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      overtime_rules: {
        Row: {
          id: boolean
          late_cancel_blocks: boolean
          late_cancel_hours: number
          min_rest_hours: number
          no_show_block_days: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          late_cancel_blocks?: boolean
          late_cancel_hours?: number
          min_rest_hours?: number
          no_show_block_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: boolean
          late_cancel_blocks?: boolean
          late_cancel_hours?: number
          min_rest_hours?: number
          no_show_block_days?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      packaging_bom: {
        Row: {
          component: string
          created_at: string
          created_by: string | null
          id: string
          material_id: string | null
          packaging_type: string
          required_qty: number
          sequence: number | null
          sku: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          component: string
          created_at?: string
          created_by?: string | null
          id?: string
          material_id?: string | null
          packaging_type: string
          required_qty?: number
          sequence?: number | null
          sku: string
          updated_at?: string
        }
        Update: {
          component?: string
          created_at?: string
          created_by?: string | null
          id?: string
          material_id?: string | null
          packaging_type?: string
          required_qty?: number
          sequence?: number | null
          sku?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "packaging_bom_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
        ]
      }
      parts_used: {
        Row: {
          created_at: string
          engineer_id: string
          engineer_name: string
          id: string
          product_id: string
          quantity: number
          work_order_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          engineer_id: string
          engineer_name?: string
          id?: string
          product_id: string
          quantity: number
          work_order_id: string
        }
        Update: {
          created_at?: string
          engineer_id?: string
          engineer_name?: string
          id?: string
          product_id?: string
          quantity?: number
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "parts_used_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_used_engineer_id_fkey"
            columns: ["engineer_id"]
            isOneToOne: false
            referencedRelation: "profiles_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_used_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_used_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parts_used_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      pin_attempts: {
        Row: {
          created_at: string
          failures: number
          id: string
          last_attempt: string
          locked_until: string | null
          lockout_step: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failures?: number
          id?: string
          last_attempt?: string
          locked_until?: string | null
          lockout_step?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          failures?: number
          id?: string
          last_attempt?: string
          locked_until?: string | null
          lockout_step?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      pm_executions: {
        Row: {
          checklist_state: NonNullable<Json>
          created_at: string
          done_at: string
          done_by: string | null
          done_by_name: string | null
          id: string
          notes: string | null
          schedule_id: string
        }
        ComputedFields: never
        Insert: {
          checklist_state?: NonNullable<Json>
          created_at?: string
          done_at?: string
          done_by?: string | null
          done_by_name?: string | null
          id?: string
          notes?: string | null
          schedule_id: string
        }
        Update: {
          checklist_state?: NonNullable<Json>
          created_at?: string
          done_at?: string
          done_by?: string | null
          done_by_name?: string | null
          id?: string
          notes?: string | null
          schedule_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pm_executions_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "pm_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      pm_schedules: {
        Row: {
          active: boolean
          assigned_engineer_id: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          interval_days: number
          last_done_at: string | null
          machine: string
          machine_id: string | null
          machine_name: string | null
          next_due_at: string | null
          priority: string
          tasks: Json | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          assigned_engineer_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          interval_days: number
          last_done_at?: string | null
          machine: string
          machine_id?: string | null
          machine_name?: string | null
          next_due_at?: string | null
          priority?: string
          tasks?: Json | null
          title: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          assigned_engineer_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          interval_days?: number
          last_done_at?: string | null
          machine?: string
          machine_id?: string | null
          machine_name?: string | null
          next_due_at?: string | null
          priority?: string
          tasks?: Json | null
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      pm_tasks: {
        Row: {
          created_at: string
          id: string
          required: boolean
          schedule_id: string
          sort_order: number
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          required?: boolean
          schedule_id: string
          sort_order?: number
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          required?: boolean
          schedule_id?: string
          sort_order?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "pm_tasks_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "pm_schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      prediction_log: {
        Row: {
          actual_qty: number | null
          applied_target: number | null
          base_target: number
          carryover_adj: number
          created_at: string
          created_by: string | null
          entry_date: string
          error_pct: number | null
          id: string
          line: string
          mtbf_adj: number
          notes: NonNullable<Json>
          predicted_target: number
          resolved: boolean
          resolved_at: string | null
          shift: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_qty?: number | null
          applied_target?: number | null
          base_target?: number
          carryover_adj?: number
          created_at?: string
          created_by?: string | null
          entry_date: string
          error_pct?: number | null
          id?: string
          line: string
          mtbf_adj?: number
          notes?: NonNullable<Json>
          predicted_target?: number
          resolved?: boolean
          resolved_at?: string | null
          shift: string
          updated_at?: string
        }
        Update: {
          actual_qty?: number | null
          applied_target?: number | null
          base_target?: number
          carryover_adj?: number
          created_at?: string
          created_by?: string | null
          entry_date?: string
          error_pct?: number | null
          id?: string
          line?: string
          mtbf_adj?: number
          notes?: NonNullable<Json>
          predicted_target?: number
          resolved?: boolean
          resolved_at?: string | null
          shift?: string
          updated_at?: string
        }
        Relationships: []
      }
      problem_descriptions: {
        Row: {
          active: boolean | null
          category: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          planned: boolean
          severity: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          planned?: boolean
          severity?: string | null
        }
        Update: {
          active?: boolean | null
          category?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          planned?: boolean
          severity?: string | null
        }
        Relationships: []
      }
      product_categories: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      production_blender_entries: {
        Row: {
          blender_label: string | null
          blender_number: number
          created_at: string
          entered_by: string | null
          finished_at: string | null
          id: string
          production_item_id: string
          quantity: number
          session_id: string
          started_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          blender_label?: string | null
          blender_number: number
          created_at?: string
          entered_by?: string | null
          finished_at?: string | null
          id?: string
          production_item_id: string
          quantity?: number
          session_id: string
          started_at?: string | null
          updated_at?: string
        }
        Update: {
          blender_label?: string | null
          blender_number?: number
          created_at?: string
          entered_by?: string | null
          finished_at?: string | null
          id?: string
          production_item_id?: string
          quantity?: number
          session_id?: string
          started_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_blender_entries_production_item_id_fkey"
            columns: ["production_item_id"]
            isOneToOne: false
            referencedRelation: "production_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_blender_entries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "production_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      production_downtimes: {
        Row: {
          category: string
          created_at: string
          created_by: string | null
          downtime_date: string | null
          duration_minutes: number
          ended_at: string | null
          id: string
          leader_name: string | null
          line: string
          machine: string | null
          notes: string | null
          occurred_date: string
          reason: string | null
          shift: string
          source: string | null
          started_at: string | null
          updated_at: string
          work_order_id: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          created_by?: string | null
          downtime_date?: string | null
          duration_minutes: number
          ended_at?: string | null
          id?: string
          leader_name?: string | null
          line: string
          machine?: string | null
          notes?: string | null
          occurred_date?: string
          reason?: string | null
          shift: string
          source?: string | null
          started_at?: string | null
          updated_at?: string
          work_order_id?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          created_by?: string | null
          downtime_date?: string | null
          duration_minutes?: number
          ended_at?: string | null
          id?: string
          leader_name?: string | null
          line?: string
          machine?: string | null
          notes?: string | null
          occurred_date?: string
          reason?: string | null
          shift?: string
          source?: string | null
          started_at?: string | null
          updated_at?: string
          work_order_id?: string | null
        }
        Relationships: []
      }
      production_items: {
        Row: {
          actual_qty: number
          batch_code: string | null
          blender_ref: string | null
          created_at: string
          destination: string | null
          display_order: number
          expiry_month: string | null
          finished_at: string | null
          id: string
          intouch_qty: number | null
          manufacture_month: string | null
          not_for_eu: boolean
          notes: string | null
          planned_qty: number
          scrap_qty: number | null
          session_id: string
          sku_code_text: string | null
          sku_id: string | null
          started_at: string | null
          target_manual_at: string | null
          target_manual_by: string | null
          target_qty: number | null
          tickets_unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          actual_qty?: number
          batch_code?: string | null
          blender_ref?: string | null
          created_at?: string
          destination?: string | null
          display_order?: number
          expiry_month?: string | null
          finished_at?: string | null
          id?: string
          intouch_qty?: number | null
          manufacture_month?: string | null
          not_for_eu?: boolean
          notes?: string | null
          planned_qty?: number
          scrap_qty?: number | null
          session_id: string
          sku_code_text?: string | null
          sku_id?: string | null
          started_at?: string | null
          target_manual_at?: string | null
          target_manual_by?: string | null
          target_qty?: number | null
          tickets_unit?: string | null
          updated_at?: string
        }
        Update: {
          actual_qty?: number
          batch_code?: string | null
          blender_ref?: string | null
          created_at?: string
          destination?: string | null
          display_order?: number
          expiry_month?: string | null
          finished_at?: string | null
          id?: string
          intouch_qty?: number | null
          manufacture_month?: string | null
          not_for_eu?: boolean
          notes?: string | null
          planned_qty?: number
          scrap_qty?: number | null
          session_id?: string
          sku_code_text?: string | null
          sku_id?: string | null
          started_at?: string | null
          target_manual_at?: string | null
          target_manual_by?: string | null
          target_qty?: number | null
          tickets_unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_items_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "production_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_items_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: false
            referencedRelation: "sku_products"
            referencedColumns: ["id"]
          },
        ]
      }
      production_orders: {
        Row: {
          country: string | null
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          line: string | null
          packaging_type: string | null
          pallet_qr: string | null
          planned_date: string | null
          po_number: string
          qty: number | null
          sku: string | null
          status: string
          trello_ref: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          line?: string | null
          packaging_type?: string | null
          pallet_qr?: string | null
          planned_date?: string | null
          po_number: string
          qty?: number | null
          sku?: string | null
          status?: string
          trello_ref?: string | null
          updated_at?: string
        }
        Update: {
          country?: string | null
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          line?: string | null
          packaging_type?: string | null
          pallet_qr?: string | null
          planned_date?: string | null
          po_number?: string
          qty?: number | null
          sku?: string | null
          status?: string
          trello_ref?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      production_sessions: {
        Row: {
          created_at: string
          down_time_min: number | null
          finished_at: string | null
          id: string
          intouch_good_total: number | null
          leader_id: string | null
          leader_name: string | null
          line: string
          locked: boolean
          locked_at: string | null
          locked_by: string | null
          metrics_synced_at: string | null
          notes: string | null
          oee_pct: number | null
          run_time_min: number | null
          session_date: string
          shift: string
          staff_actual: number | null
          staff_planned: number | null
          started_at: string
          started_by: string | null
          tickets: number | null
          tickets_unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          down_time_min?: number | null
          finished_at?: string | null
          id?: string
          intouch_good_total?: number | null
          leader_id?: string | null
          leader_name?: string | null
          line: string
          locked?: boolean
          locked_at?: string | null
          locked_by?: string | null
          metrics_synced_at?: string | null
          notes?: string | null
          oee_pct?: number | null
          run_time_min?: number | null
          session_date: string
          shift: string
          staff_actual?: number | null
          staff_planned?: number | null
          started_at?: string
          started_by?: string | null
          tickets?: number | null
          tickets_unit?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          down_time_min?: number | null
          finished_at?: string | null
          id?: string
          intouch_good_total?: number | null
          leader_id?: string | null
          leader_name?: string | null
          line?: string
          locked?: boolean
          locked_at?: string | null
          locked_by?: string | null
          metrics_synced_at?: string | null
          notes?: string | null
          oee_pct?: number | null
          run_time_min?: number | null
          session_date?: string
          shift?: string
          staff_actual?: number | null
          staff_planned?: number | null
          started_at?: string
          started_by?: string | null
          tickets?: number | null
          tickets_unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_sessions_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
        ]
      }
      production_targets: {
        Row: {
          created_at: string
          id: string
          line: string
          shift: string
          sku_id: string
          target_qty: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          line: string
          shift: string
          sku_id: string
          target_qty?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          line?: string
          shift?: string
          sku_id?: string
          target_qty?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "production_targets_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: false
            referencedRelation: "sku_products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          category: string
          code: string
          created_at: string
          description: string | null
          id: string
          line: string
          location: string | null
          machine: string | null
          min_stock: number
          name: string
          photo_url: string | null
          price: number
          priority: string | null
          quantity: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          code: string
          created_at?: string
          description?: string | null
          id?: string
          line?: string
          location?: string | null
          machine?: string | null
          min_stock?: number
          name: string
          photo_url?: string | null
          price?: number
          priority?: string | null
          quantity?: number
          updated_at?: string
        }
        Update: {
          category?: string
          code?: string
          created_at?: string
          description?: string | null
          id?: string
          line?: string
          location?: string | null
          machine?: string | null
          min_stock?: number
          name?: string
          photo_url?: string | null
          price?: number
          priority?: string | null
          quantity?: number
          updated_at?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          active: boolean
          avatar_path: string | null
          created_at: string
          email: string
          id: string
          labor_rate: number
          last_seen_at: string | null
          name: string
          production_line: string | null
          shift: string | null
          ui_preferences: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          avatar_path?: string | null
          created_at?: string
          email: string
          id: string
          labor_rate?: number
          last_seen_at?: string | null
          name: string
          production_line?: string | null
          shift?: string | null
          ui_preferences?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          active?: boolean
          avatar_path?: string | null
          created_at?: string
          email?: string
          id?: string
          labor_rate?: number
          last_seen_at?: string | null
          name?: string
          production_line?: string | null
          shift?: string | null
          ui_preferences?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      purchase_order_items: {
        Row: {
          created_at: string
          id: string
          product_id: string | null
          product_name: string
          purchase_order_id: string
          quantity: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          product_id?: string | null
          product_name: string
          purchase_order_id: string
          quantity: number
          unit_price?: number
        }
        Update: {
          created_at?: string
          id?: string
          product_id?: string | null
          product_name?: string
          purchase_order_id?: string
          quantity?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "purchase_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_order_items_purchase_order_id_fkey"
            columns: ["purchase_order_id"]
            isOneToOne: false
            referencedRelation: "purchase_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          notes: string | null
          received_at: string | null
          sent_at: string | null
          status: Database["public"]["Enums"]["po_status"]
          supplier_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          received_at?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["po_status"]
          supplier_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          notes?: string | null
          received_at?: string | null
          sent_at?: string | null
          status?: Database["public"]["Enums"]["po_status"]
          supplier_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          p256dh: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          p256dh: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          p256dh?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      pvs_sessions: {
        Row: {
          completed_at: string | null
          id: string
          line: string | null
          operator: string | null
          order_id: string | null
          po_number: string | null
          started_at: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          id?: string
          line?: string | null
          operator?: string | null
          order_id?: string | null
          po_number?: string | null
          started_at?: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          id?: string
          line?: string | null
          operator?: string | null
          order_id?: string | null
          po_number?: string | null
          started_at?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "pvs_sessions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "production_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      qc_inspections: {
        Row: {
          batch_code: string | null
          checks: NonNullable<Json>
          created_at: string
          created_by: string | null
          id: string
          inspected_on: string
          inspector_name: string | null
          line: string | null
          notes: string | null
          release: string
          shift: string | null
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batch_code?: string | null
          checks?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          inspected_on?: string
          inspector_name?: string | null
          line?: string | null
          notes?: string | null
          release?: string
          shift?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          batch_code?: string | null
          checks?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          id?: string
          inspected_on?: string
          inspector_name?: string | null
          line?: string | null
          notes?: string | null
          release?: string
          shift?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      quality_action_history: {
        Row: {
          action_id: string
          changed_at: string
          changed_by: string | null
          field: string
          id: string
          new_value: string | null
          old_value: string | null
        }
        ComputedFields: never
        Insert: {
          action_id: string
          changed_at?: string
          changed_by?: string | null
          field: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Update: {
          action_id?: string
          changed_at?: string
          changed_by?: string | null
          field?: string
          id?: string
          new_value?: string | null
          old_value?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quality_action_history_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: false
            referencedRelation: "quality_actions"
            referencedColumns: ["id"]
          },
        ]
      }
      quality_action_types: {
        Row: {
          active: boolean
          code: string
          created_at: string
          id: string
          label: string
          points: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          id?: string
          label: string
          points?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          id?: string
          label?: string
          points?: number
          updated_at?: string
        }
        Relationships: []
      }
      quality_actions: {
        Row: {
          action_no: string | null
          action_type_id: string | null
          assignee_name: string | null
          attachments: string[]
          batch: string | null
          classification: string | null
          classification_checks: Json | null
          classification_reasons: string[] | null
          classification_status: string
          classified_at: string | null
          closed_at: string | null
          closed_by: string | null
          created_at: string
          department: string | null
          description: string | null
          domain: Database["public"]["Enums"]["action_domain"]
          due_date: string | null
          error_type: string | null
          external_asset: string | null
          external_assignees: string[]
          external_created_at: string | null
          external_deleted_at: string | null
          external_id: string | null
          external_priority: string | null
          external_priority_id: string | null
          external_site: string | null
          external_status: string | null
          external_template: string | null
          external_updated_at: string | null
          external_url: string | null
          id: string
          labels: string[]
          last_synced_at: string | null
          leader_id: string | null
          leader_name: string | null
          line: string | null
          matched_rule_ids: string[] | null
          matched_rule_names: string[] | null
          needs_classification: boolean
          points: number | null
          points_at_creation: number | null
          points_recalculated_at: string | null
          recorded_at: string
          recorded_by: string | null
          root_cause_area: string | null
          safety_kind: Database["public"]["Enums"]["safety_kind"] | null
          scoring_version_id: number | null
          session_id: string | null
          severity: string | null
          shift: string | null
          sku: string | null
          source: string
          status: string
          title: string | null
          updated_at: string
          validated_at: string | null
          validated_by: string | null
          validation_status: string
        }
        ComputedFields: never
        Insert: {
          action_no?: string | null
          action_type_id?: string | null
          assignee_name?: string | null
          attachments?: string[]
          batch?: string | null
          classification?: string | null
          classification_checks?: Json | null
          classification_reasons?: string[] | null
          classification_status?: string
          classified_at?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          department?: string | null
          description?: string | null
          domain?: Database["public"]["Enums"]["action_domain"]
          due_date?: string | null
          error_type?: string | null
          external_asset?: string | null
          external_assignees?: string[]
          external_created_at?: string | null
          external_deleted_at?: string | null
          external_id?: string | null
          external_priority?: string | null
          external_priority_id?: string | null
          external_site?: string | null
          external_status?: string | null
          external_template?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          id?: string
          labels?: string[]
          last_synced_at?: string | null
          leader_id?: string | null
          leader_name?: string | null
          line?: string | null
          matched_rule_ids?: string[] | null
          matched_rule_names?: string[] | null
          needs_classification?: boolean
          points?: number | null
          points_at_creation?: number | null
          points_recalculated_at?: string | null
          recorded_at?: string
          recorded_by?: string | null
          root_cause_area?: string | null
          safety_kind?: Database["public"]["Enums"]["safety_kind"] | null
          scoring_version_id?: number | null
          session_id?: string | null
          severity?: string | null
          shift?: string | null
          sku?: string | null
          source?: string
          status?: string
          title?: string | null
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          validation_status?: string
        }
        Update: {
          action_no?: string | null
          action_type_id?: string | null
          assignee_name?: string | null
          attachments?: string[]
          batch?: string | null
          classification?: string | null
          classification_checks?: Json | null
          classification_reasons?: string[] | null
          classification_status?: string
          classified_at?: string | null
          closed_at?: string | null
          closed_by?: string | null
          created_at?: string
          department?: string | null
          description?: string | null
          domain?: Database["public"]["Enums"]["action_domain"]
          due_date?: string | null
          error_type?: string | null
          external_asset?: string | null
          external_assignees?: string[]
          external_created_at?: string | null
          external_deleted_at?: string | null
          external_id?: string | null
          external_priority?: string | null
          external_priority_id?: string | null
          external_site?: string | null
          external_status?: string | null
          external_template?: string | null
          external_updated_at?: string | null
          external_url?: string | null
          id?: string
          labels?: string[]
          last_synced_at?: string | null
          leader_id?: string | null
          leader_name?: string | null
          line?: string | null
          matched_rule_ids?: string[] | null
          matched_rule_names?: string[] | null
          needs_classification?: boolean
          points?: number | null
          points_at_creation?: number | null
          points_recalculated_at?: string | null
          recorded_at?: string
          recorded_by?: string | null
          root_cause_area?: string | null
          safety_kind?: Database["public"]["Enums"]["safety_kind"] | null
          scoring_version_id?: number | null
          session_id?: string | null
          severity?: string | null
          shift?: string | null
          sku?: string | null
          source?: string
          status?: string
          title?: string | null
          updated_at?: string
          validated_at?: string | null
          validated_by?: string | null
          validation_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "quality_actions_action_type_id_fkey"
            columns: ["action_type_id"]
            isOneToOne: false
            referencedRelation: "quality_action_types"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quality_actions_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quality_actions_scoring_version_id_fkey"
            columns: ["scoring_version_id"]
            isOneToOne: false
            referencedRelation: "scoring_version"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quality_actions_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "production_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      quality_capa: {
        Row: {
          action_id: string
          action_plan: string | null
          capa_no: string | null
          created_at: string
          created_by: string | null
          due_date: string | null
          effectiveness: string | null
          effectiveness_ok: boolean | null
          five_whys: NonNullable<Json>
          id: string
          ishikawa: NonNullable<Json>
          problem: string | null
          responsible: string | null
          root_cause: string | null
          status: string
          updated_at: string
          verified_at: string | null
          verified_by: string | null
        }
        ComputedFields: never
        Insert: {
          action_id: string
          action_plan?: string | null
          capa_no?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          effectiveness?: string | null
          effectiveness_ok?: boolean | null
          five_whys?: NonNullable<Json>
          id?: string
          ishikawa?: NonNullable<Json>
          problem?: string | null
          responsible?: string | null
          root_cause?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          action_id?: string
          action_plan?: string | null
          capa_no?: string | null
          created_at?: string
          created_by?: string | null
          due_date?: string | null
          effectiveness?: string | null
          effectiveness_ok?: boolean | null
          five_whys?: NonNullable<Json>
          id?: string
          ishikawa?: NonNullable<Json>
          problem?: string | null
          responsible?: string | null
          root_cause?: string | null
          status?: string
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quality_capa_action_id_fkey"
            columns: ["action_id"]
            isOneToOne: true
            referencedRelation: "quality_actions"
            referencedColumns: ["id"]
          },
        ]
      }
      quality_daily_stats: {
        Row: {
          batches: number
          ccp_checks: number
          created_by: string | null
          id: string
          line: string
          notes: string | null
          qas_checks: number
          stat_date: string
          toolbox_checks: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          batches?: number
          ccp_checks?: number
          created_by?: string | null
          id?: string
          line: string
          notes?: string | null
          qas_checks?: number
          stat_date: string
          toolbox_checks?: number
          updated_at?: string
        }
        Update: {
          batches?: number
          ccp_checks?: number
          created_by?: string | null
          id?: string
          line?: string
          notes?: string | null
          qas_checks?: number
          stat_date?: string
          toolbox_checks?: number
          updated_at?: string
        }
        Relationships: []
      }
      quality_label_attribution: {
        Row: {
          counts_against_leader: boolean
          label: string
          note: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          counts_against_leader?: boolean
          label: string
          note?: string | null
          updated_at?: string
        }
        Update: {
          counts_against_leader?: boolean
          label?: string
          note?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      quality_options: {
        Row: {
          active: boolean
          counts_against_leader: boolean
          created_at: string
          id: string
          is_gate: boolean
          kind: string
          points: number
          sort: number
          value: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          counts_against_leader?: boolean
          created_at?: string
          id?: string
          is_gate?: boolean
          kind: string
          points?: number
          sort?: number
          value: string
        }
        Update: {
          active?: boolean
          counts_against_leader?: boolean
          created_at?: string
          id?: string
          is_gate?: boolean
          kind?: string
          points?: number
          sort?: number
          value?: string
        }
        Relationships: []
      }
      quality_severity_points: {
        Row: {
          points: number
          severity: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          points: number
          severity: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          points?: number
          severity?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      quality_weekly_stats: {
        Row: {
          batches: number
          ccp_checks: number
          created_by: string | null
          id: string
          line: string
          notes: string | null
          qas_checks: number
          toolbox_checks: number
          updated_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          batches?: number
          ccp_checks?: number
          created_by?: string | null
          id?: string
          line: string
          notes?: string | null
          qas_checks?: number
          toolbox_checks?: number
          updated_at?: string
          week_start: string
        }
        Update: {
          batches?: number
          ccp_checks?: number
          created_by?: string | null
          id?: string
          line?: string
          notes?: string | null
          qas_checks?: number
          toolbox_checks?: number
          updated_at?: string
          week_start?: string
        }
        Relationships: []
      }
      rag_week_exclusions: {
        Row: {
          created_at: string
          created_by: string | null
          entry_date: string
          id: string
          line: string
          shift: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          entry_date: string
          id?: string
          line: string
          shift: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          entry_date?: string
          id?: string
          line?: string
          shift?: string
        }
        Relationships: []
      }
      rag_weekly_comments: {
        Row: {
          comment: string
          created_at: string
          entry_date: string
          id: string
          line: string
          updated_at: string
          updated_by: string | null
          week_start: string
        }
        ComputedFields: never
        Insert: {
          comment?: string
          created_at?: string
          entry_date: string
          id?: string
          line: string
          updated_at?: string
          updated_by?: string | null
          week_start: string
        }
        Update: {
          comment?: string
          created_at?: string
          entry_date?: string
          id?: string
          line?: string
          updated_at?: string
          updated_by?: string | null
          week_start?: string
        }
        Relationships: []
      }
      rag_weekly_entries: {
        Row: {
          actual_qty: number
          actual_source: string
          actual_updated_by: string | null
          created_at: string
          created_by: string | null
          downtime_min: number
          entry_date: string
          id: string
          line: string
          notes: string | null
          plan_qty: number
          shift: string
          updated_at: string
          upm_actual: number
          upm_target: number
        }
        ComputedFields: never
        Insert: {
          actual_qty?: number
          actual_source?: string
          actual_updated_by?: string | null
          created_at?: string
          created_by?: string | null
          downtime_min?: number
          entry_date: string
          id?: string
          line: string
          notes?: string | null
          plan_qty?: number
          shift: string
          updated_at?: string
          upm_actual?: number
          upm_target?: number
        }
        Update: {
          actual_qty?: number
          actual_source?: string
          actual_updated_by?: string | null
          created_at?: string
          created_by?: string | null
          downtime_min?: number
          entry_date?: string
          id?: string
          line?: string
          notes?: string | null
          plan_qty?: number
          shift?: string
          updated_at?: string
          upm_actual?: number
          upm_target?: number
        }
        Relationships: []
      }
      raw_material_lots: {
        Row: {
          coa_ref: string | null
          created_at: string
          created_by: string | null
          expiry_date: string | null
          id: string
          material_name: string
          notes: string | null
          quantity: number | null
          received_on: string | null
          supplier_lot: string | null
          supplier_name: string | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          coa_ref?: string | null
          created_at?: string
          created_by?: string | null
          expiry_date?: string | null
          id?: string
          material_name: string
          notes?: string | null
          quantity?: number | null
          received_on?: string | null
          supplier_lot?: string | null
          supplier_name?: string | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          coa_ref?: string | null
          created_at?: string
          created_by?: string | null
          expiry_date?: string | null
          id?: string
          material_name?: string
          notes?: string | null
          quantity?: number | null
          received_on?: string | null
          supplier_lot?: string | null
          supplier_name?: string | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      role_mobile_hidden: {
        Row: {
          action: string
          created_at: string
          device: string
          role: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          device?: string
          role: string
        }
        Update: {
          action?: string
          created_at?: string
          device?: string
          role?: string
        }
        Relationships: []
      }
      role_permission_overrides: {
        Row: {
          action: string
          allowed: boolean
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          allowed: boolean
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          action?: string
          allowed?: boolean
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      root_cause_area_keyword: {
        Row: {
          active: boolean
          area: string
          created_at: string
          id: string
          note: string | null
          pattern: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          area: string
          created_at?: string
          id?: string
          note?: string | null
          pattern: string
          sort?: number
        }
        Update: {
          active?: boolean
          area?: string
          created_at?: string
          id?: string
          note?: string | null
          pattern?: string
          sort?: number
        }
        Relationships: []
      }
      sc_classification_rules: {
        Row: {
          active: boolean
          category: string | null
          classification: string | null
          created_at: string
          department: string | null
          error_type: string | null
          id: string
          label: string | null
          line_name: string | null
          match_field: string
          match_key: string | null
          match_mode: string
          match_value: string
          name: string | null
          priority: number
          severity: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string | null
          classification?: string | null
          created_at?: string
          department?: string | null
          error_type?: string | null
          id?: string
          label?: string | null
          line_name?: string | null
          match_field?: string
          match_key?: string | null
          match_mode?: string
          match_value: string
          name?: string | null
          priority?: number
          severity?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          category?: string | null
          classification?: string | null
          created_at?: string
          department?: string | null
          error_type?: string | null
          id?: string
          label?: string | null
          line_name?: string | null
          match_field?: string
          match_key?: string | null
          match_mode?: string
          match_value?: string
          name?: string | null
          priority?: number
          severity?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sc_priorities: {
        Row: {
          created_at: string
          name: string
          note: string | null
          priority_id: string
          rank: number
          severity: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          name: string
          note?: string | null
          priority_id: string
          rank?: number
          severity?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          name?: string
          note?: string | null
          priority_id?: string
          rank?: number
          severity?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sc_sync_logs: {
        Row: {
          action_id: string | null
          action_title: string | null
          created_at: string
          details: Json | null
          event: string
          id: string
          message: string | null
        }
        ComputedFields: never
        Insert: {
          action_id?: string | null
          action_title?: string | null
          created_at?: string
          details?: Json | null
          event: string
          id?: string
          message?: string | null
        }
        Update: {
          action_id?: string | null
          action_title?: string | null
          created_at?: string
          details?: Json | null
          event?: string
          id?: string
          message?: string | null
        }
        Relationships: []
      }
      sc_sync_state: {
        Row: {
          actions_found: number
          actions_ignored: number
          actions_imported: number
          actions_needs_review: number
          actions_skipped: number
          actions_updated: number
          backfill_complete: boolean
          created_at: string
          cursor_modified_after: string | null
          enabled: boolean
          error_count: number
          id: boolean
          import_from: string
          last_attempt_at: string | null
          last_error: string | null
          last_success_at: string | null
          page_token: string | null
          updated_at: string
          window_end: string | null
          window_start: string | null
        }
        ComputedFields: never
        Insert: {
          actions_found?: number
          actions_ignored?: number
          actions_imported?: number
          actions_needs_review?: number
          actions_skipped?: number
          actions_updated?: number
          backfill_complete?: boolean
          created_at?: string
          cursor_modified_after?: string | null
          enabled?: boolean
          error_count?: number
          id?: boolean
          import_from?: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_success_at?: string | null
          page_token?: string | null
          updated_at?: string
          window_end?: string | null
          window_start?: string | null
        }
        Update: {
          actions_found?: number
          actions_ignored?: number
          actions_imported?: number
          actions_needs_review?: number
          actions_skipped?: number
          actions_updated?: number
          backfill_complete?: boolean
          created_at?: string
          cursor_modified_after?: string | null
          enabled?: boolean
          error_count?: number
          id?: boolean
          import_from?: string
          last_attempt_at?: string | null
          last_error?: string | null
          last_success_at?: string | null
          page_token?: string | null
          updated_at?: string
          window_end?: string | null
          window_start?: string | null
        }
        Relationships: []
      }
      scan_events: {
        Row: {
          component: string | null
          expected_material_id: string | null
          id: string
          operator: string | null
          order_id: string | null
          result: string
          scanned_at: string
          scanned_barcode: string | null
          scanned_material_id: string | null
          session_id: string | null
        }
        ComputedFields: never
        Insert: {
          component?: string | null
          expected_material_id?: string | null
          id?: string
          operator?: string | null
          order_id?: string | null
          result: string
          scanned_at?: string
          scanned_barcode?: string | null
          scanned_material_id?: string | null
          session_id?: string | null
        }
        Update: {
          component?: string | null
          expected_material_id?: string | null
          id?: string
          operator?: string | null
          order_id?: string | null
          result?: string
          scanned_at?: string
          scanned_barcode?: string | null
          scanned_material_id?: string | null
          session_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "scan_events_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "pvs_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      scoring_version: {
        Row: {
          created_at: string
          id: number
          note: string
          opened_by: string | null
          valid_from: string
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          note?: string
          opened_by?: string | null
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          id?: number
          note?: string
          opened_by?: string | null
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: []
      }
      scoring_version_excluded_department: {
        Row: {
          department: string
          version_id: number
        }
        ComputedFields: never
        Insert: {
          department: string
          version_id: number
        }
        Update: {
          department?: string
          version_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "scoring_version_excluded_department_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "scoring_version"
            referencedColumns: ["id"]
          },
        ]
      }
      scoring_version_excluded_label: {
        Row: {
          label: string
          version_id: number
        }
        ComputedFields: never
        Insert: {
          label: string
          version_id: number
        }
        Update: {
          label?: string
          version_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "scoring_version_excluded_label_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "scoring_version"
            referencedColumns: ["id"]
          },
        ]
      }
      scoring_version_label: {
        Row: {
          kind: string
          label: string
          points: number
          version_id: number
        }
        ComputedFields: never
        Insert: {
          kind?: string
          label: string
          points: number
          version_id: number
        }
        Update: {
          kind?: string
          label?: string
          points?: number
          version_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "scoring_version_label_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "scoring_version"
            referencedColumns: ["id"]
          },
        ]
      }
      scoring_version_severity: {
        Row: {
          points: number
          severity: string
          version_id: number
        }
        ComputedFields: never
        Insert: {
          points: number
          severity: string
          version_id: number
        }
        Update: {
          points?: number
          severity?: string
          version_id?: number
        }
        Relationships: [
          {
            foreignKeyName: "scoring_version_severity_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "scoring_version"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_passwords: {
        Row: {
          password_hash: string
          shift_code: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          password_hash: string
          shift_code: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          password_hash?: string
          shift_code?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      shift_pattern_days: {
        Row: {
          break_minutes: number | null
          created_at: string | null
          ends_at: string
          id: string
          pattern_id: string
          starts_at: string
          weekday: number
        }
        ComputedFields: never
        Insert: {
          break_minutes?: number | null
          created_at?: string | null
          ends_at: string
          id?: string
          pattern_id: string
          starts_at: string
          weekday: number
        }
        Update: {
          break_minutes?: number | null
          created_at?: string | null
          ends_at?: string
          id?: string
          pattern_id?: string
          starts_at?: string
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "shift_pattern_days_pattern_id_fkey"
            columns: ["pattern_id"]
            isOneToOne: false
            referencedRelation: "shift_patterns"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_patterns: {
        Row: {
          active: boolean
          annual_leave_days: number | null
          break_minutes: number
          created_at: string
          days: number[]
          ends_at: string | null
          id: string
          leave_includes_bank_holidays: boolean | null
          name: string
          starts_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          annual_leave_days?: number | null
          break_minutes?: number
          created_at?: string
          days: number[]
          ends_at?: string | null
          id?: string
          leave_includes_bank_holidays?: boolean | null
          name: string
          starts_at?: string | null
        }
        Update: {
          active?: boolean
          annual_leave_days?: number | null
          break_minutes?: number
          created_at?: string
          days?: number[]
          ends_at?: string | null
          id?: string
          leave_includes_bank_holidays?: boolean | null
          name?: string
          starts_at?: string | null
        }
        Relationships: []
      }
      shift_report_settings: {
        Row: {
          day_enabled: boolean
          extra_recipients: string[]
          id: string
          include_admins_managers: boolean
          last_sent_day_at: string | null
          last_sent_night_at: string | null
          night_enabled: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          day_enabled?: boolean
          extra_recipients?: string[]
          id?: string
          include_admins_managers?: boolean
          last_sent_day_at?: string | null
          last_sent_night_at?: string | null
          night_enabled?: boolean
          updated_at?: string
        }
        Update: {
          day_enabled?: boolean
          extra_recipients?: string[]
          id?: string
          include_admins_managers?: boolean
          last_sent_day_at?: string | null
          last_sent_night_at?: string | null
          night_enabled?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      signup_config: {
        Row: {
          enabled: boolean
          id: boolean
          invite_code: string | null
          invite_expires_at: string | null
          self_signup_role: Database["public"]["Enums"]["app_role"] | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: boolean
          invite_code?: string | null
          invite_expires_at?: string | null
          self_signup_role?: Database["public"]["Enums"]["app_role"] | null
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          id?: boolean
          invite_code?: string | null
          invite_expires_at?: string | null
          self_signup_role?: Database["public"]["Enums"]["app_role"] | null
          updated_at?: string
        }
        Relationships: []
      }
      site_banner: {
        Row: {
          description: string | null
          id: boolean
          image: string | null
          images: NonNullable<Json>
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          description?: string | null
          id?: boolean
          image?: string | null
          images?: NonNullable<Json>
          title?: string | null
          updated_at?: string
        }
        Update: {
          description?: string | null
          id?: boolean
          image?: string | null
          images?: NonNullable<Json>
          title?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      sku_batch_dupes_20260729: {
        Row: {
          active: boolean
          category: string | null
          code: string
          created_at: string
          id: string
          name: string
          notes: string | null
          target_per_hour: number
          updated_at: string
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string | null
          code: string
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          target_per_hour?: number
          updated_at?: string
          weight?: number | null
        }
        Update: {
          active?: boolean
          category?: string | null
          code?: string
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          target_per_hour?: number
          updated_at?: string
          weight?: number | null
        }
        Relationships: []
      }
      sku_line_speeds: {
        Row: {
          avg_units_per_hour: number
          created_at: string | null
          data_source: string | null
          id: string
          line_name: string
          max_units_per_hour: number | null
          min_units_per_hour: number | null
          shift: string
          sku_code: string
          sku_name: string | null
          total_qty_produced: number | null
          total_sessions: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          avg_units_per_hour: number
          created_at?: string | null
          data_source?: string | null
          id?: string
          line_name: string
          max_units_per_hour?: number | null
          min_units_per_hour?: number | null
          shift?: string
          sku_code: string
          sku_name?: string | null
          total_qty_produced?: number | null
          total_sessions?: number | null
          updated_at?: string | null
        }
        Update: {
          avg_units_per_hour?: number
          created_at?: string | null
          data_source?: string | null
          id?: string
          line_name?: string
          max_units_per_hour?: number | null
          min_units_per_hour?: number | null
          shift?: string
          sku_code?: string
          sku_name?: string | null
          total_qty_produced?: number | null
          total_sessions?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      sku_production_history: {
        Row: {
          created_at: string
          id: string
          line_id: string
          quantity: number
          run_minutes: number
          session_date: string
          shift: string
          sku_id: string
          units_per_hour: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          line_id: string
          quantity?: number
          run_minutes?: number
          session_date: string
          shift: string
          sku_id: string
          units_per_hour?: never
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          line_id?: string
          quantity?: number
          run_minutes?: number
          session_date?: string
          shift?: string
          sku_id?: string
          units_per_hour?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sku_production_history_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sku_production_history_sku_id_fkey"
            columns: ["sku_id"]
            isOneToOne: false
            referencedRelation: "sku_products"
            referencedColumns: ["id"]
          },
        ]
      }
      sku_products: {
        Row: {
          active: boolean
          category: string | null
          code: string
          created_at: string
          id: string
          name: string
          notes: string | null
          target_per_hour: number
          updated_at: string
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string | null
          code: string
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          target_per_hour?: number
          updated_at?: string
          weight?: number | null
        }
        Update: {
          active?: boolean
          category?: string | null
          code?: string
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          target_per_hour?: number
          updated_at?: string
          weight?: number | null
        }
        Relationships: []
      }
      sku_products_backup: {
        Row: {
          active: boolean
          category: string | null
          code: string
          created_at: string
          id: string
          name: string
          notes: string | null
          target_per_hour: number
          updated_at: string
          weight: number | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          category?: string | null
          code: string
          created_at?: string
          id?: string
          name: string
          notes?: string | null
          target_per_hour?: number
          updated_at?: string
          weight?: number | null
        }
        Update: {
          active?: boolean
          category?: string | null
          code?: string
          created_at?: string
          id?: string
          name?: string
          notes?: string | null
          target_per_hour?: number
          updated_at?: string
          weight?: number | null
        }
        Relationships: []
      }
      smart_target_forecasts: {
        Row: {
          confidence: string
          engine_version: string
          expected_per_hour: number | null
          expected_total: number | null
          factor: number | null
          factor_shifts: number | null
          frozen_at: string
          frozen_by: string | null
          id: string
          jobs: NonNullable<Json>
          line: number
          notes: NonNullable<Json>
          queue_read_at: string | null
          session_date: string
          shift: string
          shown: boolean
          source: string
          status: string
        }
        ComputedFields: never
        Insert: {
          confidence: string
          engine_version: string
          expected_per_hour?: number | null
          expected_total?: number | null
          factor?: number | null
          factor_shifts?: number | null
          frozen_at?: string
          frozen_by?: string | null
          id?: string
          jobs?: NonNullable<Json>
          line: number
          notes?: NonNullable<Json>
          queue_read_at?: string | null
          session_date: string
          shift: string
          shown: boolean
          source?: string
          status: string
        }
        Update: {
          confidence?: string
          engine_version?: string
          expected_per_hour?: number | null
          expected_total?: number | null
          factor?: number | null
          factor_shifts?: number | null
          frozen_at?: string
          frozen_by?: string | null
          id?: string
          jobs?: NonNullable<Json>
          line?: number
          notes?: NonNullable<Json>
          queue_read_at?: string | null
          session_date?: string
          shift?: string
          shown?: boolean
          source?: string
          status?: string
        }
        Relationships: []
      }
      smart_target_queue_snapshots: {
        Row: {
          done_qty: number | null
          fetched_at: string
          fetched_by: string | null
          id: string
          line: string
          order_qty: number | null
          seq: number
          session_date: string
          shift: string
          sku: string
          status: string | null
        }
        ComputedFields: never
        Insert: {
          done_qty?: number | null
          fetched_at?: string
          fetched_by?: string | null
          id?: string
          line: string
          order_qty?: number | null
          seq: number
          session_date: string
          shift: string
          sku: string
          status?: string | null
        }
        Update: {
          done_qty?: number | null
          fetched_at?: string
          fetched_by?: string | null
          id?: string
          line?: string
          order_qty?: number | null
          seq?: number
          session_date?: string
          shift?: string
          sku?: string
          status?: string | null
        }
        Relationships: []
      }
      suppliers: {
        Row: {
          active: boolean
          contact_name: string | null
          created_at: string
          email: string | null
          id: string
          name: string
          notes: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          contact_name?: string | null
          created_at?: string
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      system_settings: {
        Row: {
          admin_pin: string
          created_at: string
          id: string
          intouch_auto_wo_enabled: boolean
          intouch_sync_enabled: boolean
          rag_api_base_url: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          admin_pin?: string
          created_at?: string
          id?: string
          intouch_auto_wo_enabled?: boolean
          intouch_sync_enabled?: boolean
          rag_api_base_url?: string | null
          updated_at?: string
        }
        Update: {
          admin_pin?: string
          created_at?: string
          id?: string
          intouch_auto_wo_enabled?: boolean
          intouch_sync_enabled?: boolean
          rag_api_base_url?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      system_telemetry_logs: {
        Row: {
          created_at: string
          error_type: string
          id: string
          message: string
          metadata: Json | null
          route_path: string | null
          stack_trace: string | null
          user_id: string | null
          user_role: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_type: string
          id?: string
          message: string
          metadata?: Json | null
          route_path?: string | null
          stack_trace?: string | null
          user_id?: string | null
          user_role?: string | null
        }
        Update: {
          created_at?: string
          error_type?: string
          id?: string
          message?: string
          metadata?: Json | null
          route_path?: string | null
          stack_trace?: string | null
          user_id?: string | null
          user_role?: string | null
        }
        Relationships: []
      }
      teams_webhook_logs: {
        Row: {
          attempts: number
          created_at: string
          error_message: string | null
          event: string
          id: string
          response_body: string | null
          status_code: number | null
          success: boolean
          title: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          error_message?: string | null
          event: string
          id?: string
          response_body?: string | null
          status_code?: number | null
          success: boolean
          title?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          error_message?: string | null
          event?: string
          id?: string
          response_body?: string | null
          status_code?: number | null
          success?: boolean
          title?: string | null
        }
        Relationships: []
      }
      technical_info_topics: {
        Row: {
          columns: NonNullable<Json>
          created_at: string
          created_by: string | null
          file_path: string | null
          id: string
          kind: string
          note: string | null
          rows: NonNullable<Json>
          sort_order: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          columns?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          file_path?: string | null
          id?: string
          kind?: string
          note?: string | null
          rows?: NonNullable<Json>
          sort_order?: number
          title: string
          updated_at?: string
        }
        Update: {
          columns?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          file_path?: string | null
          id?: string
          kind?: string
          note?: string | null
          rows?: NonNullable<Json>
          sort_order?: number
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      wo_downtime_exclusions: {
        Row: {
          activity: string
          created_at: string
          downtime_id: string | null
          ended_at: string | null
          ended_by: string | null
          id: string
          note: string | null
          source: string
          started_at: string
          started_by: string | null
          started_by_name: string | null
          work_order_id: string
        }
        ComputedFields: never
        Insert: {
          activity: string
          created_at?: string
          downtime_id?: string | null
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          note?: string | null
          source?: string
          started_at?: string
          started_by?: string | null
          started_by_name?: string | null
          work_order_id: string
        }
        Update: {
          activity?: string
          created_at?: string
          downtime_id?: string | null
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          note?: string | null
          source?: string
          started_at?: string
          started_by?: string | null
          started_by_name?: string | null
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wo_downtime_exclusions_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wo_downtime_exclusions_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      wo_episodes: {
        Row: {
          accepted_at: string | null
          arrived_at: string | null
          episode_number: number
          finish_engineer_id: string | null
          finish_pin_verified: boolean
          finished_at: string | null
          id: string
          notes: string | null
          reopen_reason: string | null
          reopened_by: string | null
          started_at: string
          started_work_at: string | null
          work_order_id: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          arrived_at?: string | null
          episode_number: number
          finish_engineer_id?: string | null
          finish_pin_verified?: boolean
          finished_at?: string | null
          id?: string
          notes?: string | null
          reopen_reason?: string | null
          reopened_by?: string | null
          started_at?: string
          started_work_at?: string | null
          work_order_id: string
        }
        Update: {
          accepted_at?: string | null
          arrived_at?: string | null
          episode_number?: number
          finish_engineer_id?: string | null
          finish_pin_verified?: boolean
          finished_at?: string | null
          id?: string
          notes?: string | null
          reopen_reason?: string | null
          reopened_by?: string | null
          started_at?: string
          started_work_at?: string | null
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wo_episodes_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wo_episodes_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      wo_messages: {
        Row: {
          created_at: string
          id: string
          image_path: string | null
          message: string
          user_id: string
          user_name: string
          work_order_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          image_path?: string | null
          message?: string
          user_id: string
          user_name: string
          work_order_id: string
        }
        Update: {
          created_at?: string
          id?: string
          image_path?: string | null
          message?: string
          user_id?: string
          user_name?: string
          work_order_id?: string
        }
        Relationships: []
      }
      wo_pauses: {
        Row: {
          created_at: string
          id: string
          paused_at: string
          reason: string | null
          resumed_at: string | null
          wo_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          paused_at: string
          reason?: string | null
          resumed_at?: string | null
          wo_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          paused_at?: string
          reason?: string | null
          resumed_at?: string | null
          wo_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wo_pauses_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wo_pauses_wo_id_fkey"
            columns: ["wo_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      wo_photos: {
        Row: {
          created_at: string
          id: string
          photo_type: string
          storage_path: string
          uploaded_by: string
          work_order_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          photo_type: string
          storage_path: string
          uploaded_by: string
          work_order_id: string
        }
        Update: {
          created_at?: string
          id?: string
          photo_type?: string
          storage_path?: string
          uploaded_by?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "wo_photos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wo_photos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wo_photos_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "wo_photos_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      work_order_logs: {
        Row: {
          action: string
          created_at: string
          engineer_id: string
          engineer_name: string
          id: string
          work_order_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          engineer_id: string
          engineer_name: string
          id?: string
          work_order_id: string
        }
        Update: {
          action?: string
          created_at?: string
          engineer_id?: string
          engineer_name?: string
          id?: string
          work_order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_order_logs_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_order_logs_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      work_orders: {
        Row: {
          arrived_at: string | null
          checklist_completed: boolean
          closed_at: string | null
          closed_by: string | null
          collaborator_ids: string[]
          collaborator_names: string[]
          completed_at: string | null
          created_at: string
          current_episode: number
          description: string
          engineer_id: string | null
          engineer_name: string | null
          engineer_notified_acknowledged_at: string | null
          engineer_notified_at: string | null
          finished_at: string | null
          id: string
          intouch_downtime_code: string | null
          intouch_machine_id: string | null
          intouch_machine_name: string | null
          intouch_stop_code: string | null
          intouch_stop_reason: string | null
          line_at_time: string | null
          line_id: string | null
          line_resumed_at: string | null
          line_resumed_by: string | null
          line_stopped: boolean
          line_stopped_at: string | null
          line_stopped_by: string | null
          locked_at: string | null
          locked_engineer_id: string | null
          machine: string | null
          mobile_asset_id: string | null
          notes: string | null
          notified_engineers: string[] | null
          operator_id: string | null
          operator_signature_name: string | null
          pause_reason: string
          paused_at: string | null
          physical_line_id: string | null
          priority: string
          received_at: string | null
          recurrence_of_wo_id: string | null
          rejected_at: string | null
          rejected_by: string | null
          rejection_reason: string | null
          reopen_count: number
          requester_name: string
          resolution_notes: string | null
          signed_by_name: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["wo_status"]
          total_paused_minutes: number
          updated_at: string | null
          warehouse_location: string | null
          warehouse_number: number | null
          wo_number: number
          wo_type: string
        }
        ComputedFields: never
        Insert: {
          arrived_at?: string | null
          checklist_completed?: boolean
          closed_at?: string | null
          closed_by?: string | null
          collaborator_ids?: string[]
          collaborator_names?: string[]
          completed_at?: string | null
          created_at?: string
          current_episode?: number
          description: string
          engineer_id?: string | null
          engineer_name?: string | null
          engineer_notified_acknowledged_at?: string | null
          engineer_notified_at?: string | null
          finished_at?: string | null
          id?: string
          intouch_downtime_code?: string | null
          intouch_machine_id?: string | null
          intouch_machine_name?: string | null
          intouch_stop_code?: string | null
          intouch_stop_reason?: string | null
          line_at_time?: string | null
          line_id?: string | null
          line_resumed_at?: string | null
          line_resumed_by?: string | null
          line_stopped?: boolean
          line_stopped_at?: string | null
          line_stopped_by?: string | null
          locked_at?: string | null
          locked_engineer_id?: string | null
          machine?: string | null
          mobile_asset_id?: string | null
          notes?: string | null
          notified_engineers?: string[] | null
          operator_id?: string | null
          operator_signature_name?: string | null
          pause_reason?: string
          paused_at?: string | null
          physical_line_id?: string | null
          priority?: string
          received_at?: string | null
          recurrence_of_wo_id?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          reopen_count?: number
          requester_name: string
          resolution_notes?: string | null
          signed_by_name?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["wo_status"]
          total_paused_minutes?: number
          updated_at?: string | null
          warehouse_location?: string | null
          warehouse_number?: number | null
          wo_number?: number
          wo_type?: string
        }
        Update: {
          arrived_at?: string | null
          checklist_completed?: boolean
          closed_at?: string | null
          closed_by?: string | null
          collaborator_ids?: string[]
          collaborator_names?: string[]
          completed_at?: string | null
          created_at?: string
          current_episode?: number
          description?: string
          engineer_id?: string | null
          engineer_name?: string | null
          engineer_notified_acknowledged_at?: string | null
          engineer_notified_at?: string | null
          finished_at?: string | null
          id?: string
          intouch_downtime_code?: string | null
          intouch_machine_id?: string | null
          intouch_machine_name?: string | null
          intouch_stop_code?: string | null
          intouch_stop_reason?: string | null
          line_at_time?: string | null
          line_id?: string | null
          line_resumed_at?: string | null
          line_resumed_by?: string | null
          line_stopped?: boolean
          line_stopped_at?: string | null
          line_stopped_by?: string | null
          locked_at?: string | null
          locked_engineer_id?: string | null
          machine?: string | null
          mobile_asset_id?: string | null
          notes?: string | null
          notified_engineers?: string[] | null
          operator_id?: string | null
          operator_signature_name?: string | null
          pause_reason?: string
          paused_at?: string | null
          physical_line_id?: string | null
          priority?: string
          received_at?: string | null
          recurrence_of_wo_id?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_reason?: string | null
          reopen_count?: number
          requester_name?: string
          resolution_notes?: string | null
          signed_by_name?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["wo_status"]
          total_paused_minutes?: number
          updated_at?: string | null
          warehouse_location?: string | null
          warehouse_number?: number | null
          wo_number?: number
          wo_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_orders_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_closed_by_fkey"
            columns: ["closed_by"]
            isOneToOne: false
            referencedRelation: "profiles_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_mobile_asset_id_fkey"
            columns: ["mobile_asset_id"]
            isOneToOne: false
            referencedRelation: "mobile_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_operator_id_fkey"
            columns: ["operator_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_operator_id_fkey"
            columns: ["operator_id"]
            isOneToOne: false
            referencedRelation: "profiles_safe"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_physical_line_id_fkey"
            columns: ["physical_line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_recurrence_of_wo_id_fkey"
            columns: ["recurrence_of_wo_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_orders_recurrence_of_wo_id_fkey"
            columns: ["recurrence_of_wo_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      workforce_payroll_periods: {
        Row: {
          created_at: string
          end_date: string
          id: string
          name: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date: string
          id?: string
          name: string
          start_date: string
        }
        Update: {
          created_at?: string
          end_date?: string
          id?: string
          name?: string
          start_date?: string
        }
        Relationships: []
      }
    }
    Views: {
      engineers_safe: {
        Row: {
          created_at: string | null
          id: string | null
          is_active: boolean | null
          name: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string | null
          is_active?: boolean | null
          name?: string | null
        }
        Update: {
          created_at?: string | null
          id?: string | null
          is_active?: boolean | null
          name?: string | null
        }
        Relationships: []
      }
      profiles_safe: {
        Row: {
          active: boolean | null
          created_at: string | null
          email: string | null
          id: string | null
          last_seen_at: string | null
          name: string | null
          shift: string | null
          ui_preferences: Json | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          created_at?: string | null
          email?: string | null
          id?: string | null
          last_seen_at?: string | null
          name?: string | null
          shift?: string | null
          ui_preferences?: Json | null
          updated_at?: string | null
        }
        Update: {
          active?: boolean | null
          created_at?: string | null
          email?: string | null
          id?: string | null
          last_seen_at?: string | null
          name?: string | null
          shift?: string | null
          ui_preferences?: Json | null
          updated_at?: string | null
        }
        Relationships: []
      }
      v_board_clock_reconciliation: {
        Row: {
          board_status: string | null
          employee_id: string | null
          kind: string | null
          on_date: string | null
          shift: string | null
          worked_minutes: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_board_clock_status: {
        Row: {
          clock_rows: number | null
          covered_people: number | null
          differs: number | null
          on_date: string | null
          shift: string | null
          status: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_leader_weekly_scorecard: {
        Row: {
          actual_volume: number | null
          approved_at: string | null
          approved_by: string | null
          cap_applied: boolean | null
          cap_reason: string | null
          capa_due_date: string | null
          capa_owner: string | null
          capa_required: boolean | null
          capa_status:
            | Database["public"]["Enums"]["scorecard_capa_status"]
            | null
          ccp_check_status:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          corrective_action: string | null
          created_at: string | null
          doc_score: number | null
          downtime_reason:
            | Database["public"]["Enums"]["scorecard_downtime_reason"]
            | null
          effectiveness_verified_by: string | null
          effectiveness_verified_on: string | null
          first_aid_cases: number | null
          hs_driver: string[] | null
          hs_rag: string | null
          hs_training_compliance_pct: number | null
          id: string | null
          leader_attendance_below_target: boolean | null
          leader_attendance_pct: number | null
          leader_id: string | null
          leader_lateness_incidents: number | null
          leader_name: string | null
          leader_punctuality_below_target: boolean | null
          leader_punctuality_pct: number | null
          line_id: string | null
          line_name: string | null
          lost_time_injuries: number | null
          missing_hs_data: boolean | null
          month: string | null
          month_start: string | null
          near_misses_reported: number | null
          overall_rag: string | null
          overdue_hs_actions: number | null
          pending_approval: boolean | null
          planned_volume: number | null
          ppe_compliance_pct: number | null
          prod_score: number | null
          qual_score: number | null
          quality_fail_type: string | null
          quality_rag: string | null
          quarter: string | null
          quarter_start: string | null
          rag_driver: string | null
          reportable_accidents: number | null
          root_cause: string | null
          safety_observations_done: number | null
          score_bruto: number | null
          score_final: number | null
          starter_check_status:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          submitted_at: string | null
          submitted_by: string | null
          team_attendance_pct: number | null
          team_lateness_incidents: number | null
          team_punctuality_pct: number | null
          toolbox_talks_done: number | null
          unplanned_downtime_minutes: number | null
          updated_at: string | null
          volume_pct: number | null
          volume_pct_adjusted: number | null
          volume_rag: string | null
          volume_source:
            | Database["public"]["Enums"]["scorecard_volume_source"]
            | null
          volume_weight_check_status:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          week_ending: string | null
          weight_documentation: number | null
          weight_production: number | null
          weight_quality: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_weekly_scorecard_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leader_weekly_scorecard_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      v_leader_weekly_scorecard_periods: {
        Row: {
          actual_volume: number | null
          approved_at: string | null
          approved_by: string | null
          cap_applied: boolean | null
          cap_reason: string | null
          capa_due_date: string | null
          capa_owner: string | null
          capa_required: boolean | null
          capa_status:
            | Database["public"]["Enums"]["scorecard_capa_status"]
            | null
          ccp_check_status:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          corrective_action: string | null
          created_at: string | null
          doc_score: number | null
          downtime_reason:
            | Database["public"]["Enums"]["scorecard_downtime_reason"]
            | null
          effectiveness_verified_by: string | null
          effectiveness_verified_on: string | null
          first_aid_cases: number | null
          hs_driver: string[] | null
          hs_rag: string | null
          hs_training_compliance_pct: number | null
          id: string | null
          leader_attendance_below_target: boolean | null
          leader_attendance_pct: number | null
          leader_id: string | null
          leader_lateness_incidents: number | null
          leader_name: string | null
          line_id: string | null
          line_name: string | null
          lost_time_injuries: number | null
          missing_hs_data: boolean | null
          month: string | null
          month_start: string | null
          near_misses_reported: number | null
          overall_rag: string | null
          overdue_hs_actions: number | null
          pending_approval: boolean | null
          period_start: string | null
          period_type: string | null
          planned_volume: number | null
          ppe_compliance_pct: number | null
          prod_score: number | null
          qual_score: number | null
          quality_fail_type: string | null
          quality_rag: string | null
          quarter: string | null
          quarter_start: string | null
          rag_driver: string | null
          reportable_accidents: number | null
          root_cause: string | null
          safety_observations_done: number | null
          score_bruto: number | null
          score_final: number | null
          starter_check_status:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          submitted_at: string | null
          submitted_by: string | null
          team_attendance_pct: number | null
          team_lateness_incidents: number | null
          toolbox_talks_done: number | null
          unplanned_downtime_minutes: number | null
          updated_at: string | null
          volume_pct: number | null
          volume_pct_adjusted: number | null
          volume_rag: string | null
          volume_source:
            | Database["public"]["Enums"]["scorecard_volume_source"]
            | null
          volume_weight_check_status:
            | Database["public"]["Enums"]["scorecard_check_status"]
            | null
          week_ending: string | null
          weight_documentation: number | null
          weight_production: number | null
          weight_quality: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_weekly_scorecard_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leader_weekly_scorecard_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      v_line_live_status: {
        Row: {
          job_code: string | null
          job_name: string | null
          job_qty: number | null
          job_seen_at: string | null
          job_state: string | null
          line: string | null
          machine: string | null
          planned: boolean | null
          reason: string | null
          seen_at: string | null
          status: number | null
          stop_since: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_scorecard_period_spine: {
        Row: {
          leader_id: string | null
          line_id: string | null
          period_end: string | null
          period_label: string | null
          period_start: string | null
          period_type: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_line_assignment_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leader_line_assignment_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      v_scorecard_ranking_leader: {
        Row: {
          leader_id: string | null
          leader_name: string | null
          pct_weeks_red: number | null
          period_label: string | null
          period_start: string | null
          period_type: string | null
          rank: number | null
          total_lti: number | null
          weeks_recorded: number | null
          weeks_red: number | null
          weeks_with_fail: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_weekly_scorecard_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
        ]
      }
      v_scorecard_ranking_line: {
        Row: {
          line_id: string | null
          line_name: string | null
          pct_weeks_red: number | null
          period_label: string | null
          period_start: string | null
          period_type: string | null
          rank: number | null
          total_lti: number | null
          weeks_recorded: number | null
          weeks_red: number | null
          weeks_with_fail: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_weekly_scorecard_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      v_scorecard_rollup_leader: {
        Row: {
          avg_hs_training_pct: number | null
          avg_leader_attendance: number | null
          avg_ppe_pct: number | null
          avg_score_final: number | null
          avg_team_attendance: number | null
          avg_volume_pct: number | null
          avg_volume_pct_adjusted: number | null
          capa_closure_rate: number | null
          hs_rag: string | null
          leader_id: string | null
          leader_name: string | null
          max_overdue_hs_actions: number | null
          near_misses_per_week: number | null
          overall_rag: string | null
          period_label: string | null
          period_start: string | null
          period_type: string | null
          quality_rag: string | null
          top_downtime_reason:
            | Database["public"]["Enums"]["scorecard_downtime_reason"]
            | null
          total_first_aid: number | null
          total_lti: number | null
          total_near_misses: number | null
          total_reportable: number | null
          total_safety_observations: number | null
          total_team_lateness: number | null
          total_toolbox_talks: number | null
          total_unplanned_downtime_minutes: number | null
          volume_rag: string | null
          weeks_quality_red: number | null
          weeks_recorded: number | null
          weeks_with_cap_applied: number | null
          weeks_with_fail: number | null
          weeks_with_not_done: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_line_assignment_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
        ]
      }
      v_scorecard_rollup_leader_line: {
        Row: {
          avg_hs_training_pct: number | null
          avg_leader_attendance: number | null
          avg_ppe_pct: number | null
          avg_score_final: number | null
          avg_team_attendance: number | null
          avg_volume_pct: number | null
          avg_volume_pct_adjusted: number | null
          capa_closure_rate: number | null
          hs_rag: string | null
          leader_id: string | null
          leader_name: string | null
          line_id: string | null
          line_name: string | null
          max_overdue_hs_actions: number | null
          near_misses_per_week: number | null
          overall_rag: string | null
          period_label: string | null
          period_start: string | null
          period_type: string | null
          quality_rag: string | null
          top_downtime_reason:
            | Database["public"]["Enums"]["scorecard_downtime_reason"]
            | null
          total_first_aid: number | null
          total_lti: number | null
          total_near_misses: number | null
          total_reportable: number | null
          total_safety_observations: number | null
          total_team_lateness: number | null
          total_toolbox_talks: number | null
          total_unplanned_downtime_minutes: number | null
          volume_rag: string | null
          weeks_quality_red: number | null
          weeks_recorded: number | null
          weeks_with_cap_applied: number | null
          weeks_with_fail: number | null
          weeks_with_not_done: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_line_assignment_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leader_line_assignment_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      v_scorecard_rollup_line: {
        Row: {
          avg_hs_training_pct: number | null
          avg_leader_attendance: number | null
          avg_ppe_pct: number | null
          avg_score_final: number | null
          avg_team_attendance: number | null
          avg_volume_pct: number | null
          avg_volume_pct_adjusted: number | null
          capa_closure_rate: number | null
          hs_rag: string | null
          line_id: string | null
          line_name: string | null
          max_overdue_hs_actions: number | null
          near_misses_per_week: number | null
          overall_rag: string | null
          period_label: string | null
          period_start: string | null
          period_type: string | null
          quality_rag: string | null
          top_downtime_reason:
            | Database["public"]["Enums"]["scorecard_downtime_reason"]
            | null
          total_first_aid: number | null
          total_lti: number | null
          total_near_misses: number | null
          total_reportable: number | null
          total_safety_observations: number | null
          total_team_lateness: number | null
          total_toolbox_talks: number | null
          total_unplanned_downtime_minutes: number | null
          volume_rag: string | null
          weeks_quality_red: number | null
          weeks_recorded: number | null
          weeks_with_cap_applied: number | null
          weeks_with_fail: number | null
          weeks_with_not_done: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_line_assignment_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      v_scorecard_trend_leader: {
        Row: {
          direction: string | null
          leader_id: string | null
          leader_name: string | null
          near_misses: number | null
          near_misses_ma4: number | null
          overall_ma4: number | null
          overall_num: number | null
          overall_slope8: number | null
          volume_pct: number | null
          volume_pct_ma4: number | null
          week_ending: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_weekly_scorecard_leader_id_fkey"
            columns: ["leader_id"]
            isOneToOne: false
            referencedRelation: "line_leaders"
            referencedColumns: ["id"]
          },
        ]
      }
      v_scorecard_trend_line: {
        Row: {
          direction: string | null
          line_id: string | null
          line_name: string | null
          near_misses: number | null
          near_misses_ma4: number | null
          overall_ma4: number | null
          overall_num: number | null
          overall_slope8: number | null
          volume_pct: number | null
          volume_pct_ma4: number | null
          week_ending: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "leader_weekly_scorecard_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: false
            referencedRelation: "lines"
            referencedColumns: ["id"]
          },
        ]
      }
      v_timemoto_coverage: {
        Row: {
          active_employees: number | null
          employees_covered: number | null
          first_on_date: string | null
          last_on_date: string | null
          rows_total: number | null
        }
        ComputedFields: never
        Relationships: []
      }
      v_wo_downtime_total: {
        Row: {
          has_open_stop: boolean | null
          stop_count: number | null
          total_minutes: number | null
          work_order_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "downtime_events_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "v_wo_metrics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "downtime_events_work_order_id_fkey"
            columns: ["work_order_id"]
            isOneToOne: false
            referencedRelation: "work_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      v_wo_metrics: {
        Row: {
          accepted_at: string | null
          active_repair_sec: number | null
          arrived_at: string | null
          closed_at: string | null
          created_at: string | null
          finished_at: string | null
          id: string | null
          line_downtime_sec: number | null
          line_resumed_at: string | null
          line_stopped_at: string | null
          machine: string | null
          paperwork_delay_sec: number | null
          priority: string | null
          reporting_delay_sec: number | null
          response_time_sec: number | null
          restart_delay_sec: number | null
          started_at: string | null
          status: Database["public"]["Enums"]["wo_status"] | null
          total_cycle_sec: number | null
          travel_time_sec: number | null
          wo_number: number | null
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          active_repair_sec?: never
          arrived_at?: string | null
          closed_at?: string | null
          created_at?: string | null
          finished_at?: string | null
          id?: string | null
          line_downtime_sec?: never
          line_resumed_at?: string | null
          line_stopped_at?: string | null
          machine?: string | null
          paperwork_delay_sec?: never
          priority?: string | null
          reporting_delay_sec?: never
          response_time_sec?: never
          restart_delay_sec?: never
          started_at?: string | null
          status?: Database["public"]["Enums"]["wo_status"] | null
          total_cycle_sec?: never
          travel_time_sec?: never
          wo_number?: number | null
        }
        Update: {
          accepted_at?: string | null
          active_repair_sec?: never
          arrived_at?: string | null
          closed_at?: string | null
          created_at?: string | null
          finished_at?: string | null
          id?: string | null
          line_downtime_sec?: never
          line_resumed_at?: string | null
          line_stopped_at?: string | null
          machine?: string | null
          paperwork_delay_sec?: never
          priority?: string | null
          reporting_delay_sec?: never
          response_time_sec?: never
          restart_delay_sec?: never
          started_at?: string | null
          status?: Database["public"]["Enums"]["wo_status"] | null
          total_cycle_sec?: never
          travel_time_sec?: never
          wo_number?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      _norm_img: { Args: { u: string }; Returns: string }
      accept_wo_with_pin: {
        Args: { _pin: string; _wo_id: string }
        Returns: Json
      }
      acknowledge_wo_alert: { Args: { _wo_id: string }; Returns: undefined }
      action_points_at: {
        Args: {
          _department: string
          _domain: string
          _labels: string[]
          _root_cause: string
          _severity: string
          _validation_status: string
          _version_id: number
        }
        Returns: number
      }
      action_revoked: { Args: { _action: string }; Returns: boolean }
      add_wo_collaborator: {
        Args: { _pin: string; _wo_id: string }
        Returns: Json
      }
      admin_list_device_tokens: {
        Args: Record<PropertyKey, never>
        Returns: {
          device_token: string
          id: string
          label: string
          last_seen_at: string
          line_id: string
          paired_at: string
        }[]
      }
      admin_update_auth_email: {
        Args: { _new_email: string; _user_id: string }
        Returns: undefined
      }
      ai_rate_limit_hit: {
        Args: {
          _bucket: string
          _limit: number
          _user_id: string
          _window_seconds: number
        }
        Returns: Json
      }
      announcement_audience: {
        Args: { p_id: string }
        Returns: {
          user_id: string
        }[]
      }
      announcement_audience_count: {
        Args: { p_department: string; p_shift_group: string }
        Returns: number
      }
      announcement_audience_for: {
        Args: { p_department: string; p_shift_group: string }
        Returns: {
          user_id: string
        }[]
      }
      announcement_audience_options: {
        Args: Record<PropertyKey, never>
        Returns: {
          kind: string
          value: string
        }[]
      }
      announcement_confirmations: {
        Args: { p_id: string }
        Returns: {
          acknowledged_at: string
          department: string
          name: string
          read_at: string
          user_id: string
        }[]
      }
      announcement_is_for: {
        Args: { p_id: string; p_uid: string }
        Returns: boolean
      }
      announcement_may_see_photo: { Args: { p_name: string }; Returns: boolean }
      announcements_forget_expired: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      announcements_may_publish: {
        Args: { p_department: string; p_uid: string }
        Returns: boolean
      }
      answer_overtime: {
        Args: { p_answer: string; p_request_id: string }
        Returns: {
          answer: string
          answered_at: string
          answered_for_date: string | null
          answered_for_ends_at: string | null
          answered_for_starts_at: string | null
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          employee_id: string
          id: string
          request_id: string
        }
        SetofOptions: {
          from: "*"
          to: "overtime_responses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      assign_work_order_engineer: {
        Args: { _engineer_id: string; _wo_id: string }
        Returns: Json
      }
      auto_close_finished_work_orders: {
        Args: { _grace_hours?: number }
        Returns: number
      }
      can_manage_overtime: { Args: { uid: string }; Returns: boolean }
      cancel_my_overtime: {
        Args: { p_note?: string; p_request_id: string }
        Returns: {
          outcome: string
          promoted_employee_id: string
          promoted_response_id: string
        }[]
      }
      chat_add_members: {
        Args: { p_group: string; p_members: string[] }
        Returns: number
      }
      chat_can_manage_groups: { Args: { p_uid: string }; Returns: boolean }
      chat_contactable_people: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          job: string
          name: string
          user_id: string
        }[]
      }
      chat_create_group: {
        Args: {
          p_department: string
          p_description?: string
          p_kind: string
          p_members?: string[]
          p_name: string
          p_team?: string
        }
        Returns: string
      }
      chat_departments_of: { Args: { p_uid: string }; Returns: string[] }
      chat_eligible_for: {
        Args: {
          p_department: string
          p_member: string
          p_team: string
          p_uid: string
        }
        Returns: boolean
      }
      chat_eligible_members: {
        Args: { p_department: string; p_team?: string }
        Returns: {
          avatar_path: string
          job: string
          name: string
          user_id: string
        }[]
      }
      chat_group_people: {
        Args: { p_group: string }
        Returns: {
          avatar_path: string
          job: string
          joined_at: string
          name: string
          role: string
          user_id: string
        }[]
      }
      chat_i_am_in: { Args: { p_group: string }; Returns: boolean }
      chat_is_admin: { Args: { p_uid: string }; Returns: boolean }
      chat_is_member: {
        Args: { p_group: string; p_uid: string }
        Returns: boolean
      }
      chat_manages_group: {
        Args: { p_group: string; p_uid: string }
        Returns: boolean
      }
      chat_mark_group_read: { Args: { p_group: string }; Returns: undefined }
      chat_may_start: {
        Args: { p_from: string; p_to: string }
        Returns: boolean
      }
      chat_may_use_file: { Args: { p_name: string }; Returns: boolean }
      chat_may_write_avatar: { Args: { p_name: string }; Returns: boolean }
      chat_my_dm_summaries: {
        Args: Record<PropertyKey, never>
        Returns: {
          last_at: string
          last_body: string
          last_from_me: boolean
          last_has_audio: boolean
          partner_id: string
          unread: number
        }[]
      }
      chat_my_group_scope: {
        Args: Record<PropertyKey, never>
        Returns: {
          department: string
          teams: string[]
        }[]
      }
      chat_my_groups: {
        Args: Record<PropertyKey, never>
        Returns: {
          avatar_path: string
          department: string
          description: string
          id: string
          kind: string
          last_at: string
          last_body: string
          last_has_files: boolean
          last_sender_name: string
          member_count: number
          my_role: string
          name: string
          team: string
          unread: number
        }[]
      }
      chat_people: {
        Args: { p_ids: string[] }
        Returns: {
          avatar_path: string
          job: string
          name: string
          user_id: string
        }[]
      }
      chat_record_attachments: {
        Args: {
          p_direct_message: string
          p_files: Json
          p_group_message: string
        }
        Returns: number
      }
      chat_remove_member: {
        Args: { p_group: string; p_user: string }
        Returns: undefined
      }
      chat_runs_department: {
        Args: { p_department: string; p_uid: string }
        Returns: boolean
      }
      chat_send_group_message: {
        Args: {
          p_body: string
          p_files?: Json
          p_group: string
          p_id: string
          p_reply_to?: string
        }
        Returns: string
      }
      chat_set_member_role: {
        Args: { p_group: string; p_role: string; p_user: string }
        Returns: undefined
      }
      chat_update_group: {
        Args: {
          p_avatar_path: string
          p_description: string
          p_group: string
          p_name: string
        }
        Returns: undefined
      }
      chat_withdraw_direct_message: {
        Args: { _id: string }
        Returns: undefined
      }
      chat_withdraw_group_message: { Args: { _id: string }; Returns: undefined }
      check_invite_code: { Args: { code: string }; Returns: boolean }
      cleanup_batch_skus: {
        Args: Record<PropertyKey, never>
        Returns: {
          deleted: number
          repointed: number
        }[]
      }
      clear_all_production: {
        Args: Record<PropertyKey, never>
        Returns: {
          blenders_deleted: number
          items_deleted: number
        }[]
      }
      close_shift_downtime: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      close_stale_production_downtimes: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      communication_can_view_presence: {
        Args: { p_target: string }
        Returns: boolean
      }
      communication_end_presence: {
        Args: { p_tab_id: string }
        Returns: undefined
      }
      communication_has_approved_holiday: {
        Args: { p_target: string }
        Returns: boolean
      }
      communication_my_availability: {
        Args: Record<PropertyKey, never>
        Returns: {
          approved_holiday: boolean
          preference: string
        }[]
      }
      communication_presence_actor: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      communication_presence_for: {
        Args: { p_user_ids: string[] }
        Returns: {
          status: string
          user_id: string
        }[]
      }
      communication_set_availability: {
        Args: { p_preference: string }
        Returns: undefined
      }
      communication_touch_presence: {
        Args: { p_tab_id: string }
        Returns: undefined
      }
      compute_smart_target: {
        Args: { _entry_date: string; _line: string; _shift: string }
        Returns: Json
      }
      correct_downtime_event: {
        Args: {
          _event_id: string
          _minutes: number
          _reason: string
          _resumed_at: string
          _stopped_at: string
        }
        Returns: Json
      }
      create_leader:
        | { Args: { _name: string; _pin: string }; Returns: string }
        | {
            Args: { _lines?: string[]; _name: string; _pin: string }
            Returns: string
          }
      current_device_line: { Args: Record<PropertyKey, never>; Returns: string }
      current_device_line_ids: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      current_device_token: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      current_user_line_id: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      current_user_line_names: {
        Args: Record<PropertyKey, never>
        Returns: string[]
      }
      current_user_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["app_role"]
      }
      delete_leader: { Args: { _id: string }; Returns: undefined }
      delete_overtime_ask: {
        Args: { p_request_id: string }
        Returns: undefined
      }
      distinct_rag_lines: {
        Args: Record<PropertyKey, never>
        Returns: {
          line: string
        }[]
      }
      dm_from_employee: {
        Args: { p_name: string; p_text: string; p_to: string }
        Returns: string
      }
      dm_wrote_to_me: { Args: { p_from: string }; Returns: boolean }
      factory_shift_key: { Args: { _ts: string }; Returns: string }
      factory_shift_of: { Args: { at: string }; Returns: string }
      finish_wo_with_pin: {
        Args: { _pin: string; _signed_by_name?: string; _wo_id: string }
        Returns: Json
      }
      fn_board_clock_status: {
        Args: { p_date: string; p_shift: string }
        Returns: {
          clock_rows: number
          covered_people: number
          differs: number
          status: string
        }[]
      }
      force_close_work_order: {
        Args: { _line_was_stopped: boolean; _note?: string; _wo_id: string }
        Returns: Json
      }
      get_device_line: { Args: { _token: string }; Returns: string }
      get_login_branding: {
        Args: Record<PropertyKey, never>
        Returns: {
          mode: string
          updated_at: string
          url: string
        }[]
      }
      get_own_labor_rate: { Args: Record<PropertyKey, never>; Returns: number }
      get_profile_labor_rate: { Args: { _user_id: string }; Returns: number }
      get_sku_speed_suggestion: {
        Args: { _days?: number; _line_id: string; _sku_id: string }
        Returns: Json
      }
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_action: {
        Args: {
          _action: string
          _baseline: Database["public"]["Enums"]["app_role"][]
          _uid: string
        }
        Returns: boolean
      }
      has_any_role: {
        Args: {
          _roles: Database["public"]["Enums"]["app_role"][]
          _user_id: string
        }
        Returns: boolean
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      import_itouch_cycles: {
        Args: { p_rows: Json; p_source: string }
        Returns: Json
      }
      import_production_rows: { Args: { _rows: Json }; Returns: Json }
      import_rag_plan_workbook: {
        Args: { _inserts?: Json; _updates?: Json }
        Returns: Json
      }
      import_sku_products: { Args: { _rows: Json }; Returns: Json }
      increment_product_quantity: {
        Args: { p_delta: number; p_product_id: string }
        Returns: undefined
      }
      intouch_is_fault_code: { Args: { _code: string }; Returns: boolean }
      is_operator_chat_admin: { Args: { uid: string }; Returns: boolean }
      is_operator_chat_admin_now: { Args: { uid: string }; Returns: boolean }
      is_owner: { Args: { _uid: string }; Returns: boolean }
      is_session_locked: { Args: { _session_id: string }; Returns: boolean }
      leader_scorecard_summary: {
        Args: {
          _from: string
          _leader_id?: string
          _line_id?: string
          _to: string
        }
        Returns: {
          avg_volume_vs_plan: number
          near_misses_per_week: number
          open_capas: number
          pct_weeks_red: number
          rows_missing_hs_data: number
          rows_missing_line: number
          rows_pending_approval: number
          total_lti: number
          total_near_misses: number
          total_overdue_hs_actions: number
          total_reportable: number
          total_unplanned_downtime: number
          weeks_amber: number
          weeks_green: number
          weeks_hs_amber: number
          weeks_hs_red: number
          weeks_overproduction: number
          weeks_quality_red: number
          weeks_recorded: number
          weeks_red: number
          weeks_volume_below_min: number
          weeks_with_fail: number
          weeks_with_fail_without_capa: number
          weeks_with_not_done: number
        }[]
      }
      leader_self_scorecard: {
        Args: { _from: string; _pin: string; _shift?: string; _to: string }
        Returns: Json
      }
      leaders_without_pin: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          id: string
          last_session: string
          name: string
          sessions: number
          shift: string
        }[]
      }
      leave_my_reserve: { Args: { p_request_id: string }; Returns: undefined }
      line_leaders_for: {
        Args: { p_date: string; p_shift: string }
        Returns: {
          lider: string
          linha: string
          turno: string
        }[]
      }
      line_team_board: {
        Args: { p_line_id: string }
        Returns: {
          area_name: string
          area_sort: number
          display_name: string
          employee_name: string
          half_day: boolean
          is_leader: boolean
          note: string
          on_date: string
          sheet_start_time: string
          sheet_tag: string
          shift: string
          status: string
        }[]
      }
      link_employee_account: { Args: { _user_id: string }; Returns: string }
      link_login_to_employee: {
        Args: { p_employee_id: string; p_user_id: string }
        Returns: undefined
      }
      link_me_by_email: {
        Args: Record<PropertyKey, never>
        Returns: {
          active: boolean
          created_at: string
          current_line_id: string | null
          department: string | null
          email: string | null
          employee_ref: string | null
          employment_type: string
          full_name: string
          headcount_area_id: string | null
          id: string
          left_on: string | null
          manager_id: string | null
          notes: string | null
          position: string | null
          sheet_aliases: string | null
          shift_group: string | null
          shift_pattern_id: string | null
          source: string
          started_on: string | null
          timemoto_user_id: string | null
          timemoto_username: string | null
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "employees"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      link_me_by_employee_ref: {
        Args: { p_ref: string }
        Returns: {
          active: boolean
          created_at: string
          current_line_id: string | null
          department: string | null
          email: string | null
          employee_ref: string | null
          employment_type: string
          full_name: string
          headcount_area_id: string | null
          id: string
          left_on: string | null
          manager_id: string | null
          notes: string | null
          position: string | null
          sheet_aliases: string | null
          shift_group: string | null
          shift_pattern_id: string | null
          source: string
          started_on: string | null
          timemoto_user_id: string | null
          timemoto_username: string | null
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "employees"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      link_me_to_employee: {
        Args: { p_employee_id: string }
        Returns: {
          active: boolean
          created_at: string
          current_line_id: string | null
          department: string | null
          email: string | null
          employee_ref: string | null
          employment_type: string
          full_name: string
          headcount_area_id: string | null
          id: string
          left_on: string | null
          manager_id: string | null
          notes: string | null
          position: string | null
          sheet_aliases: string | null
          shift_group: string | null
          shift_pattern_id: string | null
          source: string
          started_on: string | null
          timemoto_user_id: string | null
          timemoto_username: string | null
          updated_at: string
          user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "employees"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      list_active_profile_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
        }[]
      }
      list_dm_admins: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          line_labels: string
          name: string
          user_id: string
        }[]
      }
      list_dm_operators: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          line_labels: string
          name: string
          user_id: string
        }[]
      }
      list_dm_partners: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          line_labels: string
          name: string
          user_id: string
        }[]
      }
      list_engineer_labor_rates: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          labor_rate: number
          name: string
        }[]
      }
      list_engineer_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
        }[]
      }
      list_engineers: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          name: string
        }[]
      }
      list_leaders: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          id: string
          is_active: boolean
          line: string
          lines: string[]
          name: string
        }[]
      }
      list_operator_account_user_ids: {
        Args: Record<PropertyKey, never>
        Returns: {
          email: string
          user_id: string
        }[]
      }
      list_profile_labor_rates: {
        Args: Record<PropertyKey, never>
        Returns: {
          id: string
          labor_rate: number
          name: string
        }[]
      }
      list_tablet_accounts_public: {
        Args: Record<PropertyKey, never>
        Returns: {
          favicon_url: string
          id: string
          label: string
          line_ids: string[]
          line_names: string[]
        }[]
      }
      log_audit_event: {
        Args: {
          _action: string
          _details?: Json
          _entity_id?: string
          _entity_type: string
        }
        Returns: undefined
      }
      log_intouch_status: { Args: Record<PropertyKey, never>; Returns: number }
      log_wo_action: {
        Args: {
          p_action: string
          p_engineer_id: string
          p_engineer_name: string
          p_work_order_id: string
        }
        Returns: undefined
      }
      log_wo_retrigger: {
        Args: { _reason: string; _wo_id: string }
        Returns: Json
      }
      login_link_candidates: { Args: Record<PropertyKey, never>; Returns: Json }
      match_employee_for_user: { Args: { _user_id: string }; Returns: string }
      message_my_supervisor: {
        Args: { p_message: string; p_supervisor?: string }
        Returns: string
      }
      message_overtime_supervisor: {
        Args: { p_message: string; p_request_id: string }
        Returns: string
      }
      move_machine_to_line: {
        Args: { _machine_id: string; _new_line: string; _notes?: string }
        Returns: undefined
      }
      my_attendance: { Args: { p_from: string; p_to: string }; Returns: Json }
      my_board_marks: {
        Args: { p_from: string; p_to: string }
        Returns: {
          arrived_late_at: string
          left_early_at: string
          on_date: string
          overtime_request_id: string
          shift: string
        }[]
      }
      breaks_admin_punch: { Args: { p_at: string; p_employee: string; p_kind: string; p_note: string }; Returns: Json }
      breaks_report: {
        Args: { p_employee?: string; p_from: string; p_to: string }
        Returns: {
          allowance_min: number; board_status: string | null; break_end: string | null; break_start: string; department: string | null
          employee_id: string; end_how: string | null; end_id: string | null; end_note: string | null; full_name: string
          line: string | null; line_kind: string | null; minutes: number; shift: string | null; start_how: string
          start_id: string; start_note: string | null; work_date: string
        }[]
      }
      break_compliance_scan: { Args: { p_days?: number }; Returns: number }
      break_compliance_by_employee: {
        Args: { p_employee?: string; p_from: string; p_to: string }
        Returns: {
          allowance_min: number; basis: string; beyond_end: boolean; department: string | null; effective_end: string; employee_id: string
          end_at: string | null; forgotten: boolean; full_name: string; limit_min: number; minutes: number; near_end: boolean
          open_alerts: number; orig_end: string | null; orig_start: string; corrected: boolean; overtime: boolean; shift_breaks: number
          shift_end: string; shift_start: string; shift_used_min: number; standing: string; start_at: string; start_id: string; work_date: string
        }[]
      }
      can_review_breaks: { Args: { uid: string }; Returns: boolean }
      break_reviewer_candidates: {
        Args: Record<PropertyKey, never>
        Returns: { chosen: boolean; has_push: boolean; name: string; roles: string; user_id: string }[]
      }
      break_occurrence_decide_many: {
        Args: { p_ids: string[]; p_justification: string; p_status: string }
        Returns: Json
      }
      break_compliance_list: {
        Args: { p_employee?: string; p_from: string; p_status?: string; p_to: string }
        Returns: {
          corrections: number; decided_at: string | null; decided_by_name: string | null; department: string | null; detected_at: string
          effective_end: string; employee_id: string; full_name: string; id: string; justification: string | null; kind: string
          latest: Json; original: Json; overtime: boolean; recent_count: number; recurring: boolean; shift_end: string
          shift_start: string; status: string; work_date: string
          decided_automatically: boolean; notified_at: string | null
        }[]
      }
      break_compliance_history: {
        Args: { p_employee?: string; p_limit?: number; p_occurrence?: string }
        Returns: {
          action: string; actor_name: string | null; at: string; details: Json; employee_id: string | null; from_status: string | null
          full_name: string | null; id: string; justification: string | null; occurrence_id: string | null; to_status: string | null
        }[]
      }
      break_occurrence_decide: {
        Args: { p_corrected_end?: string; p_corrected_start?: string; p_id: string; p_justification: string; p_status: string }
        Returns: Json
      }
      breaks_people: { Args: Record<PropertyKey, never>; Returns: { allowance_min: number; department: string | null; full_name: string; has_rota: boolean; id: string; shift_hours: number | null; shift_start: string }[] }
      fob_norm: { Args: { p: string }; Returns: string }
      kiosk_punch: { Args: { p_device?: string; p_fob: string; p_kind: string }; Returns: Json }
      kiosk_whois: { Args: { p_fob: string }; Returns: Json }
      kiosk_pin_is_set: { Args: Record<PropertyKey, never>; Returns: boolean }
      kiosk_unlock: { Args: { p_pin: string }; Returns: boolean }
      breaks_set_kiosk_pin: { Args: { p_pin: string | null }; Returns: undefined }
      my_kiosk_station: { Args: Record<PropertyKey, never>; Returns: string | null }
      breaks_set_kiosk_login_station: { Args: { p_user: string; p_station: string | null }; Returns: undefined }
      breaks_set_timemoto_id: { Args: { p_employee: string; p_id: string | null }; Returns: undefined }
      breaks_timemoto_ids: { Args: Record<PropertyKey, never>; Returns: { employee_id: string; timemoto_user_id: string }[] }
      breaks_kiosk_logins: { Args: Record<PropertyKey, never>; Returns: { user_id: string; email: string; station: string | null }[] }
      my_break_status: { Args: Record<PropertyKey, never>; Returns: Json }
      my_employee_id: { Args: Record<PropertyKey, never>; Returns: string }
      my_overtime_block: {
        Args: Record<PropertyKey, never>
        Returns: {
          blocked_until: string
          on_date: string
          reason: string
        }[]
      }
      my_overtime_clashes: {
        Args: Record<PropertyKey, never>
        Returns: {
          reason: string
          request_id: string
        }[]
      }
      my_overtime_identity: {
        Args: Record<PropertyKey, never>
        Returns: {
          department: string
          full_name: string
          id: string
          shift_group: string
        }[]
      }
      my_supervisor: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          user_id: string
        }[]
      }
      overtime_ask_notified: {
        Args: { p_request_id: string }
        Returns: string[]
      }
      overtime_audit_actor: {
        Args: { p_employee_id: string; p_uid: string }
        Returns: {
          actor_kind: string
          actor_name: string
          actor_role: string
          source: string
        }[]
      }
      overtime_audit_decision_event: {
        Args: { p_new: string; p_old: string }
        Returns: string
      }
      overtime_audit_diff: {
        Args: { p_keys: string[]; p_new: Json; p_old: Json }
        Returns: {
          new_value: Json
          old_value: Json
        }[]
      }
      overtime_audit_outcome_event: {
        Args: { p_outcome: string }
        Returns: string
      }
      overtime_audit_write: {
        Args: {
          p_actor?: string
          p_at?: string
          p_employee_id: string
          p_event: string
          p_new: Json
          p_note: string
          p_old: Json
          p_request_id: string
          p_response_id: string
          p_source?: string
        }
        Returns: undefined
      }
      overtime_block_for: {
        Args: { p_employee_id: string }
        Returns: {
          blocked_until: string
          on_date: string
          reason: string
        }[]
      }
      overtime_board_apply: {
        Args: {
          p_accepted: boolean
          p_employee_id: string
          p_request_id: string
        }
        Returns: undefined
      }
      overtime_board_shift: {
        Args: { p_on_date: string; p_starts_at: string }
        Returns: string
      }
      overtime_book_waiting_yeses: {
        Args: Record<PropertyKey, never>
        Returns: Record<string, unknown>
      }
      overtime_booking_facts: {
        Args: { p_response_id: string }
        Returns: Record<string, unknown>
      }
      overtime_booking_notice_send: {
        Args: { p_id: string; p_now?: string }
        Returns: string
      }
      overtime_booking_notice_text: {
        Args: { p_kind: string; p_now: string; p_request_id: string }
        Returns: Record<string, unknown>
      }
      overtime_booking_notices_plan: {
        Args: { p_confirm?: boolean; p_now?: string; p_response_id: string }
        Returns: undefined
      }
      overtime_booking_notices_run: {
        Args: { p_now?: string }
        Returns: number
      }
      overtime_booking_notices_settle: {
        Args: { p_now?: string }
        Returns: number
      }
      overtime_booking_push_answer: {
        Args: { p_request: number }
        Returns: Record<string, unknown>
      }
      overtime_notify_targets: {
        Args: { p_request_id: string }
        Returns: {
          employee_id: string
          user_id: string
        }[]
      }
      overtime_places: {
        Args: { p_request_ids: string[] }
        Returns: {
          headcount: number
          request_id: string
          taken: number
        }[]
      }
      overtime_places_taken: { Args: { p_request_id: string }; Returns: number }
      overtime_push_targets: {
        Args: { p_employee_ids?: string[]; p_request_id: string }
        Returns: string[]
      }
      overtime_reliability: {
        Args: { p_month?: string }
        Returns: {
          absent_this_month: number
          blocked_until: string
          employee_id: string
          ot_accepted_60d: number
          ot_attended_60d: number
          sick_this_month: number
        }[]
      }
      overtime_reminders_due: { Args: { p_now?: string }; Returns: number }
      overtime_rest_short: {
        Args: {
          p_a_from: string
          p_a_to: string
          p_b_from: string
          p_b_to: string
          p_rest_hours: number
        }
        Returns: boolean
      }
      overtime_roster: {
        Args: Record<PropertyKey, never>
        Returns: {
          department: string
          full_name: string
          id: string
          shift_group: string
        }[]
      }
      overtime_schedule_clash: {
        Args: { p_employee_id: string; p_request_id: string }
        Returns: string
      }
      overtime_schedule_clashes: {
        Args: { p_request_ids: string[] }
        Returns: {
          employee_id: string
          reason: string
          request_id: string
        }[]
      }
      overtime_unlinked_names: {
        Args: Record<PropertyKey, never>
        Returns: {
          department: string
          full_name: string
          id: string
          shift_group: string
        }[]
      }
      pair_device: {
        Args: { _label?: string; _line_id: string; _token: string }
        Returns: undefined
      }
      pair_device_lines: {
        Args: { _label?: string; _line_ids: string[]; _token: string }
        Returns: undefined
      }
      person_name_case: { Args: { raw: string }; Returns: string }
      person_name_tokens: { Args: { _name: string }; Returns: string[] }
      production_downtime_shift_end: {
        Args: { _occurred_date: string; _shift: string }
        Returns: string
      }
      publish_announcement: {
        Args: {
          p_body: string
          p_category: string
          p_department?: string
          p_expires_at?: string
          p_image_path?: string
          p_requires_ack?: boolean
          p_shift_group?: string
          p_title: string
          p_urgent?: boolean
        }
        Returns: string
      }
      push_coverage: {
        Args: Record<PropertyKey, never>
        Returns: {
          last_registered: string
          phones: number
          platforms: string[]
          user_id: string
        }[]
      }
      rag_actual_from_floor: {
        Args: { _date: string; _line: string; _shift: string }
        Returns: number
      }
      rag_plan_history: {
        Args: { _entry_ids: string[] }
        Returns: {
          after_qty: number
          before_qty: number
          changed_at: string
          entry_id: string
          kind: string
          sku_code: string
          sku_name: string
          user_name: string
        }[]
      }
      read_announcement: {
        Args: { p_acknowledge?: boolean; p_id: string }
        Returns: undefined
      }
      rebook_my_overtime: {
        Args: { p_request_id: string }
        Returns: {
          answer: string
          answered_at: string
          answered_for_date: string | null
          answered_for_ends_at: string | null
          answered_for_starts_at: string | null
          decided_at: string | null
          decided_by: string | null
          decision: string | null
          employee_id: string
          id: string
          request_id: string
        }
        SetofOptions: {
          from: "*"
          to: "overtime_responses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      receive_purchase_order: { Args: { _po_id: string }; Returns: Json }
      record_overtime_outcome: {
        Args: { p_note?: string; p_outcome: string; p_response_id: string }
        Returns: {
          promoted_employee_id: string
          promoted_response_id: string
        }[]
      }
      refresh_site_banner: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      register_push_subscription: {
        Args: {
          p_auth: string
          p_endpoint: string
          p_p256dh: string
          p_user_agent?: string
        }
        Returns: undefined
      }
      reject_wo: { Args: { _reason: string; _wo_id: string }; Returns: Json }
      reopen_wo_as_recurrence: {
        Args: { _reason: string; _wo_id: string }
        Returns: Json
      }
      reopen_wo_recurrence: {
        Args: { _reason: string; _wo_id: string }
        Returns: Json
      }
      restore_item_skus_from_backup: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      restore_remaining_null_skus: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      restore_sku_products_from_backup: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      rls_tirar_snapshot: {
        Args: { _momento: string; _tabelas: string[] }
        Returns: undefined
      }
      save_production_items: {
        Args: { p_items: Json; p_session_id: string }
        Returns: Json
      }
      save_session_notes: {
        Args: { _notes: string; _session_id: string }
        Returns: undefined
      }
      save_smart_target_forecasts: {
        Args: { p_date: string; p_rows: Json; p_shift: string }
        Returns: Json
      }
      save_smart_target_queue: {
        Args: { p_date: string; p_rows: Json; p_shift: string }
        Returns: Json
      }
      scorecard_derived_volume: {
        Args: { _leader_id?: string; _line_id: string; _week_ending: string }
        Returns: {
          actual_volume: number
          planned_volume: number
          source_label: string
          unplanned_downtime_minutes: number
        }[]
      }
      scorecard_doc_score: {
        Args: {
          _checks: Database["public"]["Enums"]["scorecard_check_status"][]
        }
        Returns: number
      }
      scorecard_hs_evaluate: {
        Args: {
          _first_aid: number
          _lti: number
          _near_min: number
          _near_misses: number
          _obs_min: number
          _overdue: number
          _ppe: number
          _ppe_min: number
          _reportable: number
          _safety_obs: number
          _toolbox: number
          _toolbox_min: number
          _train_green: number
          _train_red: number
          _training: number
        }
        Returns: Database["public"]["CompositeTypes"]["scorecard_hs_eval"]
        SetofOptions: {
          from: "*"
          to: "scorecard_hs_eval"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      scorecard_month_label: { Args: { _d: string }; Returns: string }
      scorecard_overall_rag: {
        Args: { _hs_rag: string; _quality_rag: string; _volume_rag: string }
        Returns: string
      }
      scorecard_pct_label: { Args: { _pct: number }; Returns: string }
      scorecard_prod_score: {
        Args: {
          _amber_min: number
          _green_max: number
          _green_min: number
          _over_band: number
          _over_penalty: number
          _pct: number
          _vol_zero: number
        }
        Returns: number
      }
      scorecard_qual_score: {
        Args: {
          _checks: Database["public"]["Enums"]["scorecard_check_status"][]
          _penalty: number
        }
        Returns: number
      }
      scorecard_quality_fail_type: {
        Args: {
          _checks: Database["public"]["Enums"]["scorecard_check_status"][]
        }
        Returns: string
      }
      scorecard_quality_gate_counts: {
        Args: { _labels: string[]; _root_cause: string }
        Returns: boolean
      }
      scorecard_quality_rag: {
        Args: {
          _checks: Database["public"]["Enums"]["scorecard_check_status"][]
        }
        Returns: string
      }
      scorecard_quarter_label: { Args: { _d: string }; Returns: string }
      scorecard_safety_counts: {
        Args: { _leader_id: string; _line: string; _week_ending: string }
        Returns: {
          first_aid_cases: number
          lost_time_injuries: number
          near_misses_reported: number
          overdue_hs_actions: number
          reportable_accidents: number
          rows_missing_attribution: number
          safety_observations_done: number
          toolbox_talks_done: number
        }[]
      }
      scorecard_score_evaluate: {
        Args: {
          _amber_min: number
          _cap_gate: number
          _cap_hs_amber: number
          _cap_not_done: number
          _checks: Database["public"]["Enums"]["scorecard_check_status"][]
          _fail_penalty: number
          _green_max: number
          _green_min: number
          _hs_rag: string
          _lti: number
          _over_band: number
          _over_penalty: number
          _reportable: number
          _vol_zero: number
          _volume_pct: number
          _w_doc: number
          _w_prod: number
          _w_qual: number
        }
        Returns: Database["public"]["CompositeTypes"]["scorecard_score_eval"]
        SetofOptions: {
          from: "*"
          to: "scorecard_score_eval"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      scorecard_score_label: { Args: { _n: number }; Returns: string }
      scorecard_volume_pct_adjusted: {
        Args: {
          _actual: number
          _downtime: number
          _planned: number
          _prod_minutes: number
        }
        Returns: number
      }
      scorecard_volume_rag: {
        Args: {
          _amber_min: number
          _green_max: number
          _green_min: number
          _pct: number
        }
        Returns: string
      }
      scorecard_week_board: {
        Args: { _week_ending: string }
        Returns: {
          cap_applied: boolean
          cap_reason: string
          capa_required: boolean
          entry_id: string
          hs_rag: string
          leader_id: string
          leader_name: string
          line_id: string
          line_name: string
          overall_rag: string
          quality_rag: string
          rag_driver: string
          score_bruto: number
          score_final: number
          shifts_led: number
          state: string
          volume_rag: string
        }[]
      }
      scoring_version_at: { Args: { _on: string }; Returns: number }
      scoring_version_open: { Args: { _note?: string }; Returns: number }
      scoring_version_snapshot: {
        Args: { _version_id: number }
        Returns: undefined
      }
      self_signup_role: { Args: Record<PropertyKey, never>; Returns: string }
      session_write_deadline: {
        Args: { _session_date: string; _shift: string }
        Returns: string
      }
      set_admin_pin: { Args: { _new_pin: string }; Returns: undefined }
      set_avatar: {
        Args: { p_path: string; p_user?: string }
        Returns: undefined
      }
      set_employee_supervisors: {
        Args: { p_employee: string; p_supervisors: string[] }
        Returns: undefined
      }
      set_engineer_pin: {
        Args: { _new_pin: string; _user_id: string }
        Returns: undefined
      }
      set_engineer_pin_standalone: {
        Args: { _engineer_id: string; _new_pin: string }
        Returns: undefined
      }
      set_intouch_sync_enabled: {
        Args: { _enabled: boolean; _pin: string }
        Returns: boolean
      }
      set_own_engineer_pin: { Args: { _new_pin: string }; Returns: undefined }
      set_shift_password: {
        Args: { _password: string; _shift_code: string }
        Returns: undefined
      }
      shift_password_is_set: { Args: { _shift_code: string }; Returns: boolean }
      signup_invite_code: { Args: Record<PropertyKey, never>; Returns: string }
      smart_target_line_targets: {
        Args: { p_date: string; p_shift: string }
        Returns: {
          expected_per_hour: number
          expected_total: number
          frozen_at: string
          held_back: boolean
          jobs: Json
          line: number
          notes: Json
          source: string
          status: string
        }[]
      }
      snapshot_sku_products: { Args: Record<PropertyKey, never>; Returns: Json }
      supervisor_login_of: { Args: { p_employee: string }; Returns: string }
      supervisor_logins_of: {
        Args: { p_employee: string }
        Returns: {
          login: string
          ord: number
        }[]
      }
      swap_my_overtime: {
        Args: { p_from: string; p_note?: string; p_to: string }
        Returns: {
          outcome: string
          promoted_employee_id: string
          promoted_response_id: string
        }[]
      }
      touch_device: { Args: { _token: string }; Returns: undefined }
      touch_last_seen: { Args: Record<PropertyKey, never>; Returns: undefined }
      unlink_login_from_employee: {
        Args: { p_employee_id: string }
        Returns: undefined
      }
      unpair_device: { Args: { _device_id: string }; Returns: undefined }
      update_leader:
        | {
            Args: {
              _active?: boolean
              _id: string
              _name?: string
              _pin?: string
            }
            Returns: undefined
          }
        | {
            Args: {
              _active?: boolean
              _id: string
              _lines?: string[]
              _name?: string
              _pin?: string
            }
            Returns: undefined
          }
      verify_admin_pin: { Args: { _pin: string }; Returns: boolean }
      verify_admin_pin_with_lockout: { Args: { _pin: string }; Returns: Json }
      verify_engineer_pin: {
        Args: { _pin: string; _user_id: string }
        Returns: boolean
      }
      verify_engineer_pin_with_lockout: {
        Args: { _pin: string }
        Returns: Json
      }
      verify_pin_by_code: {
        Args: { _pin: string }
        Returns: {
          engineer_id: string
          engineer_name: string
        }[]
      }
      verify_pin_with_lockout: { Args: { _pin: string }; Returns: Json }
      verify_shift_password: {
        Args: { _password: string; _shift_code: string }
        Returns: boolean
      }
      verify_target_pin: { Args: { _pin: string }; Returns: boolean }
      withdraw_announcement: { Args: { p_id: string }; Returns: undefined }
      wo_downtime_seconds: { Args: { _wo: string }; Returns: number }
      wo_total_pause_seconds: { Args: { _wo_id: string }; Returns: number }
      work_order_access_hint: { Args: { _wo_id: string }; Returns: Json }
    }
    Enums: {
      action_domain: "quality" | "safety"
      app_role:
        | "admin"
        | "engineer"
        | "operator"
        | "manager"
        | "viewer"
        | "maintenance_manager"
        | "co_engineer"
        | "supervisor"
        | "planner"
        | "warehouse"
        | "quality_supervisor"
        | "production_office_admin"
        | "employee"
        | "kiosk"
      machine_category: "line_fixed" | "line_mobile" | "support"
      mobile_asset_type: "printer" | "bag_sealer"
      po_status: "draft" | "sent" | "received" | "cancelled"
      safety_kind:
        | "lost_time_injury"
        | "reportable_accident"
        | "first_aid"
        | "near_miss"
        | "safety_observation"
        | "toolbox_talk"
        | "ppe_breach"
      scorecard_capa_status:
        | "Aberta"
        | "Em Andamento"
        | "Concluida"
        | "Verificada"
      scorecard_check_status: "Pass" | "Fail" | "Not Done"
      scorecard_downtime_reason:
        | "Quebra"
        | "Falta de Materia Prima"
        | "Troca de Mix"
        | "Falta de Pessoal"
        | "Outro"
        | "NA"
      scorecard_volume_source: "derivado" | "manual"
      wo_status:
        | "open"
        | "in_progress"
        | "completed"
        | "force_closed"
        | "received"
        | "arrived"
        | "finished"
        | "closed"
        | "rejected"
    }
    CompositeTypes: {
      scorecard_hs_eval: {
        rag: string | null
        drivers: string[] | null
      }
      scorecard_score_eval: {
        prod_score: number | null
        qual_score: number | null
        doc_score: number | null
        score_bruto: number | null
        score_final: number | null
        cap_reason: string | null
      }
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
      action_domain: ["quality", "safety"],
      app_role: [
        "admin",
        "engineer",
        "operator",
        "manager",
        "viewer",
        "maintenance_manager",
        "co_engineer",
        "supervisor",
        "planner",
        "warehouse",
        "quality_supervisor",
        "production_office_admin",
        "employee",
        "kiosk",
      ],
      machine_category: ["line_fixed", "line_mobile", "support"],
      mobile_asset_type: ["printer", "bag_sealer"],
      po_status: ["draft", "sent", "received", "cancelled"],
      safety_kind: [
        "lost_time_injury",
        "reportable_accident",
        "first_aid",
        "near_miss",
        "safety_observation",
        "toolbox_talk",
        "ppe_breach",
      ],
      scorecard_capa_status: [
        "Aberta",
        "Em Andamento",
        "Concluida",
        "Verificada",
      ],
      scorecard_check_status: ["Pass", "Fail", "Not Done"],
      scorecard_downtime_reason: [
        "Quebra",
        "Falta de Materia Prima",
        "Troca de Mix",
        "Falta de Pessoal",
        "Outro",
        "NA",
      ],
      scorecard_volume_source: ["derivado", "manual"],
      wo_status: [
        "open",
        "in_progress",
        "completed",
        "force_closed",
        "received",
        "arrived",
        "finished",
        "closed",
        "rejected",
      ],
    },
  },
} as const

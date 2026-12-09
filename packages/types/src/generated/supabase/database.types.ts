export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      _prisma_migrations: {
        Row: {
          applied_steps_count: number
          checksum: string
          finished_at: string | null
          id: string
          logs: string | null
          migration_name: string
          rolled_back_at: string | null
          started_at: string
        }
        Insert: {
          applied_steps_count?: number
          checksum: string
          finished_at?: string | null
          id: string
          logs?: string | null
          migration_name: string
          rolled_back_at?: string | null
          started_at?: string
        }
        Update: {
          applied_steps_count?: number
          checksum?: string
          finished_at?: string | null
          id?: string
          logs?: string | null
          migration_name?: string
          rolled_back_at?: string | null
          started_at?: string
        }
        Relationships: []
      }
      access_allowlist: {
        Row: {
          allowed_project_ids: Json | null
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          kind: Database["public"]["Enums"]["AccessAllowlistKind"]
          label: string | null
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by: string | null
          value: string
        }
        Insert: {
          allowed_project_ids?: Json | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          kind: Database["public"]["Enums"]["AccessAllowlistKind"]
          label?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by?: string | null
          value: string
        }
        Update: {
          allowed_project_ids?: Json | null
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          kind?: Database["public"]["Enums"]["AccessAllowlistKind"]
          label?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at?: string
          updated_by?: string | null
          value?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_allowlist_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "access_allowlist_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      access_requests: {
        Row: {
          created_at: string
          id: string
          kind: Database["public"]["Enums"]["AccessRequestKind"]
          last_requested_at: string
          message: string
          request_count: number
          requested_project_keys: Json | null
          requester_email: string
          requester_name: string | null
          resolved_at: string | null
          resolved_by: string | null
          status: Database["public"]["Enums"]["AccessRequestStatus"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["AccessRequestKind"]
          last_requested_at?: string
          message: string
          request_count?: number
          requested_project_keys?: Json | null
          requester_email: string
          requester_name?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["AccessRequestStatus"]
          updated_at: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: Database["public"]["Enums"]["AccessRequestKind"]
          last_requested_at?: string
          message?: string
          request_count?: number
          requested_project_keys?: Json | null
          requester_email?: string
          requester_name?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          status?: Database["public"]["Enums"]["AccessRequestStatus"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "access_requests_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      activities: {
        Row: {
          action: Database["public"]["Enums"]["ActivityAction"]
          actor_id: string | null
          created_at: string
          field: string | null
          id: string
          meta: Json | null
          new_value: string | null
          old_value: string | null
          work_item_id: string
        }
        Insert: {
          action: Database["public"]["Enums"]["ActivityAction"]
          actor_id?: string | null
          created_at?: string
          field?: string | null
          id?: string
          meta?: Json | null
          new_value?: string | null
          old_value?: string | null
          work_item_id: string
        }
        Update: {
          action?: Database["public"]["Enums"]["ActivityAction"]
          actor_id?: string | null
          created_at?: string
          field?: string | null
          id?: string
          meta?: Json | null
          new_value?: string | null
          old_value?: string | null
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activities_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "activities_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      attachments: {
        Row: {
          created_at: string
          created_by: string | null
          file_name: string
          file_size: number
          id: string
          mime_type: string
          status: Database["public"]["Enums"]["RecordStatus"]
          storage_path: string
          updated_at: string
          updated_by: string | null
          uploader_id: string
          work_item_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          file_name: string
          file_size: number
          id?: string
          mime_type: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          storage_path: string
          updated_at: string
          updated_by?: string | null
          uploader_id: string
          work_item_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          file_name?: string
          file_size?: number
          id?: string
          mime_type?: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          storage_path?: string
          updated_at?: string
          updated_by?: string | null
          uploader_id?: string
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "attachments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_uploader_id_fkey"
            columns: ["uploader_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attachments_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      chart_shares: {
        Row: {
          chart_id: string
          created_at: string
          created_by: string | null
          id: string
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          chart_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          chart_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chart_shares_chart_id_fkey"
            columns: ["chart_id"]
            isOneToOne: false
            referencedRelation: "charts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chart_shares_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chart_shares_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chart_shares_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      charts: {
        Row: {
          board_json: Json
          created_at: string
          created_by: string | null
          dashboard_sort_order: number
          description: string | null
          id: string
          owner_id: string
          show_on_dashboard: boolean
          status: Database["public"]["Enums"]["RecordStatus"]
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          board_json?: Json
          created_at?: string
          created_by?: string | null
          dashboard_sort_order?: number
          description?: string | null
          id?: string
          owner_id: string
          show_on_dashboard?: boolean
          status?: Database["public"]["Enums"]["RecordStatus"]
          title: string
          updated_at: string
          updated_by?: string | null
        }
        Update: {
          board_json?: Json
          created_at?: string
          created_by?: string | null
          dashboard_sort_order?: number
          description?: string | null
          id?: string
          owner_id?: string
          show_on_dashboard?: boolean
          status?: Database["public"]["Enums"]["RecordStatus"]
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "charts_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charts_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "charts_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_agent_skills: {
        Row: {
          agent_id: string
          created_at: string
          enabled: boolean
          id: string
          skill_id: string
          updated_at: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          enabled?: boolean
          id?: string
          skill_id: string
          updated_at: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          enabled?: boolean
          id?: string
          skill_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_agent_skills_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "chat_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_agent_skills_skill_id_fkey"
            columns: ["skill_id"]
            isOneToOne: false
            referencedRelation: "chat_skills"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_agent_tools: {
        Row: {
          agent_id: string
          created_at: string
          enabled: boolean
          id: string
          tool_id: string
          updated_at: string
        }
        Insert: {
          agent_id: string
          created_at?: string
          enabled?: boolean
          id?: string
          tool_id: string
          updated_at: string
        }
        Update: {
          agent_id?: string
          created_at?: string
          enabled?: boolean
          id?: string
          tool_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_agent_tools_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "chat_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_agent_tools_tool_id_fkey"
            columns: ["tool_id"]
            isOneToOne: false
            referencedRelation: "chat_tools"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_agents: {
        Row: {
          autonomy: Database["public"]["Enums"]["ChatAgentAutonomy"]
          avatar_seed: string
          avatar_style: string
          created_at: string
          created_by: string | null
          description: string
          forked_from_id: string | null
          id: string
          instructions: string
          is_default: boolean
          key: string | null
          name: string
          owner_id: string | null
          status: Database["public"]["Enums"]["RecordStatus"]
          tagline: string
          title: string
          updated_at: string
          updated_by: string | null
          version: number
        }
        Insert: {
          autonomy?: Database["public"]["Enums"]["ChatAgentAutonomy"]
          avatar_seed?: string
          avatar_style?: string
          created_at?: string
          created_by?: string | null
          description?: string
          forked_from_id?: string | null
          id?: string
          instructions: string
          is_default?: boolean
          key?: string | null
          name: string
          owner_id?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          tagline?: string
          title: string
          updated_at: string
          updated_by?: string | null
          version?: number
        }
        Update: {
          autonomy?: Database["public"]["Enums"]["ChatAgentAutonomy"]
          avatar_seed?: string
          avatar_style?: string
          created_at?: string
          created_by?: string | null
          description?: string
          forked_from_id?: string | null
          id?: string
          instructions?: string
          is_default?: boolean
          key?: string | null
          name?: string
          owner_id?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          tagline?: string
          title?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "chat_agents_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_agents_forked_from_id_fkey"
            columns: ["forked_from_id"]
            isOneToOne: false
            referencedRelation: "chat_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_agents_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_agents_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_attachments: {
        Row: {
          conversation_id: string | null
          created_at: string
          expires_at: string | null
          file_name: string
          file_size: number
          id: string
          mime_type: string
          status: Database["public"]["Enums"]["RecordStatus"]
          storage_path: string
          updated_at: string
          user_id: string
        }
        Insert: {
          conversation_id?: string | null
          created_at?: string
          expires_at?: string | null
          file_name: string
          file_size: number
          id?: string
          mime_type: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          storage_path: string
          updated_at: string
          user_id: string
        }
        Update: {
          conversation_id?: string | null
          created_at?: string
          expires_at?: string | null
          file_name?: string
          file_size?: number
          id?: string
          mime_type?: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          storage_path?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_attachments_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "chat_conversations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_attachments_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_conversations: {
        Row: {
          agent_id: string | null
          created_at: string
          id: string
          is_processing: boolean
          kind: Database["public"]["Enums"]["ChatConversationKind"]
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          agent_id?: string | null
          created_at?: string
          id?: string
          is_processing?: boolean
          kind?: Database["public"]["Enums"]["ChatConversationKind"]
          title?: string
          updated_at: string
          user_id: string
        }
        Update: {
          agent_id?: string | null
          created_at?: string
          id?: string
          is_processing?: boolean
          kind?: Database["public"]["Enums"]["ChatConversationKind"]
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_conversations_agent_id_fkey"
            columns: ["agent_id"]
            isOneToOne: false
            referencedRelation: "chat_agents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_conversations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_skills: {
        Row: {
          created_at: string
          description: string
          id: string
          key: string
          label: string
          sort_order: number
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string
          id?: string
          key: string
          label: string
          sort_order?: number
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          key?: string
          label?: string
          sort_order?: number
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at?: string
        }
        Relationships: []
      }
      chat_tools: {
        Row: {
          created_at: string
          description: string
          id: string
          instruction: string | null
          key: string
          label: string
          sort_order: number
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string
          id?: string
          instruction?: string | null
          key: string
          label: string
          sort_order?: number
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          instruction?: string | null
          key?: string
          label?: string
          sort_order?: number
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at?: string
        }
        Relationships: []
      }
      comments: {
        Row: {
          author_id: string
          content: Json
          created_at: string
          created_by: string | null
          edited: boolean
          id: string
          parent_id: string | null
          reactions: Json
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by: string | null
          work_item_id: string
        }
        Insert: {
          author_id: string
          content: Json
          created_at?: string
          created_by?: string | null
          edited?: boolean
          id?: string
          parent_id?: string | null
          reactions?: Json
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by?: string | null
          work_item_id: string
        }
        Update: {
          author_id?: string
          content?: Json
          created_at?: string
          created_by?: string | null
          edited?: boolean
          id?: string
          parent_id?: string | null
          reactions?: Json
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at?: string
          updated_by?: string | null
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "comments_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "comments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comments_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      integrations: {
        Row: {
          catalog_id: string
          category: Database["public"]["Enums"]["IntegrationCategory"]
          config: Json
          created_at: string
          created_by: string | null
          id: string
          is_default: boolean
          name: string
          provider: string
          scope: Database["public"]["Enums"]["IntegrationScope"]
          sort_order: number
          status: Database["public"]["Enums"]["IntegrationStatus"]
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          catalog_id: string
          category: Database["public"]["Enums"]["IntegrationCategory"]
          config?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          is_default?: boolean
          name: string
          provider: string
          scope?: Database["public"]["Enums"]["IntegrationScope"]
          sort_order?: number
          status?: Database["public"]["Enums"]["IntegrationStatus"]
          updated_at: string
          updated_by?: string | null
        }
        Update: {
          catalog_id?: string
          category?: Database["public"]["Enums"]["IntegrationCategory"]
          config?: Json
          created_at?: string
          created_by?: string | null
          id?: string
          is_default?: boolean
          name?: string
          provider?: string
          scope?: Database["public"]["Enums"]["IntegrationScope"]
          sort_order?: number
          status?: Database["public"]["Enums"]["IntegrationStatus"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "integrations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integrations_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          message: string
          read_status: boolean
          related_item_id: string | null
          status: Database["public"]["Enums"]["RecordStatus"]
          type: Database["public"]["Enums"]["NotificationType"]
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          message: string
          read_status?: boolean
          related_item_id?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          type: Database["public"]["Enums"]["NotificationType"]
          updated_at: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          message?: string
          read_status?: boolean
          related_item_id?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          type?: Database["public"]["Enums"]["NotificationType"]
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      project_integration_bindings: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          integration_id: string
          is_default_for_project: boolean
          project_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          integration_id: string
          is_default_for_project?: boolean
          project_id: string
          updated_at: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          integration_id?: string
          is_default_for_project?: boolean
          project_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "project_integration_bindings_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_integration_bindings_integration_id_fkey"
            columns: ["integration_id"]
            isOneToOne: false
            referencedRelation: "integrations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_integration_bindings_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_integration_bindings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      project_management_connections: {
        Row: {
          access_token_enc: string | null
          access_token_expires_at: string | null
          created_at: string
          display_label: string | null
          external_id: string
          id: string
          provider_config: Json
          refresh_token_enc: string
          scopes: string
          status: Database["public"]["Enums"]["ProjectManagementConnectionStatus"]
          updated_at: string
          user_id: string
          vendor: Database["public"]["Enums"]["ProjectManagementVendor"]
        }
        Insert: {
          access_token_enc?: string | null
          access_token_expires_at?: string | null
          created_at?: string
          display_label?: string | null
          external_id: string
          id?: string
          provider_config?: Json
          refresh_token_enc: string
          scopes: string
          status?: Database["public"]["Enums"]["ProjectManagementConnectionStatus"]
          updated_at: string
          user_id: string
          vendor: Database["public"]["Enums"]["ProjectManagementVendor"]
        }
        Update: {
          access_token_enc?: string | null
          access_token_expires_at?: string | null
          created_at?: string
          display_label?: string | null
          external_id?: string
          id?: string
          provider_config?: Json
          refresh_token_enc?: string
          scopes?: string
          status?: Database["public"]["Enums"]["ProjectManagementConnectionStatus"]
          updated_at?: string
          user_id?: string
          vendor?: Database["public"]["Enums"]["ProjectManagementVendor"]
        }
        Relationships: [
          {
            foreignKeyName: "project_management_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      project_members: {
        Row: {
          created_at: string
          created_by: string | null
          project_id: string
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          project_id: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          project_id?: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_members_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "project_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          attributes_config: Json | null
          cover_picture: string | null
          created_at: string
          created_by: string | null
          deleted_at: string | null
          description: string | null
          end_date: string | null
          figma_url: string | null
          id: string
          key: string
          last_work_item_number: number
          logo_url: string | null
          name: string
          owner_id: string
          pm_connection_id: string | null
          pm_external: Json | null
          start_date: string | null
          status: Database["public"]["Enums"]["ProjectStatus"]
          updated_at: string
          updated_by: string | null
          vc_connection_id: string | null
          vc_external: Json | null
          workflow_config: Json | null
        }
        Insert: {
          attributes_config?: Json | null
          cover_picture?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          figma_url?: string | null
          id?: string
          key: string
          last_work_item_number?: number
          logo_url?: string | null
          name: string
          owner_id: string
          pm_connection_id?: string | null
          pm_external?: Json | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["ProjectStatus"]
          updated_at: string
          updated_by?: string | null
          vc_connection_id?: string | null
          vc_external?: Json | null
          workflow_config?: Json | null
        }
        Update: {
          attributes_config?: Json | null
          cover_picture?: string | null
          created_at?: string
          created_by?: string | null
          deleted_at?: string | null
          description?: string | null
          end_date?: string | null
          figma_url?: string | null
          id?: string
          key?: string
          last_work_item_number?: number
          logo_url?: string | null
          name?: string
          owner_id?: string
          pm_connection_id?: string | null
          pm_external?: Json | null
          start_date?: string | null
          status?: Database["public"]["Enums"]["ProjectStatus"]
          updated_at?: string
          updated_by?: string | null
          vc_connection_id?: string | null
          vc_external?: Json | null
          workflow_config?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "projects_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_pm_connection_id_fkey"
            columns: ["pm_connection_id"]
            isOneToOne: false
            referencedRelation: "project_management_connections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "projects_vc_connection_id_fkey"
            columns: ["vc_connection_id"]
            isOneToOne: false
            referencedRelation: "version_control_connections"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_view_shares: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by: string | null
          user_id: string
          view_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by?: string | null
          user_id: string
          view_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          view_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "saved_view_shares_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_view_shares_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_view_shares_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_view_shares_view_id_fkey"
            columns: ["view_id"]
            isOneToOne: false
            referencedRelation: "saved_views"
            referencedColumns: ["id"]
          },
        ]
      }
      saved_views: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          owner_id: string
          pathname: string
          project_id: string | null
          resource_id: string | null
          resource_kind: Database["public"]["Enums"]["SavedViewResourceKind"]
          search: string
          status: Database["public"]["Enums"]["RecordStatus"]
          title: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          owner_id: string
          pathname: string
          project_id?: string | null
          resource_id?: string | null
          resource_kind?: Database["public"]["Enums"]["SavedViewResourceKind"]
          search?: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          title: string
          updated_at: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          owner_id?: string
          pathname?: string
          project_id?: string | null
          resource_id?: string | null
          resource_kind?: Database["public"]["Enums"]["SavedViewResourceKind"]
          search?: string
          status?: Database["public"]["Enums"]["RecordStatus"]
          title?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "saved_views_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_views_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_views_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_views_resource_id_fkey"
            columns: ["resource_id"]
            isOneToOne: false
            referencedRelation: "charts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "saved_views_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      sprint_burndown_rollups: {
        Row: {
          bucket_date: string
          estimated_total: number
          project_id: string
          remaining: number | null
          spent: number
          sprint_id: string
        }
        Insert: {
          bucket_date: string
          estimated_total: number
          project_id: string
          remaining?: number | null
          spent?: number
          sprint_id: string
        }
        Update: {
          bucket_date?: string
          estimated_total?: number
          project_id?: string
          remaining?: number | null
          spent?: number
          sprint_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sprint_burndown_rollups_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprint_burndown_rollups_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
        ]
      }
      sprints: {
        Row: {
          created_at: string
          created_by: string | null
          end_date: string
          goal: string | null
          id: string
          name: string
          project_id: string
          slug: string
          start_date: string
          status: Database["public"]["Enums"]["SprintStatus"]
          summary_report: Json | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          end_date: string
          goal?: string | null
          id?: string
          name: string
          project_id: string
          slug: string
          start_date: string
          status?: Database["public"]["Enums"]["SprintStatus"]
          summary_report?: Json | null
          updated_at: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          end_date?: string
          goal?: string | null
          id?: string
          name?: string
          project_id?: string
          slug?: string
          start_date?: string
          status?: Database["public"]["Enums"]["SprintStatus"]
          summary_report?: Json | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sprints_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprints_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sprints_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          allocation: number | null
          capacity: number | null
          created_at: string
          created_by: string | null
          reporting_line: string | null
          role: string | null
          seniority: string | null
          status: Database["public"]["Enums"]["RecordStatus"]
          team_id: string
          updated_at: string
          updated_by: string | null
          user_id: string
        }
        Insert: {
          allocation?: number | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          reporting_line?: string | null
          role?: string | null
          seniority?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          team_id: string
          updated_at: string
          updated_by?: string | null
          user_id: string
        }
        Update: {
          allocation?: number | null
          capacity?: number | null
          created_at?: string
          created_by?: string | null
          reporting_line?: string | null
          role?: string | null
          seniority?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          team_id?: string
          updated_at?: string
          updated_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_reporting_line_fkey"
            columns: ["reporting_line"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          manager_id: string
          name: string
          project_id: string | null
          status: Database["public"]["Enums"]["RecordStatus"]
          tech_stack: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          manager_id: string
          name: string
          project_id?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          tech_stack?: string | null
          updated_at: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          manager_id?: string
          name?: string
          project_id?: string | null
          status?: Database["public"]["Enums"]["RecordStatus"]
          tech_stack?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teams_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_manager_id_fkey"
            columns: ["manager_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      users: {
        Row: {
          active: boolean
          cover_picture: string | null
          created_at: string
          created_by: string | null
          email: string
          id: string
          membership_status: Database["public"]["Enums"]["UserMembershipStatus"]
          name: string
          profile_picture: string | null
          role: Database["public"]["Enums"]["UserRole"]
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          active?: boolean
          cover_picture?: string | null
          created_at?: string
          created_by?: string | null
          email: string
          id: string
          membership_status?: Database["public"]["Enums"]["UserMembershipStatus"]
          name: string
          profile_picture?: string | null
          role?: Database["public"]["Enums"]["UserRole"]
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by?: string | null
        }
        Update: {
          active?: boolean
          cover_picture?: string | null
          created_at?: string
          created_by?: string | null
          email?: string
          id?: string
          membership_status?: Database["public"]["Enums"]["UserMembershipStatus"]
          name?: string
          profile_picture?: string | null
          role?: Database["public"]["Enums"]["UserRole"]
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "users_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "users_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      version_control_connections: {
        Row: {
          access_token_enc: string | null
          access_token_expires_at: string | null
          created_at: string
          display_label: string | null
          external_id: string
          id: string
          provider_config: Json
          refresh_token_enc: string
          scopes: string
          status: Database["public"]["Enums"]["VersionControlConnectionStatus"]
          updated_at: string
          user_id: string
          vendor: Database["public"]["Enums"]["VersionControlVendor"]
        }
        Insert: {
          access_token_enc?: string | null
          access_token_expires_at?: string | null
          created_at?: string
          display_label?: string | null
          external_id: string
          id?: string
          provider_config?: Json
          refresh_token_enc: string
          scopes: string
          status?: Database["public"]["Enums"]["VersionControlConnectionStatus"]
          updated_at: string
          user_id: string
          vendor: Database["public"]["Enums"]["VersionControlVendor"]
        }
        Update: {
          access_token_enc?: string | null
          access_token_expires_at?: string | null
          created_at?: string
          display_label?: string | null
          external_id?: string
          id?: string
          provider_config?: Json
          refresh_token_enc?: string
          scopes?: string
          status?: Database["public"]["Enums"]["VersionControlConnectionStatus"]
          updated_at?: string
          user_id?: string
          vendor?: Database["public"]["Enums"]["VersionControlVendor"]
        }
        Relationships: [
          {
            foreignKeyName: "version_control_connections_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
      job_runs: {
        Row: {
          bullmq_job_id: string | null
          created_at: string
          delivery_id: string | null
          error: string | null
          event_id: string | null
          event_type: string | null
          finished_at: string | null
          id: string
          kind: string
          parent_id: string | null
          payload: Json
          project_id: string | null
          started_at: string | null
          status: string
          updated_at: string
        }
        Insert: {
          bullmq_job_id?: string | null
          created_at?: string
          delivery_id?: string | null
          error?: string | null
          event_id?: string | null
          event_type?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          parent_id?: string | null
          payload?: Json
          project_id?: string | null
          started_at?: string | null
          status: string
          updated_at: string
        }
        Update: {
          bullmq_job_id?: string | null
          created_at?: string
          delivery_id?: string | null
          error?: string | null
          event_id?: string | null
          event_type?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          parent_id?: string | null
          payload?: Json
          project_id?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "job_runs_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "job_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      version_control_branches: {
        Row: {
          created_at: string
          deleted_at: string | null
          head_sha: string | null
          id: string
          name: string
          project_id: string
          repo_name: string
          repo_owner: string
          updated_at: string
          vendor: Database["public"]["Enums"]["VersionControlVendor"]
          work_item_id: string | null
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          head_sha?: string | null
          id?: string
          name: string
          project_id: string
          repo_name: string
          repo_owner: string
          updated_at: string
          vendor?: Database["public"]["Enums"]["VersionControlVendor"]
          work_item_id?: string | null
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          head_sha?: string | null
          id?: string
          name?: string
          project_id?: string
          repo_name?: string
          repo_owner?: string
          updated_at?: string
          vendor?: Database["public"]["Enums"]["VersionControlVendor"]
          work_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "version_control_branches_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "version_control_branches_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      version_control_commits: {
        Row: {
          author_email: string | null
          author_login: string | null
          author_name: string | null
          branch_name: string | null
          committed_at: string | null
          created_at: string
          html_url: string | null
          id: string
          message: string | null
          project_id: string
          repo_name: string
          repo_owner: string
          sha: string
          updated_at: string
          vendor: Database["public"]["Enums"]["VersionControlVendor"]
          work_item_id: string | null
        }
        Insert: {
          author_email?: string | null
          author_login?: string | null
          author_name?: string | null
          branch_name?: string | null
          committed_at?: string | null
          created_at?: string
          html_url?: string | null
          id?: string
          message?: string | null
          project_id: string
          repo_name: string
          repo_owner: string
          sha: string
          updated_at: string
          vendor?: Database["public"]["Enums"]["VersionControlVendor"]
          work_item_id?: string | null
        }
        Update: {
          author_email?: string | null
          author_login?: string | null
          author_name?: string | null
          branch_name?: string | null
          committed_at?: string | null
          created_at?: string
          html_url?: string | null
          id?: string
          message?: string | null
          project_id?: string
          repo_name?: string
          repo_owner?: string
          sha?: string
          updated_at?: string
          vendor?: Database["public"]["Enums"]["VersionControlVendor"]
          work_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "version_control_commits_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "version_control_commits_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      version_control_pull_requests: {
        Row: {
          branch_name: string | null
          created_at: string
          id: string
          pr_number: number
          pr_title: string
          pr_url: string
          repo_name: string
          repo_owner: string
          status: string | null
          updated_at: string
          vendor: Database["public"]["Enums"]["VersionControlVendor"]
          work_item_id: string
        }
        Insert: {
          branch_name?: string | null
          created_at?: string
          id?: string
          pr_number: number
          pr_title: string
          pr_url: string
          repo_name: string
          repo_owner: string
          status?: string | null
          updated_at: string
          vendor?: Database["public"]["Enums"]["VersionControlVendor"]
          work_item_id: string
        }
        Update: {
          branch_name?: string | null
          created_at?: string
          id?: string
          pr_number?: number
          pr_title?: string
          pr_url?: string
          repo_name?: string
          repo_owner?: string
          status?: string | null
          updated_at?: string
          vendor?: Database["public"]["Enums"]["VersionControlVendor"]
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "version_control_pull_requests_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_chart_hierarchy_rollups: {
        Row: {
          assignee_id: string | null
          bucket_date: string
          item_count: number
          parent_id: string | null
          priority: Database["public"]["Enums"]["WorkItemPriority"]
          project_id: string
          sprint_id: string | null
          state_id: string
          status: Database["public"]["Enums"]["WorkItemStatus"]
          status_category: string
          story_points: number
          type: string
          work_item_id: string
          workflow_id: string
        }
        Insert: {
          assignee_id?: string | null
          bucket_date: string
          item_count?: number
          parent_id?: string | null
          priority: Database["public"]["Enums"]["WorkItemPriority"]
          project_id: string
          sprint_id?: string | null
          state_id: string
          status: Database["public"]["Enums"]["WorkItemStatus"]
          status_category: string
          story_points?: number
          type: string
          work_item_id: string
          workflow_id: string
        }
        Update: {
          assignee_id?: string | null
          bucket_date?: string
          item_count?: number
          parent_id?: string | null
          priority?: Database["public"]["Enums"]["WorkItemPriority"]
          project_id?: string
          sprint_id?: string | null
          state_id?: string
          status?: Database["public"]["Enums"]["WorkItemStatus"]
          status_category?: string
          story_points?: number
          type?: string
          work_item_id?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_chart_hierarchy_rollups_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_chart_hierarchy_rollups_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_chart_hierarchy_rollups_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_chart_hierarchy_rollups_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: true
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_chart_rollups: {
        Row: {
          assignee_id: string | null
          bucket_date: string
          grain_key: string
          item_count: number
          priority: Database["public"]["Enums"]["WorkItemPriority"]
          project_id: string
          sprint_id: string | null
          state_id: string
          status: Database["public"]["Enums"]["WorkItemStatus"]
          status_category: string
          type: string
          workflow_id: string
        }
        Insert: {
          assignee_id?: string | null
          bucket_date: string
          grain_key: string
          item_count?: number
          priority: Database["public"]["Enums"]["WorkItemPriority"]
          project_id: string
          sprint_id?: string | null
          state_id: string
          status: Database["public"]["Enums"]["WorkItemStatus"]
          status_category: string
          type: string
          workflow_id: string
        }
        Update: {
          assignee_id?: string | null
          bucket_date?: string
          grain_key?: string
          item_count?: number
          priority?: Database["public"]["Enums"]["WorkItemPriority"]
          project_id?: string
          sprint_id?: string | null
          state_id?: string
          status?: Database["public"]["Enums"]["WorkItemStatus"]
          status_category?: string
          type?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_chart_rollups_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_chart_rollups_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_chart_rollups_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_links: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          link_type: Database["public"]["Enums"]["WorkItemLinkType"]
          project_id: string
          source_id: string
          target_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          link_type?: Database["public"]["Enums"]["WorkItemLinkType"]
          project_id: string
          source_id: string
          target_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          link_type?: Database["public"]["Enums"]["WorkItemLinkType"]
          project_id?: string
          source_id?: string
          target_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_links_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_links_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_links_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_links_target_id_fkey"
            columns: ["target_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_item_worklogs: {
        Row: {
          comment: string | null
          created_at: string
          created_by: string | null
          id: string
          logged_at: string
          logged_hours: number
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by: string | null
          user_id: string
          work_item_id: string
        }
        Insert: {
          comment?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          logged_at?: string
          logged_hours: number
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by?: string | null
          user_id: string
          work_item_id: string
        }
        Update: {
          comment?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          logged_at?: string
          logged_hours?: number
          status?: Database["public"]["Enums"]["RecordStatus"]
          updated_at?: string
          updated_by?: string | null
          user_id?: string
          work_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_item_worklogs_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_item_worklogs_work_item_id_fkey"
            columns: ["work_item_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
        ]
      }
      work_items: {
        Row: {
          assignee_id: string | null
          board_column_id: string | null
          created_at: string
          created_by: string | null
          description: Json | null
          done_at: string | null
          due_date: string | null
          id: string
          labels: Json
          parent_id: string | null
          pm_external: Json | null
          priority: Database["public"]["Enums"]["WorkItemPriority"]
          project_id: string
          record_status: Database["public"]["Enums"]["RecordStatus"]
          reporter_id: string | null
          sprint_id: string | null
          state: Json | null
          state_id: string
          state_workflow_id: string
          status: Database["public"]["Enums"]["WorkItemStatus"]
          status_category: string
          story_points: number | null
          slug: string
          title: string
          type: string
          updated_at: string
          updated_by: string | null
          work_item_number: number
        }
        Insert: {
          assignee_id?: string | null
          board_column_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: Json | null
          done_at?: string | null
          due_date?: string | null
          id?: string
          labels?: Json
          parent_id?: string | null
          pm_external?: Json | null
          priority?: Database["public"]["Enums"]["WorkItemPriority"]
          project_id: string
          record_status?: Database["public"]["Enums"]["RecordStatus"]
          reporter_id?: string | null
          sprint_id?: string | null
          state?: Json | null
          state_id?: string
          state_workflow_id?: string
          status?: Database["public"]["Enums"]["WorkItemStatus"]
          status_category?: string
          story_points?: number | null
          slug: string
          title: string
          type: string
          updated_at: string
          updated_by?: string | null
          work_item_number?: number
        }
        Update: {
          assignee_id?: string | null
          board_column_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: Json | null
          done_at?: string | null
          due_date?: string | null
          id?: string
          labels?: Json
          parent_id?: string | null
          pm_external?: Json | null
          priority?: Database["public"]["Enums"]["WorkItemPriority"]
          project_id?: string
          record_status?: Database["public"]["Enums"]["RecordStatus"]
          reporter_id?: string | null
          sprint_id?: string | null
          state?: Json | null
          state_id?: string
          state_workflow_id?: string
          status?: Database["public"]["Enums"]["WorkItemStatus"]
          status_category?: string
          story_points?: number | null
          slug?: string
          title?: string
          type?: string
          updated_at?: string
          updated_by?: string | null
          work_item_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "work_items_assignee_id_fkey"
            columns: ["assignee_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_items_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_items_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "work_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_items_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_items_reporter_id_fkey"
            columns: ["reporter_id"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_items_sprint_id_fkey"
            columns: ["sprint_id"]
            isOneToOne: false
            referencedRelation: "sprints"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "work_items_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "users"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      can_access_project: { Args: { p_project_id: string }; Returns: boolean }
      deactivate_user_guarded: {
        Args: {
          p_actor_id: string
          p_expected_updated_at: string
          p_user_id: string
        }
        Returns: {
          active: boolean
          cover_picture: string | null
          created_at: string
          created_by: string | null
          email: string
          id: string
          membership_status: Database["public"]["Enums"]["UserMembershipStatus"]
          name: string
          profile_picture: string | null
          role: Database["public"]["Enums"]["UserRole"]
          status: Database["public"]["Enums"]["RecordStatus"]
          updated_at: string
          updated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "users"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_backlog_workspace_bundle: {
        Args: { p_project_ids: string[] }
        Returns: Json
      }
      get_worklog_burndown_pending: {
        Args: { p_as_of?: string }
        Returns: {
          assignee_id: string
          estimated_points: number
          ideal_spent_eod: number
          logged_hours: number
          pending_hours: number
          sprint_id: string
        }[]
      }
      get_project_workspace_bundle: {
        Args: { p_project_id: string }
        Returns: Json
      }
      get_work_items_hierarchy_page: {
        Args: {
          p_assignee_id?: string
          p_focus_id?: string
          p_labels?: Json
          p_page?: number
          p_page_size?: number
          p_project_id?: string
          p_project_ids?: string[]
          p_record_status?: string
          p_search?: string
          p_sprint_id?: string
          p_sprint_is_null?: boolean
          p_type?: string
        }
        Returns: Json
      }
      rebuild_sprint_burndown_rollups: {
        Args: { p_sprint_id: string }
        Returns: undefined
      }
      work_item_chart_category_from_status: {
        Args: { p_status: Database["public"]["Enums"]["WorkItemStatus"] }
        Returns: string
      }
      work_item_chart_hierarchy_rollup_upsert: {
        Args: {
          p_assignee_id: string
          p_bucket_date: string
          p_parent_id: string
          p_priority: Database["public"]["Enums"]["WorkItemPriority"]
          p_project_id: string
          p_sprint_id: string
          p_state_id: string
          p_status: Database["public"]["Enums"]["WorkItemStatus"]
          p_status_category: string
          p_story_points: number
          p_type: string
          p_work_item_id: string
          p_workflow_id: string
        }
        Returns: undefined
      }
      work_item_chart_resolve_placement: {
        Args: {
          p_board_column_id: string
          p_state: Json
          p_status: Database["public"]["Enums"]["WorkItemStatus"]
        }
        Returns: {
          state_id: string
          status_category: string
          workflow_id: string
        }[]
      }
      work_item_chart_rollup_apply_delta: {
        Args: {
          p_assignee_id: string
          p_bucket_date: string
          p_delta: number
          p_priority: Database["public"]["Enums"]["WorkItemPriority"]
          p_project_id: string
          p_sprint_id: string
          p_state_id: string
          p_status: Database["public"]["Enums"]["WorkItemStatus"]
          p_status_category: string
          p_type: string
          p_workflow_id: string
        }
        Returns: undefined
      }
      work_item_chart_rollup_grain_key: {
        Args: {
          p_assignee_id: string
          p_bucket_date: string
          p_priority: Database["public"]["Enums"]["WorkItemPriority"]
          p_project_id: string
          p_sprint_id: string
          p_state_id: string
          p_status: Database["public"]["Enums"]["WorkItemStatus"]
          p_status_category: string
          p_type: string
          p_workflow_id: string
        }
        Returns: string
      }
    }
    Enums: {
      AccessAllowlistKind: "domain" | "email"
      AccessRequestKind: "admission" | "project_expansion"
      AccessRequestStatus: "pending" | "granted" | "denied"
      ActivityAction:
        | "created"
        | "field_changed"
        | "attachment_added"
        | "attachment_removed"
        | "commented"
        | "workflow_transition"
        | "escalation_resolved"
      ChatAgentAutonomy: "suggest" | "approve"
      ChatConversationKind: "general" | "temporary"
      IntegrationCategory:
        | "ai_agent"
        | "communication"
        | "design"
        | "productivity"
      IntegrationScope: "organization" | "project" | "member"
      IntegrationStatus: "active" | "disabled" | "draft"
      NotificationType:
        | "assign"
        | "status_change"
        | "comment"
        | "mention"
        | "sprint"
        | "due_date"
        | "view_shared"
        | "chat_processed"
        | "access_request"
        | "chart_shared"
        | "project_created"
        | "project_create_failed"
        | "worklog_pending"
        | "entity_archived"
        | "entity_archive_failed"
        | "entity_purged"
        | "entity_purge_failed"
      ProjectManagementConnectionStatus: "active" | "revoked" | "expired"
      ProjectManagementVendor: "jira"
      ProjectStatus: "active" | "archived"
      RecordStatus: "active" | "inactive" | "archived" | "deleted"
      SavedViewResourceKind: "page" | "chart"
      SprintStatus: "planned" | "active" | "closed" | "archived"
      UserMembershipStatus: "pending" | "active"
      UserRole: "admin" | "manager" | "member"
      VersionControlConnectionStatus: "active" | "revoked" | "expired"
      VersionControlVendor: "github"
      WorkItemLinkType: "relates_to"
      WorkItemPriority: "lowest" | "low" | "medium" | "high" | "highest"
      WorkItemStatus:
        | "Draft"
        | "New"
        | "ToDo"
        | "InProgress"
        | "Testing"
        | "Done"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      AccessAllowlistKind: ["domain", "email"],
      AccessRequestKind: ["admission", "project_expansion"],
      AccessRequestStatus: ["pending", "granted", "denied"],
      ActivityAction: [
        "created",
        "field_changed",
        "attachment_added",
        "attachment_removed",
        "commented",
        "workflow_transition",
        "escalation_resolved",
      ],
      ChatAgentAutonomy: ["suggest", "approve"],
      ChatConversationKind: ["general", "temporary"],
      IntegrationCategory: [
        "ai_agent",
        "communication",
        "design",
        "productivity",
      ],
      IntegrationScope: ["organization", "project", "member"],
      IntegrationStatus: ["active", "disabled", "draft"],
      NotificationType: [
        "assign",
        "status_change",
        "comment",
        "mention",
        "sprint",
        "due_date",
        "view_shared",
        "chat_processed",
        "access_request",
        "chart_shared",
        "project_created",
        "project_create_failed",
        "worklog_pending",
        "entity_archived",
        "entity_archive_failed",
        "entity_purged",
        "entity_purge_failed",
      ],
      ProjectManagementConnectionStatus: ["active", "revoked", "expired"],
      ProjectManagementVendor: ["jira"],
      ProjectStatus: ["active", "archived"],
      RecordStatus: ["active", "inactive", "archived", "deleted"],
      SavedViewResourceKind: ["page", "chart"],
      SprintStatus: ["planned", "active", "closed", "archived"],
      UserMembershipStatus: ["pending", "active"],
      UserRole: ["admin", "manager", "member"],
      VersionControlConnectionStatus: ["active", "revoked", "expired"],
      VersionControlVendor: ["github"],
      WorkItemLinkType: ["relates_to"],
      WorkItemPriority: ["lowest", "low", "medium", "high", "highest"],
      WorkItemStatus: ["Draft", "New", "ToDo", "InProgress", "Testing", "Done"],
    },
  },
} as const


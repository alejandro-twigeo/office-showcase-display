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
      chat_images: {
        Row: {
          created_at: string
          data: string
          height: number | null
          message_id: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          height?: number | null
          message_id: string
          width?: number | null
        }
        Update: {
          created_at?: string
          data?: string
          height?: number | null
          message_id?: string
          width?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_images_message_id_fkey"
            columns: ["message_id"]
            isOneToOne: true
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          body: string
          created_at: string
          created_by: string
          edited_at: string | null
          id: string
          last_activity_at: string
          thread_id: string | null
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          created_by: string
          edited_at?: string | null
          id?: string
          last_activity_at?: string
          thread_id?: string | null
        }
        Update: {
          body?: string
          created_at?: string
          created_by?: string
          edited_at?: string | null
          id?: string
          last_activity_at?: string
          thread_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_thread_id_fkey"
            columns: ["thread_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_news: {
        Row: {
          created_at: string
          id: string
          items: NonNullable<Json>
          run_date: string
          run_datetime: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          run_date: string
          run_datetime?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          run_date?: string
          run_datetime?: string | null
        }
        Relationships: []
      }
      daily_thisorthat: {
        Row: {
          created_at: string
          id: string
          questions: NonNullable<Json>
          run_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          questions?: NonNullable<Json>
          run_date: string
        }
        Update: {
          created_at?: string
          id?: string
          questions?: NonNullable<Json>
          run_date?: string
        }
        Relationships: []
      }
      guesses: {
        Row: {
          created_at: string | null
          device_id: string
          distance_km: number
          guess_number: number
          id: string
          lat: number
          lng: number
          location_id: string
          player_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          device_id: string
          distance_km: number
          guess_number?: number
          id?: string
          lat: number
          lng: number
          location_id: string
          player_name: string
        }
        Update: {
          created_at?: string | null
          device_id?: string
          distance_km?: number
          guess_number?: number
          id?: string
          lat?: number
          lng?: number
          location_id?: string
          player_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "guesses_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      kudos_reactions: {
        Row: {
          created_at: string
          emoji: string
          id: string
          kudos_id: string
          player_name: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji: string
          id?: string
          kudos_id: string
          player_name: string
        }
        Update: {
          created_at?: string
          emoji?: string
          id?: string
          kudos_id?: string
          player_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "kudos_reactions_kudos_id_fkey"
            columns: ["kudos_id"]
            isOneToOne: false
            referencedRelation: "positive_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      locations: {
        Row: {
          created_at: string | null
          difficulty: number
          id: string
          is_active: boolean | null
          lat: number
          lng: number
          pano_id: string | null
          round_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          difficulty?: number
          id?: string
          is_active?: boolean | null
          lat: number
          lng: number
          pano_id?: string | null
          round_id?: string | null
        }
        Update: {
          created_at?: string | null
          difficulty?: number
          id?: string
          is_active?: boolean | null
          lat?: number
          lng?: number
          pano_id?: string | null
          round_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "locations_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      minigame_scores: {
        Row: {
          created_at: string
          date: string
          device_id: string
          game_id: string
          id: string
          meta: NonNullable<Json>
          player_name: string
          round_id: string | null
          score: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          date?: string
          device_id: string
          game_id: string
          id?: string
          meta?: NonNullable<Json>
          player_name: string
          round_id?: string | null
          score?: number
        }
        Update: {
          created_at?: string
          date?: string
          device_id?: string
          game_id?: string
          id?: string
          meta?: NonNullable<Json>
          player_name?: string
          round_id?: string | null
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "minigame_scores_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      people: {
        Row: {
          department: string
          email: string
          full_name: string
          office: string | null
        }
        ComputedFields: never
        Insert: {
          department: string
          email: string
          full_name: string
          office?: string | null
        }
        Update: {
          department?: string
          email?: string
          full_name?: string
          office?: string | null
        }
        Relationships: []
      }
      plant_watering_logs: {
        Row: {
          id: string
          note: string | null
          plant_id: string
          watered_at: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          note?: string | null
          plant_id: string
          watered_at?: string
        }
        Update: {
          id?: string
          note?: string | null
          plant_id?: string
          watered_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plant_watering_logs_plant_id_fkey"
            columns: ["plant_id"]
            isOneToOne: false
            referencedRelation: "plants"
            referencedColumns: ["id"]
          },
        ]
      }
      plants: {
        Row: {
          created_at: string
          id: string
          last_watered_at: string | null
          last_watered_by_device_id: string | null
          last_watered_by_name: string | null
          location: string | null
          name: string
          notes: string | null
          photo_url: string | null
          updated_at: string
          water_interval_days: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_watered_at?: string | null
          last_watered_by_device_id?: string | null
          last_watered_by_name?: string | null
          location?: string | null
          name: string
          notes?: string | null
          photo_url?: string | null
          updated_at?: string
          water_interval_days?: number
        }
        Update: {
          created_at?: string
          id?: string
          last_watered_at?: string | null
          last_watered_by_device_id?: string | null
          last_watered_by_name?: string | null
          location?: string | null
          name?: string
          notes?: string | null
          photo_url?: string | null
          updated_at?: string
          water_interval_days?: number
        }
        Relationships: []
      }
      players: {
        Row: {
          avatar: string
          created_at: string
          department: string | null
          email: string | null
          id: string
          is_admin: boolean
          name: string
          office: string
          password_text: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          avatar?: string
          created_at?: string
          department?: string | null
          email?: string | null
          id?: string
          is_admin?: boolean
          name: string
          office?: string
          password_text?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          avatar?: string
          created_at?: string
          department?: string | null
          email?: string | null
          id?: string
          is_admin?: boolean
          name?: string
          office?: string
          password_text?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      playlist_items: {
        Row: {
          added_by: string
          channel_title: string | null
          created_at: string
          id: string
          playlist_id: string
          position: number
          thumbnail_url: string | null
          title: string
          video_id: string
        }
        ComputedFields: never
        Insert: {
          added_by: string
          channel_title?: string | null
          created_at?: string
          id?: string
          playlist_id: string
          position?: number
          thumbnail_url?: string | null
          title: string
          video_id: string
        }
        Update: {
          added_by?: string
          channel_title?: string | null
          created_at?: string
          id?: string
          playlist_id?: string
          position?: number
          thumbnail_url?: string | null
          title?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "playlist_items_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
        ]
      }
      playlists: {
        Row: {
          created_at: string
          created_by: string
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
      polls: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          closed_reason: string | null
          closed_source: string | null
          created_at: string | null
          created_by: string
          id: string
          is_active: boolean | null
          options: NonNullable<Json>
          poll_type: string
          question: string
          started_at: string | null
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          closed_reason?: string | null
          closed_source?: string | null
          created_at?: string | null
          created_by: string
          id?: string
          is_active?: boolean | null
          options?: NonNullable<Json>
          poll_type?: string
          question: string
          started_at?: string | null
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          closed_reason?: string | null
          closed_source?: string | null
          created_at?: string | null
          created_by?: string
          id?: string
          is_active?: boolean | null
          options?: NonNullable<Json>
          poll_type?: string
          question?: string
          started_at?: string | null
        }
        Relationships: []
      }
      polls_active_audit: {
        Row: {
          application_name: string | null
          audit_id: number
          auth_uid: string | null
          backend_pid: number | null
          changed_at: string
          client_addr: unknown
          db_user: string
          new_is_active: boolean | null
          old_is_active: boolean | null
          poll_id: string
          query_text: string | null
        }
        ComputedFields: never
        Insert: {
          application_name?: string | null
          audit_id?: number
          auth_uid?: string | null
          backend_pid?: number | null
          changed_at?: string
          client_addr?: unknown
          db_user?: string
          new_is_active?: boolean | null
          old_is_active?: boolean | null
          poll_id: string
          query_text?: string | null
        }
        Update: {
          application_name?: string | null
          audit_id?: number
          auth_uid?: string | null
          backend_pid?: number | null
          changed_at?: string
          client_addr?: unknown
          db_user?: string
          new_is_active?: boolean | null
          old_is_active?: boolean | null
          poll_id?: string
          query_text?: string | null
        }
        Relationships: []
      }
      positive_messages: {
        Row: {
          created_at: string
          created_by: string
          id: string
          is_active: boolean
          message: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string
          id?: string
          is_active?: boolean
          message: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          id?: string
          is_active?: boolean
          message?: string
          updated_at?: string
        }
        Relationships: []
      }
      round_schedule: {
        Row: {
          enabled: boolean
          id: number
          last_auto_reset_at: string | null
          reset_hour: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean
          id?: number
          last_auto_reset_at?: string | null
          reset_hour?: number
          updated_at?: string
        }
        Update: {
          enabled?: boolean
          id?: number
          last_auto_reset_at?: string | null
          reset_hour?: number
          updated_at?: string
        }
        Relationships: []
      }
      rounds: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          round_number: number
          wordle_word: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          round_number?: number
          wordle_word?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          round_number?: number
          wordle_word?: string | null
        }
        Relationships: []
      }
      scoring_settings: {
        Row: {
          attempt_multipliers: NonNullable<Json>
          city_guess_attempt_multipliers: NonNullable<Json>
          city_guess_distance_param: number
          city_guess_max_attempts: number
          difficulty_weights: NonNullable<Json>
          distance_parameter: number
          game_icons: NonNullable<Json>
          id: number
          labyrinth_max_points: number
          labyrinth_reset_penalty: number
          labyrinth_time_param: number
          max_guesses_per_challenge: number | null
          pairs_max_points: number
          pairs_move_penalty: number
          pairs_time_param: number
          sudoku_max_points: number
          sudoku_time_param: number
          thisorthat_points_per_q: number
          thisorthat_streak_bonus: number
          updated_at: string
          wordle_attempt_points: NonNullable<Json>
          wordle_points: number
        }
        ComputedFields: never
        Insert: {
          attempt_multipliers?: NonNullable<Json>
          city_guess_attempt_multipliers?: NonNullable<Json>
          city_guess_distance_param?: number
          city_guess_max_attempts?: number
          difficulty_weights?: NonNullable<Json>
          distance_parameter?: number
          game_icons?: NonNullable<Json>
          id?: number
          labyrinth_max_points?: number
          labyrinth_reset_penalty?: number
          labyrinth_time_param?: number
          max_guesses_per_challenge?: number | null
          pairs_max_points?: number
          pairs_move_penalty?: number
          pairs_time_param?: number
          sudoku_max_points?: number
          sudoku_time_param?: number
          thisorthat_points_per_q?: number
          thisorthat_streak_bonus?: number
          updated_at?: string
          wordle_attempt_points?: NonNullable<Json>
          wordle_points?: number
        }
        Update: {
          attempt_multipliers?: NonNullable<Json>
          city_guess_attempt_multipliers?: NonNullable<Json>
          city_guess_distance_param?: number
          city_guess_max_attempts?: number
          difficulty_weights?: NonNullable<Json>
          distance_parameter?: number
          game_icons?: NonNullable<Json>
          id?: number
          labyrinth_max_points?: number
          labyrinth_reset_penalty?: number
          labyrinth_time_param?: number
          max_guesses_per_challenge?: number | null
          pairs_max_points?: number
          pairs_move_penalty?: number
          pairs_time_param?: number
          sudoku_max_points?: number
          sudoku_time_param?: number
          thisorthat_points_per_q?: number
          thisorthat_streak_bonus?: number
          updated_at?: string
          wordle_attempt_points?: NonNullable<Json>
          wordle_points?: number
        }
        Relationships: []
      }
      visit_logs: {
        Row: {
          device_id: string | null
          id: string
          player_name: string | null
          visited_at: string
        }
        ComputedFields: never
        Insert: {
          device_id?: string | null
          id?: string
          player_name?: string | null
          visited_at?: string
        }
        Update: {
          device_id?: string | null
          id?: string
          player_name?: string | null
          visited_at?: string
        }
        Relationships: []
      }
      votes: {
        Row: {
          created_at: string | null
          device_id: string
          id: string
          option_index: number
          player_name: string
          poll_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          device_id: string
          id?: string
          option_index: number
          player_name: string
          poll_id: string
        }
        Update: {
          created_at?: string | null
          device_id?: string
          id?: string
          option_index?: number
          player_name?: string
          poll_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "votes_poll_id_fkey"
            columns: ["poll_id"]
            isOneToOne: false
            referencedRelation: "polls"
            referencedColumns: ["id"]
          },
        ]
      }
      wordle_scores: {
        Row: {
          attempts: number
          created_at: string
          device_id: string
          id: string
          player_name: string
          round_id: string
          solved: boolean
        }
        ComputedFields: never
        Insert: {
          attempts: number
          created_at?: string
          device_id: string
          id?: string
          player_name: string
          round_id: string
          solved?: boolean
        }
        Update: {
          attempts?: number
          created_at?: string
          device_id?: string
          id?: string
          player_name?: string
          round_id?: string
          solved?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "wordle_scores_round_id_fkey"
            columns: ["round_id"]
            isOneToOne: false
            referencedRelation: "rounds"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_queue: {
        Row: {
          channel_title: string | null
          created_at: string | null
          current_time_seconds: number | null
          duration_seconds: number | null
          id: string
          is_deleted: boolean
          is_favorite: boolean
          is_playing: boolean | null
          paused_at: string | null
          paused_by: string | null
          played_at: string | null
          queued_at: string | null
          queued_by: string
          started_at: string | null
          status: string
          thumbnail_url: string | null
          title: string
          video_id: string
        }
        ComputedFields: never
        Insert: {
          channel_title?: string | null
          created_at?: string | null
          current_time_seconds?: number | null
          duration_seconds?: number | null
          id?: string
          is_deleted?: boolean
          is_favorite?: boolean
          is_playing?: boolean | null
          paused_at?: string | null
          paused_by?: string | null
          played_at?: string | null
          queued_at?: string | null
          queued_by: string
          started_at?: string | null
          status?: string
          thumbnail_url?: string | null
          title: string
          video_id: string
        }
        Update: {
          channel_title?: string | null
          created_at?: string | null
          current_time_seconds?: number | null
          duration_seconds?: number | null
          id?: string
          is_deleted?: boolean
          is_favorite?: boolean
          is_playing?: boolean | null
          paused_at?: string | null
          paused_by?: string | null
          played_at?: string | null
          queued_at?: string | null
          queued_by?: string
          started_at?: string | null
          status?: string
          thumbnail_url?: string | null
          title?: string
          video_id?: string
        }
        Relationships: []
      }
      youtube_search_cache: {
        Row: {
          created_at: string
          expires_at: string
          last_used_at: string
          normalized_query: string
          results: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          last_used_at?: string
          normalized_query: string
          results?: NonNullable<Json>
        }
        Update: {
          created_at?: string
          expires_at?: string
          last_used_at?: string
          normalized_query?: string
          results?: NonNullable<Json>
        }
        Relationships: []
      }
      youtube_search_usage: {
        Row: {
          created_at: string
          device_id: string
          id: string
          search_count: number
          search_date: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_id: string
          id?: string
          search_count?: number
          search_date?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          device_id?: string
          id?: string
          search_count?: number
          search_date?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_roster: {
        Args: Record<PropertyKey, never>
        Returns: {
          department: string
          email: string
          full_name: string
          office: string
          player_avatar: string
          player_name: string
        }[]
      }
      append_poll_option: {
        Args: { p_option_text: string; p_poll_id: string }
        Returns: number
      }
      chat_post_image: {
        Args: {
          p_body: string
          p_data: string
          p_height: number
          p_width: number
        }
        Returns: string
      }
      chat_thread_open: { Args: { p_id: string }; Returns: boolean }
      claim_player: { Args: { p_id: string }; Returns: Json }
      close_poll: {
        Args: {
          p_closed_by?: string
          p_poll_id: string
          p_reason: string
          p_source: string
        }
        Returns: undefined
      }
      create_my_player: {
        Args: { p_avatar: string; p_name: string; p_office: string }
        Returns: Json
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_twigeo: { Args: Record<PropertyKey, never>; Returns: boolean }
      jwt_email: { Args: Record<PropertyKey, never>; Returns: string }
      link_my_player: { Args: Record<PropertyKey, never>; Returns: Json }
      music_catch_up: { Args: Record<PropertyKey, never>; Returns: undefined }
      music_pause: { Args: Record<PropertyKey, never>; Returns: undefined }
      music_resume: { Args: Record<PropertyKey, never>; Returns: undefined }
      music_stop: { Args: Record<PropertyKey, never>; Returns: undefined }
      my_player_name: { Args: Record<PropertyKey, never>; Returns: string }
      tv_advance_queue: { Args: { p_current?: string }; Returns: undefined }
      tv_save_position: {
        Args: { p_id: string; p_seconds: number }
        Returns: undefined
      }
      tv_set_duration: {
        Args: { p_id: string; p_seconds: number }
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
  public: {
    Enums: {},
  },
} as const

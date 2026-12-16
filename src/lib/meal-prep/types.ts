export type MealTime = "Pagi" | "Siang" | "Malam" | "Snack";
export type MealStatus = "Belum" | "Dimasak" | "Terkirim";

export interface MealPrepSettings {
  user_id?: string;
  caterer_name: string;
  share_token: string;
  share_enabled: boolean;
}

export interface MealPrepBatch {
  id: string;
  user_id?: string;
  name: string;
  period_label: string;
  total_quota: number;
  is_active: boolean;
  sort_order: number;
  created_at?: string;
}

export interface MealPrepSlot {
  id: string;
  batch_id: string;
  slot_number: number;
  meal_date: string | null; // YYYY-MM-DD
  meal_time: MealTime;
  menu: string;
  status: MealStatus;
  is_done: boolean;
  notes: string;
  created_by: "owner" | "caterer";
  created_at?: string;
  updated_at?: string;
}

export interface MealPrepHoliday {
  id: string;
  batch_id: string;
  holiday_date: string; // YYYY-MM-DD
  reason: string;
  created_by: "owner" | "caterer";
  created_at?: string;
}

export interface MealPrepWorkspaceData {
  settings: MealPrepSettings;
  batches: MealPrepBatch[];
  slots: MealPrepSlot[];
  holidays: MealPrepHoliday[];
}

export interface MealPrepVoiceDraftSlot {
  temp_id: string;
  meal_date: string; // YYYY-MM-DD
  meal_time: MealTime;
  menu: string;
  protein?: string;
  carbs?: string;
  fiber?: string;
  status: MealStatus;
  notes: string;
}

export interface MealPrepVoiceDraftHoliday {
  temp_id: string;
  holiday_date: string; // YYYY-MM-DD
  reason: string;
}

export type MealPrepAiOperation =
  | {
      temp_id: string;
      op: "delete_slot";
      slot_id: string;
      slot_number?: number;
      label: string;
      reason?: string;
    }
  | {
      temp_id: string;
      op: "update_slot";
      slot_id: string;
      slot_number?: number;
      label: string;
      meal_date?: string;
      meal_time?: MealTime;
      menu?: string;
      protein?: string;
      carbs?: string;
      fiber?: string;
      status?: MealStatus;
      notes?: string;
    }
  | {
      temp_id: string;
      op: "merge_slots";
      slot_ids: string[];
      label: string;
      meal_date?: string;
      meal_time?: MealTime;
      menu: string;
      protein?: string;
      carbs?: string;
      fiber?: string;
      status?: MealStatus;
      notes?: string;
    }
  | {
      temp_id: string;
      op: "delete_holiday";
      holiday_id: string;
      label: string;
    };

export interface MealPrepParseResult {
  transcript: string;
  summary?: string;
  slots: MealPrepVoiceDraftSlot[];
  holidays: MealPrepVoiceDraftHoliday[];
  operations: MealPrepAiOperation[];
  engine: "gemini" | "local-fallback";
  warning?: string;
}

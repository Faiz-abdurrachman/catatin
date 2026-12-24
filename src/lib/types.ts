export type TemplateType =
  | "core_journal"
  | "core_finance"
  | "core_gym"
  | "core_schedule"
  | "core_study"
  | "notes"
  | "checklist"
  | "tracker"
  | "collection";

export type CustomTemplateType = "notes" | "checklist" | "tracker" | "collection";

export type CategoryColor =
  | "sky"
  | "emerald"
  | "orange"
  | "indigo"
  | "violet"
  | "amber"
  | "rose"
  | "teal"
  | "slate";

export interface Category {
  id: string;
  user_id?: string;
  slug: string;
  name: string;
  icon: string;
  color: CategoryColor;
  template_type: TemplateType;
  ai_description: string;
  is_system: boolean;
  sort_order: number;
  created_at?: string;
}

export interface Wallet {
  id: string;
  user_id?: string;
  name: string;
  wallet_type: "cash" | "bank" | "ewallet" | "other";
  is_default: boolean;
}

export interface EntryMedia {
  id: string;
  entry_id?: string;
  storage_path: string;
  url?: string; // Signed URL or local data URL in preview mode
  media_type: "image" | "audio" | "file";
  mime_type: string;
  file_name?: string | null;
  extracted_text?: string | null;
}

export interface FinancePayload {
  tx_type: "expense" | "income";
  amount_idr: number;
  wallet_id?: string | null;
  wallet_name: string;
  sub_category: string;
  merchant: string;
}

export interface GymExercise {
  id?: string;
  exercise_name: string;
  normalized_name: string;
  sets: number;
  reps: number;
  weight_kg: number;
  estimated_1rm: number;
  is_pr: boolean;
  notes?: string;
  sort_order?: number;
}

export interface GymPayload {
  split_name: string;
  total_volume: number;
  exercises: GymExercise[];
}

export interface SchedulePayload {
  schedule_kind: "recurring_class" | "one_time_event" | "deadline";
  day_of_week?: number | null; // 0=Minggu, 1=Senin .. 6=Sabtu
  start_time?: string | null; // "08:00"
  end_time?: string | null; // "10:00"
  due_at?: string | null; // ISO timestamp
  location?: string;
  instructor?: string;
  is_completed: boolean;
}

export interface EntryMetadata {
  // Journal
  mood?: string;
  // Study
  subject?: string;
  // Custom: checklist
  is_completed?: boolean;
  priority?: "low" | "medium" | "high";
  due_at?: string | null;
  // Custom: tracker
  numeric_value?: number;
  unit?: string;
  // Custom: collection
  url?: string;
  collection_status?: "wishlist" | "in_progress" | "done";
  rating?: number;
  // Competitions (Lomba)
  organizer?: string;
  event_date?: string;
  deadline?: string;
  format?: string;
  location?: string;
  prize?: string;
  eligibility?: string;
  register_url?: string;
  competition_status?: "wishlist" | "registered" | "submitted" | "won" | "expired";
  // Skills & Social Capture
  topic?: string;
  source_platform?: string;
  sender?: string;
  shared_at?: string;
  [key: string]: unknown;
}

export interface CatatinEntry {
  id: string;
  user_id?: string;
  category_id: string;
  batch_id?: string | null;
  title: string;
  content_md: string;
  ai_summary?: string | null;
  metadata: EntryMetadata;
  tags: string[];
  occurred_at: string;
  created_at: string;
  updated_at?: string;
  media: EntryMedia[];
  finance?: FinancePayload | null;
  gym?: GymPayload | null;
  schedule?: SchedulePayload | null;
}

export interface RawMediaInput {
  storage_path: string;
  url?: string;
  media_type: "image" | "audio" | "file";
  mime_type: string;
  file_name?: string;
  base64_data?: string; // Only for local preview mode or immediate AI transfer
}

export interface SuggestedCategory {
  name: string;
  slug: string;
  icon: string;
  color: CategoryColor;
  template_type: CustomTemplateType;
  ai_description: string;
}

export interface TriagePreviewItem {
  temp_id: string;
  category_slug: string;
  suggested_category?: SuggestedCategory | null;
  approve_new_category?: boolean;
  title: string;
  content_md: string;
  ai_summary?: string | null;
  occurred_at: string;
  tags: string[];
  metadata: EntryMetadata;
  finance?: FinancePayload | null;
  gym?: GymPayload | null;
  schedule?: SchedulePayload | null;
  attach_media_indices: number[];
  extracted_text?: string | null;
  confidence?: number;
}

export interface CaptureBatch {
  id: string;
  user_id?: string;
  source: "web" | "share_sheet" | "telegram";
  raw_text: string;
  raw_media: RawMediaInput[];
  ai_preview_json: TriagePreviewItem[];
  status: "pending" | "committed" | "discarded" | "failed";
  error_message?: string | null;
  telegram_chat_id?: string | null;
  telegram_message_id?: string | null;
  created_at: string;
}

// Zero-Knowledge Vault Types
export interface VaultConfigRecord {
  user_id?: string;
  salt: string;
  pin_verifier_hash: string;
  recovery_wrapped_key: string;
  recovery_iv: string;
  recovery_salt: string;
}

export interface VaultItemEncrypted {
  id: string;
  iv: string;
  ciphertext: string;
  created_at: string;
  updated_at: string;
}

export interface VaultItemDecrypted {
  id: string;
  service: string;
  url: string;
  username: string;
  password: string;
  notes: string;
  updated_at: string;
}

// Tanya Catatin AI Q&A
export interface AskReference {
  entry_id: string;
  category_slug: string;
  category_name: string;
  title: string;
  occurred_at: string;
  snippet: string;
}

export interface AskMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  references?: AskReference[];
  metrics?: { label: string; value: string }[];
  created_at: string;
}

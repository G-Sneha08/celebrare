export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Table<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

type Photographer = {
  id: string;
  full_name: string;
  email: string;
  upi_id: string | null;
  bank_sender_allowlist: string[];
  incoming_email_alias: string;
  created_at: string;
  updated_at: string;
};

type Event = {
  id: string;
  photographer_id: string;
  name: string;
  description: string | null;
  event_date: string | null;
  location: string | null;
  slug: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type Photo = {
  id: string;
  photographer_id: string;
  event_id: string;
  original_path: string;
  preview_path: string | null;
  price_paise: number;
  is_visible: boolean;
  created_at: string;
  updated_at: string;
};

export type PaymentRequestStatus =
  | "PENDING"
  | "PAID"
  | "EXPIRED"
  | "REJECTED"
  | "DUPLICATE"
  | "LATE_PAYMENT"
  | "NEEDS_REVIEW";

type PaymentRequest = {
  id: string;
  photographer_id: string;
  event_id: string;
  guest_email: string;
  guest_session_id: string | null;
  idempotency_key: string | null;
  payee_upi_id: string | null;
  payee_name: string | null;
  amount_paise: number;
  currency: "INR";
  payment_reference: string;
  transaction_reference: string;
  status: PaymentRequestStatus;
  created_at: string;
  expires_at: string;
  updated_at: string;
};

export type GuestPaymentRequestView = {
  request_id: string;
  event_slug: string;
  event_name: string;
  photographer_name: string;
  payee_upi_id: string;
  guest_email: string;
  amount_paise: number;
  payment_reference: string;
  transaction_reference: string;
  status: PaymentRequestStatus;
  created_at: string;
  expires_at: string;
  server_now: string;
};

type PaymentRequestItem = {
  payment_request_id: string;
  photographer_id: string;
  event_id: string;
  photo_id: string;
  unit_price_paise: number;
  created_at: string;
};

type BankTransaction = {
  id: string;
  photographer_id: string;
  event_id: string | null;
  payment_request_id: string | null;
  bank_sender: string | null;
  bank_transaction_id: string | null;
  reported_bank_transaction_id: string | null;
  amount_paise: number | null;
  credited_upi_id: string | null;
  payer_upi_id: string | null;
  transaction_reference: string | null;
  transaction_at: string | null;
  transaction_timestamp_trustworthy: boolean;
  email_received_at: string | null;
  verification_status: PaymentRequestStatus;
  created_at: string;
};

type EmailEvent = {
  id: string;
  photographer_id: string | null;
  bank_sender: string | null;
  sender_email: string | null;
  envelope_from: string | null;
  recipient_alias: string | null;
  email_message_id: string | null;
  worker_nonce: string | null;
  worker_signed_at: string | null;
  authentication_passed: boolean;
  authentication_result: Json;
  received_at: string;
  outcome:
    | "RECEIVED"
    | "AUTH_FAILED"
    | "SENDER_REJECTED"
    | "NEEDS_REVIEW"
    | "MATCHED"
    | "PROCESSED";
  outcome_reason: string | null;
  created_at: string;
};

type Purchase = {
  id: string;
  payment_request_id: string;
  photographer_id: string;
  event_id: string;
  guest_email: string;
  created_at: string;
};

type PurchaseItem = {
  purchase_id: string;
  payment_request_id: string;
  photographer_id: string;
  event_id: string;
  photo_id: string;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      photographers: Table<
        Photographer,
        Pick<Photographer, "id" | "full_name" | "email"> &
          Partial<
            Pick<
              Photographer,
              | "upi_id"
              | "bank_sender_allowlist"
              | "incoming_email_alias"
              | "created_at"
              | "updated_at"
            >
          >,
        Partial<Pick<Photographer, "full_name" | "upi_id" | "updated_at">>
      >;
      events: Table<
        Event,
        Pick<Event, "photographer_id" | "name" | "slug"> &
          Partial<
            Pick<
              Event,
              | "id"
              | "description"
              | "event_date"
              | "location"
              | "is_active"
              | "created_at"
              | "updated_at"
            >
          >,
        Partial<
          Pick<
            Event,
            | "photographer_id"
            | "name"
            | "description"
            | "event_date"
            | "location"
            | "slug"
            | "is_active"
            | "updated_at"
          >
        >
      >;
      photos: Table<
        Photo,
        Pick<
          Photo,
          "photographer_id" | "event_id" | "original_path" | "price_paise"
        > &
          Partial<
            Pick<
              Photo,
              | "id"
              | "preview_path"
              | "is_visible"
              | "created_at"
              | "updated_at"
            >
          >,
        Partial<
          Pick<
            Photo,
            | "photographer_id"
            | "event_id"
            | "original_path"
            | "preview_path"
            | "price_paise"
            | "is_visible"
            | "updated_at"
          >
        >
      >;
      payment_requests: Table<
        PaymentRequest,
        Pick<
          PaymentRequest,
          | "photographer_id"
          | "event_id"
          | "guest_email"
          | "amount_paise"
          | "payment_reference"
          | "transaction_reference"
        > &
          Partial<
            Pick<
              PaymentRequest,
              | "id"
              | "guest_session_id"
              | "idempotency_key"
              | "payee_upi_id"
              | "payee_name"
              | "currency"
              | "status"
              | "created_at"
              | "expires_at"
              | "updated_at"
            >
          >,
        Partial<
          Pick<
            PaymentRequest,
            | "status"
            | "updated_at"
          >
        >
      >;
      payment_request_items: Table<
        PaymentRequestItem,
        Pick<
          PaymentRequestItem,
          | "payment_request_id"
          | "photographer_id"
          | "event_id"
          | "photo_id"
          | "unit_price_paise"
        > &
          Partial<Pick<PaymentRequestItem, "created_at">>,
        never
      >;
      bank_transactions: Table<
        BankTransaction,
        Pick<BankTransaction, "photographer_id"> &
          Partial<
            Omit<BankTransaction, "id" | "photographer_id">
          >,
        never
      >;
      email_events: Table<
        EmailEvent,
        Partial<Omit<EmailEvent, "id">>,
        never
      >;
      purchases: Table<
        Purchase,
        Pick<
          Purchase,
          "payment_request_id" | "photographer_id" | "event_id" | "guest_email"
        > &
          Partial<Pick<Purchase, "id" | "created_at">>,
        never
      >;
      purchase_items: Table<
        PurchaseItem,
        Pick<
          PurchaseItem,
          | "purchase_id"
          | "payment_request_id"
          | "photographer_id"
          | "event_id"
          | "photo_id"
        > &
          Partial<Pick<PurchaseItem, "created_at">>,
        never
      >;
    };
    Views: Record<string, never>;
    Functions: {
      get_public_event_gallery: {
        Args: {
          p_slug: string;
        };
        Returns: {
          event_id: string;
          event_slug: string;
          event_name: string;
          event_description: string | null;
          event_date: string | null;
          event_location: string | null;
          event_is_active: boolean;
          photo_id: string | null;
          photo_preview_path: string | null;
          photo_price_paise: number | null;
        }[];
      };
      create_guest_payment_request: {
        Args: {
          p_event_slug: string;
          p_photo_ids: string[];
          p_guest_email: string;
          p_guest_session_id: string;
          p_idempotency_key: string;
          p_expected_prices: Json;
        };
        Returns: GuestPaymentRequestView[];
      };
      get_guest_payment_request: {
        Args: {
          p_request_id: string;
          p_guest_session_id: string;
        };
        Returns: GuestPaymentRequestView[];
      };
      get_guest_payment_request_items: {
        Args: {
          p_request_id: string;
          p_guest_session_id: string;
        };
        Returns: {
          photo_id: string;
          unit_price_paise: number;
        }[];
      };
      get_guest_purchased_photos: {
        Args: {
          p_request_id: string;
          p_guest_session_id: string;
        };
        Returns: {
          photo_id: string;
          photographer_id: string;
          event_id: string;
          original_path: string;
          preview_path: string | null;
        }[];
      };
      process_bank_email_notification: {
        Args: {
          p_recipient_alias: string | null;
          p_sender_email: string | null;
          p_envelope_from: string | null;
          p_message_id: string | null;
          p_worker_nonce: string;
          p_worker_signed_at: string;
          p_authentication_result: Json;
          p_parse_status: string;
          p_parser_id: string | null;
          p_transaction_id: string | null;
          p_amount_paise: number | null;
          p_credited_upi_id: string | null;
          p_payer_upi_id: string | null;
          p_payment_reference: string | null;
          p_transaction_at: string | null;
          p_timestamp_trustworthy: boolean;
          p_is_demo: boolean;
        };
        Returns: {
          email_event_id: string;
          outcome: string;
          outcome_reason: string | null;
          transaction_status: string | null;
          payment_request_id: string | null;
          replayed: boolean;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

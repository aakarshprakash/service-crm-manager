/** API shapes used by the manager app (subset of the web app's types). */

export type JobStatus = 'open' | 'in_progress' | 'pending' | 'part_pending' | 'cancel_requested' | 'completed' | 'cancelled';
export type Priority = 'low' | 'medium' | 'high';
export type PaymentMethod = 'cash' | 'upi' | 'cheque' | 'bank_transfer' | 'credit' | 'online';

export interface Named {
  id: number;
  name: string;
}

export interface Tenant {
  id: number;
  name: string;
  slug: string;
  timezone: string;
  currency: string;
  online_payments: boolean;
  manager_app?: boolean;
}

export interface User {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  role: 'admin' | 'coordinator' | 'accountant' | 'head_engineer' | 'hr_executive' | 'store_keeper' | 'service_tracker' | 'staff' | 'technician';
  role_label: string;
  branch_id: number | null;
  punch_status: 'in' | 'out';
  punched_at: string | null;
  /** Signed in with a temporary password from the admin: must choose their own first. */
  must_change_password?: boolean;
  abilities: string[];
  tenant: Tenant | null;
}

export interface StaffOption extends Named {
  role: string;
  branch_id: number | null;
  punch_status: 'in' | 'out';
  phone: string | null;
  /** Jobs assigned and not finished (technicians). */
  open_jobs?: number;
}

export interface Customer {
  id: number;
  crm_id: string | null;
  name: string;
  phone: string;
  alt_phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  gstin?: string | null;
  lat: number | null;
  lng: number | null;
  branch_id: number | null;
  jobs_count?: number;
  products?: CustomerProduct[];
}

export interface CustomerProduct {
  id: number;
  model_no?: string | null;
  brand_id?: number | null;
  category_id?: number | null;
  dealer_id?: number | null;
  serial_no: string | null;
  outdoor_serial_no: string | null;
  purchase_date: string | null;
  warranty_type: string | null;
  warranty_expiry: string | null;
  under_warranty?: boolean;
  product?: { id: number; model_name: string; brand?: Named | null; category?: Named | null } | null;
  brand?: Named | null;
  category?: Named | null;
  dealer?: Named | null;
}

export interface Usage {
  id: number;
  quantity: number;
  unit_price: number;
  total_price: number;
  /** Taken from the technician's own parts rather than branch stock. */
  from_technician_stock?: boolean;
  item?: { id: number; code: string; name: string; unit_of_measure: string };
}

export interface JobImage {
  id: number;
  job_visit_id: number | null;
  type: string;
  url: string;
}

export interface VoiceNote {
  id: number;
  job_visit_id: number | null;
  duration_seconds: number;
  url: string;
  created_at: string;
  uploader?: Named | null;
}

export interface Visit {
  id: number;
  service_type: string;
  start_time: string;
  end_time: string | null;
  duration_seconds: number | null;
  status: string;
  service_summary: string | null;
  labour_charge: number;
  spare_charge: number;
  total_charge: number;
  payment_method: PaymentMethod | null;
  amount_collected: number;
  location_lat: number | null;
  location_lng: number | null;
  signer_name?: string | null;
  signed_at?: string | null;
  technician?: Named;
  action_taken?: Named | null;
  inventory_usage?: Usage[];
  /** The staff member who helped on this visit. */
  assisted_staff?: Named | null;
}

export interface Payment {
  id: number;
  amount: number;
  method: PaymentMethod;
  receipt_number: string | null;
  reference_no: string | null;
  status: string;
  paid_at: string | null;
  collector?: Named | null;
}

export interface InvoiceItem {
  id: number;
  type: 'service' | 'part';
  description: string;
  quantity: number;
  unit_price: number;
  total: number;
  item?: { unit_of_measure: string } | null;
}

export interface Invoice {
  id: number;
  job_id: number | null;
  source: 'job' | 'walk_in';
  invoice_number: string;
  total_service_charge: number;
  total_spare_charge: number;
  discount_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
  is_credit: boolean;
  generated_at: string;
  customer?: Customer;
  items?: InvoiceItem[];
  job?: { id: number; crm_call_id: string; technician?: Named | null; visits?: Visit[] };
  payments?: Payment[];
  pay_link?: string;
}

/** A part the office ordered for a job (Order part). */
export interface JobPart {
  id: number;
  part_name: string;
  /** Maker's or supplier's code; jobs can be searched by it. Missing from servers before Jan 2027. */
  part_code?: string | null;
  status: 'to_order' | 'ordered' | 'reordered' | 'partly_received' | 'received' | 'returned' | 'cancelled';
  /** Whether the part is covered by warranty; null = not said. Missing from servers before Dec 2026. */
  coverage?: 'warranty' | 'non_warranty' | null;
  /** What the order cost, in minor units. */
  cost?: number | null;
  quantity_needed: number | null;
  quantity_ordered: number | null;
  quantity_received: number | null;
  ordered_on: string | null;
  expected_on: string | null;
  received_on: string | null;
  supplier: string | null;
  reference: string | null;
}

export interface Job {
  id: number;
  /** The company's own job number, e.g. AJ26120251. */
  crm_call_id: string;
  /** The brand's complaint number, if any. Searchable; never the job number. */
  external_call_id?: string | null;
  customer_id: number;
  customer_product_id?: number | null;
  branch_id?: number | null;
  service_location_id?: number | null;
  complaint_type_id?: number | null;
  complaint_summary_id?: number | null;
  /** Free text, searched from the Jobs list. */
  product_category?: string | null;
  /** Collected from the customer, usually by the technician on site. */
  customer_satisfaction_code?: string | null;
  feedback_taken_at?: string | null;
  /** The staff member who marked the feedback collected. */
  feedback_taken_by?: number | null;
  feedback_note?: string | null;
  feedback_taker?: Named | null;
  feedback_pending?: boolean;
  part_pending_at?: string | null;
  completed_at?: string | null;
  parts?: JobPart[];
  /** Job list only: how many parts, how many still to order and how many not yet arrived. */
  parts_count?: number;
  parts_to_order_count?: number;
  parts_waiting_count?: number;
  status: JobStatus;
  priority: Priority;
  call_type: string;
  service_type: string | null;
  scheduled_at: string | null;
  assigned_technician_id: number | null;
  complaint_details: string | null;
  cancel_reason: string | null;
  /** A technician asked to cancel (status cancel_requested): who and when. */
  cancel_requested_at?: string | null;
  cancel_requester?: Named | null;
  /** Left pending after a visit: the technician needs approval before going back. */
  needs_resume_approval?: boolean;
  resume_requested_at?: string | null;
  resume_request_note?: string | null;
  part_pending_note?: string | null;
  created_at: string;
  call_age_days: number | null;
  customer?: Customer;
  customer_product?: CustomerProduct | null;
  branch?: Named | null;
  service_location?: Named | null;
  complaint_type?: Named | null;
  complaint_summary?: Named | null;
  technician?: (Named & { phone?: string }) | null;
  creator?: Named | null;
  visits?: Visit[];
  images?: JobImage[];
  voice_notes?: VoiceNote[];
  status_history?: { id: number; status: JobStatus; remarks: string | null; changed_at: string; user?: Named | null }[];
  invoice?: Invoice | null;
  /** Every bill of the job, oldest first. */
  invoices?: (Invoice & { is_prebill?: boolean })[];
  review?: { rating: number; comment: string | null } | null;
  parent?: { id: number; crm_call_id: string; status: JobStatus } | null;
  follow_ups?: { id: number; crm_call_id: string; status: JobStatus }[];
}

/** The office wallet: money given only for expenses, apart from the cash handed over. */
export interface WalletBalance {
  balance: number;
  /** Kept for expenses waiting for approval. */
  held: number;
  available: number;
}

export interface WalletRow {
  key: string;
  type: 'topup' | 'return' | 'expense';
  status: 'pending' | 'approved' | null;
  date: string;
  /** For an expense, only the part the wallet pays. */
  amount: number;
  claim_amount: number | null;
  method: string | null;
  reference_no: string | null;
  category: string | null;
  note: string | null;
  call_id: string | null;
  job_id?: number | null;
}

/** One day of a wallet, shown beside that day's cash close. */
export interface WalletDay {
  opening: number;
  added: number;
  returned: number;
  spent: number;
  closing: number;
  held: number;
  rows: WalletRow[];
  now: WalletBalance;
}

export interface ExpenseClaim {
  id: number;
  user_id: number;
  claim_date: string;
  amount: number;
  /** The part their office wallet pays; the rest comes off the cash they hand over. Missing on older servers. */
  wallet_amount?: number;
  paid_from: 'cash_in_hand' | 'own_money';
  description: string | null;
  receipt_url: string | null;
  status: 'pending' | 'approved' | 'rejected';
  decision_note: string | null;
  cash_close_id: number | null;
  created_at: string;
  user?: Named;
  category?: Named | null;
  job?: { id: number; crm_call_id: string } | null;
  decider?: Named | null;
}

export interface LeaveRequest {
  id: number;
  user_id: number;
  from_date: string;
  to_date: string;
  half_day: boolean;
  days: number;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  decision_note: string | null;
  created_at: string;
  user?: Named & { role?: string };
  type?: Named | null;
  decider?: Named | null;
}

export interface CashClose {
  id: number;
  close_date: string;
  opening_balance: number;
  total_cash_collected: number;
  total_cheque_collected: number;
  total_digital_collected: number;
  total_expenses?: number;
  /** Paid by the office and taken in by this close. */
  total_advances?: number;
  expected_in_hand: number;
  amount_confirmed: number;
  technician_remarks: string | null;
  amount_verified: number | null;
  discrepancy_amount: number;
  discrepancy_remarks: string | null;
  total_deposited: number;
  closing_balance: number;
  status: 'submitted' | 'verified' | 'closed';
  force_closed: boolean;
  submitted_at: string;
  verified_at: string | null;
  technician_id: number;
  /** The technician's latest hand-over holds all the cash; an older one is only counted. */
  is_latest?: boolean;
  latest_close_date?: string | null;
  latest_waiting?: boolean;
  technician?: Named & { phone?: string };
  branch?: Named | null;
  verifier?: Named | null;
  deposits?: { id: number; amount: number; deposited_to: string; reference_no: string | null; deposit_date: string }[];
}

/** What a hand-over is made of. Claims waiting for approval are listed but not yet taken off. */
export interface CashSummary {
  expense_claims?: {
    id: number; claim_date: string; amount: number; claim_amount?: number; wallet_amount?: number; status: 'pending' | 'approved';
    category: string | null; job_id: number | null; call_id: string | null; description: string | null; receipt_url?: string | null;
  }[];
  office_expenses?: { id: number; expense_date: string; amount: number; category: string | null; description: string | null; paid_to?: string | null }[];
  /** Cash and cheques taken after the day was handed over: they go on the next hand-over. */
  after_close?: number;
}

export interface CashPayment {
  id: number;
  receipt_number: string | null;
  method: PaymentMethod;
  amount: number;
  reference_no: string | null;
  paid_at: string;
  call_id: string | null;
  job_id?: number | null;
  customer: string | null;
}

export interface StockRow {
  id: number;
  item_id: number;
  code: string;
  name: string;
  type: string;
  unit_of_measure: string;
  reorder_level: number;
  unit_price: number;
  quantity_available: number | string;
  branch_id: number;
  branch_name: string;
  is_low: number | boolean;
}

export interface Lookups {
  branches: Named[];
  complaint_types: Named[];
  complaint_summaries: { id: number; name: string; complaint_type_id: number | null }[];
  service_locations: { id: number; name: string; city: string | null; pincodes: string | null }[];
  leave_types?: LeaveType[];
  brands?: Named[];
  categories?: Named[];
  dealers?: Named[];
  /** Models typed on units before, to suggest. */
  model_suggestions?: { model_no: string; brand_id: number | null }[];
  /** From how many days an unfinished job shows amber, orange ("old") and red. */
  job_age?: { warning: number; old: number; critical: number };
  billing?: {
    gst_registered: boolean;
    gstin_valid?: boolean;
    walkin_bills: 'gst' | 'non_gst';
    walkin_prices?: 'before_gst' | 'include_gst' | null;
    job_bills?: 'gst' | 'non_gst' | null;
    service_rate?: number;
    part_rate?: number;
    service_sac?: string;
    estimates?: 'gst' | 'non_gst' | null;
    estimate_prices?: 'before_gst' | 'include_gst' | null;
    job_prices?: 'before_gst' | 'include_gst' | null;
  };
  signature?: { has_signature: boolean; has_stamp: boolean; on_estimates: boolean };
  expense_categories?: Named[];
  income_categories?: Named[];
}

export interface InventoryItem {
  id: number;
  code: string;
  name: string;
  type: string;
  hsn_code?: string | null;
  gst_rate?: number | string | null;
  unit_of_measure: string;
  unit_price: number;
  stock_total?: number | string | null;
}

export interface EstimateItem {
  id: number;
  type: 'service' | 'part';
  item_id: number | null;
  description: string;
  details: string | null;
  quantity: number;
  unit: string | null;
  unit_price: number;
  gst_rate: number | null;
  hsn_code: string | null;
  total: number;
  item?: { id: number; code: string; name: string; unit_of_measure: string; hsn_code?: string | null } | null;
}

export type EstimateStatus = 'draft' | 'sent' | 'approved' | 'rejected';

export interface Estimate {
  id: number;
  estimate_number: string;
  customer_id: number;
  customer_product_id: number | null;
  job_id: number | null;
  branch_id: number | null;
  status: EstimateStatus;
  is_expired: boolean;
  estimate_date: string;
  valid_until: string | null;
  subject: string | null;
  notes: string | null;
  terms: string | null;
  total_service_charge: number;
  total_spare_charge: number;
  discount_amount: number;
  total_amount: number;
  is_gst: boolean;
  prices_include_gst: boolean;
  show_signature: boolean;
  customer_gstin: string | null;
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  sent_at: string | null;
  decided_at: string | null;
  decision_note: string | null;
  created_at: string;
  /** Opens the PDF without signing in: what is sent to the customer. */
  share_url?: string;
  customer?: { id: number; name: string; phone: string; gstin?: string | null };
  customer_product?: CustomerProduct | null;
  job?: { id: number; crm_call_id: string; status?: JobStatus } | null;
  creator?: Named | null;
  decider?: Named | null;
  items?: EstimateItem[];
}

export interface Dashboard {
  jobs: {
    by_status: Record<JobStatus, number>;
    unassigned: number;
    scheduled_today: number;
    overdue: number;
    created_this_month: number;
    trend: { date: string; created: number; completed: number }[];
  };
  revenue: { collected_this_month: number; by_method: Record<string, number>; outstanding: number; credit_outstanding: number; invoiced_this_month: number };
  technicians: {
    total: number;
    on_duty: number;
    performance: { id: number; name: string; completed: number; visits: number; revenue: number; rating: number | null }[];
  };
  inventory: { low_stock_count: number };
  cash: { pending_verification: number };
  rating: number;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string | null;
  message: string;
  data: Record<string, unknown> | null;
  read_at: string | null;
  created_at: string;
}

/** Where and how this user may punch in (GET /my/punch). */
export interface PunchRules {
  geofence: 'off' | 'flag' | 'enforce';
  branch: { name: string; lat: number | null; lng: number | null; radius: number | null } | null;
  require_location: boolean;
  shift?: { name: string; start: string; end: string; grace_minutes: number } | null;
}

export interface PunchState {
  punch_status: 'in' | 'out';
  punched_at: string | null;
  attendance: PunchRules;
}

export interface LeaveType {
  id: number;
  name: string;
  code: string | null;
  annual_quota: number;
  is_paid: boolean;
}

export interface LeaveBalance {
  leave_type: { id: number; name: string; code: string | null; is_paid: boolean };
  quota: number;
  used: number;
  pending: number;
  remaining: number | null;
}

export type DayStatus = 'present' | 'half_day' | 'absent' | 'leave' | 'unpaid_leave' | 'holiday' | 'weekly_off' | 'not_joined' | 'future';

export interface AttendanceDay {
  date: string;
  status: DayStatus;
  code: string;
  in: string | null;
  out: string | null;
  minutes: number;
  outside: boolean;
  leave_type?: string | null;
  holiday?: string | null;
  note?: string | null;
  late_minutes?: number;
}

export interface AttendanceSummary {
  present: number;
  half_days: number;
  absent: number;
  paid_leave: number;
  unpaid_leave: number;
  holidays: number;
  weekly_offs: number;
  minutes: number;
  late_days?: number;
}

export interface Payslip {
  id: number;
  present_days: number;
  lop_days: number;
  net_pay: number;
  run?: { id: number; month: string; status: string; paid_at: string | null };
}

/** One rupee movement in the day book: a payment received, an expense, income without a bill, a transfer. */
export interface DayBookRow {
  /** Already in the company's timezone: "2026-10-01 14:05", or a date only for expenses. */
  at: string;
  kind: string;
  ref: string | null;
  party: string | null;
  details: string | null;
  method: string;
  in: number;
  out: number;
}

/** Accounts home (GET /books/overview). */
export interface AccountsOverview {
  month: { income: number; gst: number; expense: number; net: number; income_by_source: { job: number; walk_in: number; other?: number }; expense_by_category: Record<string, number> };
  last_month: { income: number; gst: number; expense: number; net: number };
  balances: { cash: number; bank: number; with_technicians: number; /** In technicians' office wallets. */ in_wallets?: number };
  receivables: { total: number; customers: number; buckets: { d0_30: number; d31_60: number; d61_90: number; d90_plus: number } };
  pending_cash_closes: number;
  recent: DayBookRow[];
  opening: { date: string | null; cash: number; bank: number };
}

export type DueBuckets = { total: number; d0_30: number; d31_60: number; d61_90: number; d90_plus: number };

/** A customer who still owes money (GET /books/receivables). */
export interface DueRow extends DueBuckets {
  customer: { id: number | null; name: string; phone: string | null };
  invoices: number;
  credit: boolean;
  oldest_days: number;
}

export interface PlLine {
  label: string;
  current: number;
  previous: number;
}

/** Profit & loss for a period beside the period of the same length before it (GET /books/profit-loss). */
export interface ProfitLoss {
  period: { from: string; to: string };
  previous_period: { from: string; to: string };
  income: PlLine[];
  expenses: PlLine[];
  total_income: { current: number; previous: number };
  gst: { current: number; previous: number };
  net_income: { current: number; previous: number };
  total_expense: { current: number; previous: number };
  net: { current: number; previous: number };
  margin: { current: number | null; previous: number | null };
}

export type BookMethod = 'cash' | 'upi' | 'cheque' | 'bank_transfer';

export interface Expense {
  id: number;
  expense_date: string;
  expense_category_id: number | null;
  amount: number;
  payment_method: BookMethod;
  paid_to: string | null;
  reference_no: string | null;
  description: string | null;
  branch_id: number | null;
  user_id: number | null;
  category?: Named | null;
  branch?: Named | null;
  user?: Named | null;
}

/** Money received without a bill. */
export interface Income {
  id: number;
  income_date: string;
  income_category_id: number | null;
  amount: number;
  payment_method: BookMethod;
  received_from: string | null;
  phone: string | null;
  reference_no: string | null;
  description: string | null;
  branch_id: number | null;
  user_id: number | null;
  category?: Named | null;
  branch?: Named | null;
  user?: Named | null;
}

/** A payment against a bill, as the receipts list returns it (GET /payments). */
export interface Receipt extends Payment {
  invoice?: { id: number; invoice_number: string; customer?: Named | null } | null;
}

/** Salary given before payday. It comes off the next salaries by itself. */
export interface SalaryAdvance {
  id: number;
  user_id: number;
  requested_amount: number;
  amount: number;
  outstanding: number;
  recovered: number;
  reason: string | null;
  status: 'requested' | 'approved' | 'rejected' | 'cancelled' | 'paid' | 'closed';
  months: number;
  monthly_amount: number;
  recover_from: string | null;
  decision_note: string | null;
  paid_on: string | null;
  created_at: string;
  user?: { id: number; name: string };
  decider?: { id: number; name: string } | null;
  monthly_salary?: number;
}

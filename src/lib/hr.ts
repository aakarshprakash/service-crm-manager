import { today } from './format';
import type { LeaveBalance, Named, SalaryAdvance } from './types';

/** Months as 'YYYY-MM', starting `offset` months from this one: months(0, 12) is this month and the next eleven. */
export function months(offset: number, count: number, step: 1 | -1 = 1): string[] {
  const [y, m] = today().split('-').map(Number) as [number, number];
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(y, m - 1 + offset + i * step, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

export const ADVANCE_STATUS: Record<SalaryAdvance['status'], { text: string; tone: string }> = {
  requested: { text: 'Request', tone: 'pending' },
  approved: { text: 'To pay out', tone: 'verified' },
  paid: { text: 'Being taken back', tone: 'open' },
  closed: { text: 'Settled', tone: 'completed' },
  rejected: { text: 'Rejected', tone: 'rejected' },
  cancelled: { text: 'Cancelled', tone: 'cancelled' },
};

export type Stage = 'onboarding' | 'active' | 'notice' | 'exited';
export const STAGE: Record<Stage, { text: string; tone: string }> = {
  onboarding: { text: 'Joining', tone: 'sky' },
  active: { text: 'Working', tone: 'green' },
  notice: { text: 'On notice', tone: 'amber' },
  exited: { text: 'Left', tone: 'grey' },
};

export interface EmployeeProfile {
  employee_code: string | null;
  designation: string | null;
  department: string | null;
  date_of_joining: string | null;
  date_of_leaving: string | null;
  monthly_salary: number;
  basic_salary: number | null;
  components: { name: string; type: 'earning' | 'deduction'; amount: number }[] | null;
  stage: Stage;
  bank_name: string | null;
  bank_account: string | null;
  ifsc: string | null;
  emergency_name: string | null;
  emergency_relation: string | null;
  emergency_phone: string | null;
  shift?: Named | null;
}

export interface EmployeeRow {
  id: number;
  name: string;
  phone: string | null;
  role: string;
  branch: string | null;
  stage: Stage;
  profile: EmployeeProfile | null;
  advance_outstanding: number;
}

export interface SalarySlip {
  id: number;
  payroll_run_id: number;
  user_id: number;
  days_in_month: number;
  working_days: number;
  present_days: number;
  paid_leave_days: number;
  unpaid_leave_days: number;
  absent_days: number;
  holidays: number;
  weekly_offs: number;
  lop_days: number;
  lop_amount: number;
  lop_manual?: boolean;
  gross: number;
  earnings: { name: string; amount: number }[] | null;
  deductions: { name: string; amount: number }[] | null;
  adjustments?: { name: string; type: 'earning' | 'deduction'; amount: number }[] | null;
  advance_recovery?: number;
  advance_outstanding?: number;
  net_pay: number;
  note: string | null;
  employee_code?: string | null;
  designation?: string | null;
  no_bank?: boolean;
  last_salary?: boolean;
  user?: Named;
  run?: { id: number; month: string; status: string };
}

export interface PayrollRun {
  id: number;
  month: string;
  status: 'draft' | 'finalized' | 'paid';
  total_gross: number;
  total_deductions: number;
  total_net: number;
  paid_at: string | null;
  payslips_count?: number;
  payslips?: SalarySlip[];
  /** On a draft: who worked that month but isn't on it, and why. */
  missing?: { user_id: number; name: string; reason: 'no_salary' | 'left_out' | 'new' }[];
}
export const RUN_STATUS: Record<PayrollRun['status'], { text: string; tone: string }> = {
  draft: { text: 'Draft', tone: 'amber' },
  finalized: { text: 'To pay', tone: 'sky' },
  paid: { text: 'Paid', tone: 'green' },
};

export interface EmployeeDetail {
  user: { id: number; name: string; email: string | null; phone: string | null; role: string; status: string; branch: string | null };
  profile: EmployeeProfile;
  balances: LeaveBalance[];
  documents: { id: number; type_label: string; title: string | null; expires_on: string | null; filename: string; mime: string | null }[];
  advances: SalaryAdvance[];
  payslips: SalarySlip[];
  assets: { id: number; asset_code: string; name: string; serial_no: string | null }[];
}

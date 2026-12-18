import { date, time, today } from './format';
import { addDays } from './accounts';
import type { Named } from './types';

export type EnquiryStatus = 'new' | 'follow_up' | 'converted' | 'lost';

export interface Enquiry {
  id: number;
  enquiry_number: string;
  type: 'service' | 'sales';
  status: EnquiryStatus;
  source: string;
  name: string;
  phone: string;
  email: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  brand_id: number | null;
  product: string | null;
  details: string | null;
  expected_value: number | null;
  follow_up_at: string | null;
  assigned_to: number | null;
  lost_reason: string | null;
  closed_at: string | null;
  created_at: string;
  customer?: Named | null;
  assignee?: Named | null;
  brand?: Named | null;
  creator?: Named | null;
  job?: { id: number; crm_call_id: string } | null;
  estimate?: { id: number; estimate_number: string; status: string } | null;
  notes?: { id: number; kind: 'note' | 'status'; note: string; created_at: string; user?: Named | null }[];
}

export interface EnquirySummary {
  open: number;
  due_today: number;
  overdue: number;
  converted_this_month: number;
}

export const SOURCES = [
  { value: 'phone', label: 'Phone call' },
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'website', label: 'Website' },
  { value: 'referral', label: 'Referral' },
  { value: 'dealer', label: 'Dealer' },
  { value: 'social_media', label: 'Social media' },
  { value: 'other', label: 'Other' },
];

export const ENQUIRY_STATUS: Record<EnquiryStatus, { text: string; tone: string }> = {
  new: { text: 'New', tone: 'sky' },
  follow_up: { text: 'Following up', tone: 'amber' },
  converted: { text: 'Converted', tone: 'green' },
  lost: { text: 'Lost', tone: 'grey' },
};

export const isOpenEnquiry = (e: Pick<Enquiry, 'status'>) => e.status === 'new' || e.status === 'follow_up';

/** The company-timezone day of a timestamp, as date() shows it, so it can be compared with today. */
const sameDay = (at: string, ymd: string) => date(at) === date(ymd);

/** When the next call is due, in words, and whether it is late. */
export function followUp(e: Pick<Enquiry, 'follow_up_at' | 'status'>): { text: string; late: boolean } | null {
  if (!e.follow_up_at || !isOpenEnquiry(e)) return null;
  const at = e.follow_up_at;
  const past = new Date(at).getTime() < Date.now();
  if (sameDay(at, today())) return { text: `Call today, ${time(at)}`, late: past };
  if (past) return { text: `Call was due ${date(at)}`, late: true };
  return { text: `Call ${sameDay(at, addDays(today(), 1)) ? 'tomorrow' : date(at)}, ${time(at)}`, late: false };
}

/** Days from now at 11 am: a sensible time to call someone back. */
export function callBackIn(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(11, 0, 0, 0);
  return d;
}

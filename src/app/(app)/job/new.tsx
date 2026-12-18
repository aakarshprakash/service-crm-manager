import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError, type Envelope, type Paginated } from '@/lib/api';
import { useDebounced, useLookups, useStaffOptions } from '@/lib/hooks';
import type { Customer, CustomerProduct, Job } from '@/lib/types';
import type { Enquiry } from '@/lib/enquiries';
import { Text } from '@/components/Text';
import { Button, Card, Field, Icon, Input, Muted, Screen, Segmented } from '@/components/ui';
import { DateTimeField, PickerField, SelectSheet, type Option } from '@/components/pickers';
import { UnitFields, emptyProduct, isFilled, productPayload, unitDraft, unitLabel, type ProductDraft } from '@/components/UnitFields';
import { toast } from '@/components/toast';
import { colors, radius } from '@/components/theme';

type Picker = 'type' | 'summary' | 'tech' | 'location' | 'branch' | 'customer-branch' | null;
const emptyCustomer = { name: '', phone: '', alt_phone: '', email: '', address: '', city: '', pincode: '', branch_id: null as number | null };

/** The next whole hour: a sensible default visit time (as on the web). */
function nextHour(): Date {
  const d = new Date();
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return d;
}

/** Log a customer complaint as a job card: customer, unit, complaint, visit and technician (same fields as the web). */
export default function NewJob() {
  const { customer_id: preset, enquiry_id: enquiryId } = useLocalSearchParams<{ customer_id?: string; enquiry_id?: string }>();
  const lookups = useLookups();
  const techs = useStaffOptions('technician');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [draft, setDraft] = useState<typeof emptyCustomer | null>(null);
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [form, setForm] = useState({
    complaint_type_id: null as number | null,
    complaint_summary_id: null as number | null,
    complaint_details: '',
    product_category: '',
    priority: 'medium' as 'low' | 'medium' | 'high',
    call_type: 'crm_call' as 'crm_call' | 'walk_in' | 'referral',
    service_location_id: null as number | null,
    branch_id: null as number | null,
    external_call_id: '',
    tech: null as number | null,
  });
  const [when, setWhen] = useState<Date | null>(nextHour);
  const [auto, setAuto] = useState(false);
  const [picker, setPicker] = useState<Picker>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [productError, setProductError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  // The unit this job is for: one of the customer's saved units, or a new one (unitId null).
  const [unitId, setUnitId] = useState<number | null>(null);
  const [product, setProduct] = useState<ProductDraft>({ ...emptyProduct });
  // Keeps a retry after a failed job save from adding the unit twice.
  const createdUnit = useRef<{ id: number; saved: string } | null>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const f = (n: string) => error?.field(n);

  const units = customer?.products ?? [];
  const pickUnit = (u: CustomerProduct | null) => {
    setUnitId(u?.id ?? null);
    setProduct(u ? unitDraft(u) : { ...emptyProduct });
  };
  const choose = async (id: number) => {
    const r = await api.get<Envelope<{ customer: Customer }>>(`/customers/${id}`);
    const c = r.data.customer;
    setCustomer(c);
    createdUnit.current = null;
    // A customer with a single unit almost always calls about that one.
    pickUnit(c.products?.length === 1 ? c.products[0]! : null);
    if (c.branch_id) set('branch_id', c.branch_id);
  };
  useEffect(() => {
    if (preset) choose(Number(preset)).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  // Booked from an enquiry: start with what they said on the call.
  const enquiry = useQuery({ queryKey: ['enquiry', enquiryId], queryFn: () => api.get<Envelope<Enquiry>>(`/enquiries/${enquiryId}`).then((r) => r.data), enabled: !!enquiryId }).data;
  useEffect(() => {
    const said = enquiry && [enquiry.product, enquiry.details].filter(Boolean).join(': ');
    if (said) setForm((x) => (x.complaint_details ? x : { ...x, complaint_details: said }));
  }, [enquiry]);

  const results = useQuery({
    queryKey: ['customer-search', q],
    queryFn: () => api.get<Paginated<Customer>>('/customers', { search: q, per_page: 8 }),
    enabled: q.length >= 2 && !customer && !draft,
  });

  // Suggest the service location whose PIN codes include the customer's PIN.
  const locations = lookups.data?.service_locations ?? [];
  const branches = lookups.data?.branches ?? [];
  const pin = (customer?.pincode ?? draft?.pincode ?? '').replace(/\D/g, '');
  const suggested = pin.length >= 4 ? locations.find((l) => (l.pincodes ?? '').split(/[\s,]+/).includes(pin)) : undefined;
  useEffect(() => {
    if (suggested && !form.service_location_id) set('service_location_id', suggested.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggested?.id]);

  const summaries = (lookups.data?.complaint_summaries ?? []).filter((s) => !form.complaint_type_id || !s.complaint_type_id || s.complaint_type_id === form.complaint_type_id);
  const nameOf = <T extends { id: number; name: string }>(list: T[] | undefined, id: number | null) => list?.find((x) => x.id === id)?.name ?? null;
  const chosenUnit = units.find((u) => u.id === unitId);
  const unitChanged = !!chosenUnit && JSON.stringify(product) !== JSON.stringify(unitDraft(chosenUnit));
  const hasCustomer = !!customer || !!draft;

  const submit = async () => {
    if (!when) {
      setError(new ApiError(422, 'Choose the visit date and time.', { scheduled_at: ['Choose when the technician should visit.'] }));
      toast.error('Choose the visit date and time.');
      return;
    }
    setSaving(true);
    setError(null);
    setProductError(null);
    try {
      let customerId = customer?.id;
      let productId: number | null = null;

      // Existing customer: save changes to the chosen unit, or record a new one.
      if (customer && (unitId || isFilled(product))) {
        const now = JSON.stringify(product);
        const known = unitId ? { id: unitId, saved: JSON.stringify(unitDraft(chosenUnit)) } : createdUnit.current;
        try {
          if (!known) {
            const added = await api.post<Envelope<CustomerProduct>>(`/customers/${customer.id}/products`, productPayload(product));
            createdUnit.current = { id: added.data.id, saved: now };
            productId = added.data.id;
          } else {
            if (known.saved !== now) await api.patch(`/customers/${customer.id}/products/${known.id}`, productPayload(product));
            if (!unitId) createdUnit.current = { id: known.id, saved: now };
            productId = known.id;
          }
        } catch (e) {
          const err = e instanceof ApiError ? e : new ApiError(0, (e as Error).message);
          setProductError(err);
          toast.error(Object.keys(err.errors).length ? 'Check the unit details.' : err.message);
          return;
        }
      }

      // New customer: saved together with the unit.
      if (!customerId && draft) {
        const created = await api.post<Envelope<Customer & { products?: CustomerProduct[] }>>('/customers', {
          ...draft,
          alt_phone: draft.alt_phone || null,
          email: draft.email.trim() || null,
          products: isFilled(product) ? [productPayload(product)] : [],
        });
        customerId = created.data.id;
        productId = created.data.products?.[0]?.id ?? null;
        setCustomer(created.data);
        setDraft(null);
      }
      if (!customerId) {
        setError(new ApiError(422, 'Select or add a customer.', { customer_id: ['Select or add a customer.'] }));
        return;
      }

      const res = await api.post<Envelope<Job> & { message?: string; meta?: { auto_assign?: { assigned: boolean } } }>('/jobs', {
        customer_id: customerId,
        customer_product_id: productId,
        complaint_type_id: form.complaint_type_id,
        complaint_summary_id: form.complaint_summary_id,
        complaint_details: form.complaint_details.trim() || null,
        product_category: form.product_category.trim() || null,
        priority: form.priority,
        call_type: form.call_type,
        scheduled_at: when.toISOString(),
        assigned_technician_id: auto ? null : form.tech,
        auto_assign: auto,
        service_location_id: form.service_location_id,
        branch_id: form.branch_id,
        external_call_id: form.external_call_id.trim() || null,
        // Booked from an enquiry: that enquiry is marked converted.
        ...(enquiryId ? { enquiry_id: Number(enquiryId) } : {}),
      });
      if (res.meta?.auto_assign && !res.meta.auto_assign.assigned) toast.info(res.message ?? 'Job created but not assigned.');
      else toast.success(res.message ?? 'Job created.');
      router.replace(`/job/${res.data.id}`);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, (e as Error).message);
      setError(err);
      // A new customer's unit errors come back as products.0.*.
      if (Object.keys(err.errors).some((k) => k.startsWith('products.'))) setProductError(err);
      toast.error(Object.keys(err.errors).length ? Object.values(err.errors)[0]![0]! : err.message);
    } finally {
      setSaving(false);
    }
  };

  const opts = (list: { id: number; name: string }[] | undefined): Option<number>[] => (list ?? []).map((x) => ({ value: x.id, label: x.name }));
  const unitError = (n: string) => productError?.field(n) ?? productError?.field(`products.0.${n}`);
  const techList = (techs.data ?? [])
    .slice()
    .sort((a, b) => Number(b.punch_status === 'in') - Number(a.punch_status === 'in') || a.name.localeCompare(b.name))
    .map((t) => ({
      value: t.id,
      label: t.name,
      detail: [t.punch_status === 'in' ? 'On duty' : 'Off duty', t.open_jobs !== undefined ? `${t.open_jobs} open job${t.open_jobs === 1 ? '' : 's'}` : null].filter(Boolean).join(' · '),
      tone: t.punch_status === 'in' ? colors.green : undefined,
    }));

  return (
    <Screen>
      <Card title="1. Customer">
        {customer ? (
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: radius.sm, backgroundColor: colors.bg }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: colors.text }}>{customer.name}</Text>
              <Muted>
                {customer.phone}
                {customer.city ? ` · ${customer.city}` : ''}
              </Muted>
              {!!customer.address && <Muted style={{ fontSize: 12 }}>{[customer.address, customer.pincode].filter(Boolean).join(', ')}</Muted>}
            </View>
            <Pressable
              onPress={() => {
                setCustomer(null);
                pickUnit(null);
                createdUnit.current = null;
              }}
              hitSlop={10}
              accessibilityLabel="Change customer"
            >
              <Icon name="close" color={colors.muted} />
            </Pressable>
          </View>
        ) : draft ? (
          <View style={{ gap: 12 }}>
            <Field label="Full name" required error={f('name')}>
              <Input value={draft.name} onChangeText={(v) => setDraft({ ...draft, name: v })} autoCapitalize="words" />
            </Field>
            <Field label="Mobile number" required error={f('phone')}>
              <Input value={draft.phone} onChangeText={(v) => setDraft({ ...draft, phone: v.replace(/[^\d+]/g, '') })} keyboardType="phone-pad" maxLength={15} />
            </Field>
            <Field label="Alternate number" error={f('alt_phone')}>
              <Input value={draft.alt_phone} onChangeText={(v) => setDraft({ ...draft, alt_phone: v.replace(/[^\d+]/g, '') })} keyboardType="phone-pad" maxLength={15} />
            </Field>
            <Field label="Email (optional)" error={f('email')} hint="Used to email job updates and invoices.">
              <Input value={draft.email} onChangeText={(v) => setDraft({ ...draft, email: v })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
            </Field>
            <Field label="Address" error={f('address')}>
              <Input value={draft.address} onChangeText={(v) => setDraft({ ...draft, address: v })} multiline />
            </Field>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Field label="City" error={f('city')}>
                  <Input value={draft.city} onChangeText={(v) => setDraft({ ...draft, city: v })} />
                </Field>
              </View>
              <View style={{ width: 120 }}>
                <Field label="PIN code" error={f('pincode')}>
                  <Input value={draft.pincode} onChangeText={(v) => setDraft({ ...draft, pincode: v.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={12} />
                </Field>
              </View>
            </View>
            {branches.length > 1 && <PickerField label="Branch" value={nameOf(branches, draft.branch_id)} onPress={() => setPicker('customer-branch')} error={f('branch_id')} />}
            <Button title="Search existing customers instead" variant="ghost" size="sm" onPress={() => setDraft(null)} />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Input value={search} onChangeText={setSearch} placeholder="Name, phone, CRM ID or serial number" autoCorrect={false} autoFocus />
            {f('customer_id') && <Text style={{ color: colors.red, fontSize: 12 }}>{f('customer_id')}</Text>}
            {q.length >= 2 && (
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm }}>
                {results.data?.data.map((c, i) => (
                  <Pressable key={c.id} onPress={() => choose(c.id).catch((e) => toast.error(e.message))} style={({ pressed }) => ({ padding: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border, backgroundColor: pressed ? colors.bg : '#fff', flexDirection: 'row', alignItems: 'center' })}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontWeight: '600', color: colors.text }}>{c.name}</Text>
                      <Muted style={{ fontSize: 12 }}>
                        {c.phone} · {c.city ?? '–'}
                      </Muted>
                    </View>
                    <Muted style={{ fontSize: 12 }}>{c.jobs_count ?? 0} job{c.jobs_count === 1 ? '' : 's'}</Muted>
                  </Pressable>
                ))}
                {results.data && !results.data.data.length && <Muted style={{ padding: 12, textAlign: 'center' }}>No customer matches “{q}”.</Muted>}
                {results.isFetching && !results.data && <Muted style={{ padding: 12, textAlign: 'center' }}>Searching…</Muted>}
              </View>
            )}
            <Button
              title="Add a new customer"
              icon="person-add-outline"
              variant="secondary"
              onPress={() => setDraft({ ...emptyCustomer, phone: /^\d+$/.test(q) ? q : '', name: /^\d+$/.test(q) ? '' : q })}
            />
          </View>
        )}
      </Card>

      {!hasCustomer ? (
        <Card>
          <Muted>Choose or add a customer first. Then: the unit (brand, type, model, serial no., warranty, dealer), the complaint, and the visit.</Muted>
        </Card>
      ) : (
        <>
          <Card title="2. Product">
            <View style={{ gap: 12 }}>
              <Muted style={{ fontSize: 13 }}>Which unit is it? Fill in what you know; the technician can add the rest.</Muted>
              {units.length > 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12, color: colors.muted }}>{customer?.name}’s units</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {units.map((u) => (
                      <UnitChip key={u.id} on={unitId === u.id} title={unitLabel(u)} detail={u.serial_no ? `S/N ${u.serial_no}` : undefined} onPress={() => pickUnit(u)} />
                    ))}
                    <UnitChip on={unitId === null} title="+ A different unit" dashed onPress={() => pickUnit(null)} />
                  </View>
                  {unitChanged && <Text style={{ fontSize: 12, color: colors.amber, fontWeight: '600' }}>Your changes are saved to this unit when you create the job.</Text>}
                </View>
              )}
              <UnitFields
                value={product}
                onChange={setProduct}
                fieldError={unitError}
                extra={
                  <Field label="Product category" error={f('product_category')} hint="You can search jobs by this.">
                    <Input value={form.product_category} onChangeText={(v) => set('product_category', v)} maxLength={100} placeholder="e.g. Split AC" />
                  </Field>
                }
              />
            </View>
          </Card>

          <Card title="3. Complaint">
            <View style={{ gap: 12 }}>
              <PickerField label="Service type" value={nameOf(lookups.data?.complaint_types, form.complaint_type_id)} onPress={() => setPicker('type')} error={f('complaint_type_id')} />
              <PickerField
                label="Breakdown / complaint summary"
                value={nameOf(summaries, form.complaint_summary_id)}
                placeholder={summaries.length ? 'Select…' : 'None configured'}
                disabled={!summaries.length}
                onPress={() => setPicker('summary')}
                error={f('complaint_summary_id')}
              />
              <Field label="Job summary" error={f('complaint_details')}>
                <Input value={form.complaint_details} onChangeText={(v) => set('complaint_details', v)} multiline placeholder="What does the customer report? Error codes, access notes, timing preferences…" maxLength={5000} />
              </Field>
            </View>
          </Card>

          <Card title="4. Schedule & assign">
            <View style={{ gap: 12 }}>
              <DateTimeField label="Visit date & time" required value={when} onChange={setWhen} error={f('scheduled_at')} />
              <Segmented value={auto ? 'auto' : 'pick'} onChange={(v) => setAuto(v === 'auto')} options={[{ value: 'pick', label: 'Choose technician', icon: 'person-outline' }, { value: 'auto', label: 'Auto-assign', icon: 'flash-outline' }]} />
              {auto ? (
                <Muted>Picks the technician linked to this job’s service location with the fewest open jobs, skipping anyone at the limit. Without a location, the job’s branch is used.</Muted>
              ) : (
                <PickerField label="Technician" value={nameOf(techs.data, form.tech)} placeholder="Assign later" onPress={() => setPicker('tech')} error={f('assigned_technician_id')} icon="person-outline" />
              )}
              <Field label="Priority">
                <Segmented value={form.priority} onChange={(v) => set('priority', v)} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} />
              </Field>
              <Field label="Call type" error={f('call_type')}>
                <Segmented value={form.call_type} onChange={(v) => set('call_type', v)} options={[{ value: 'crm_call', label: 'CRM call' }, { value: 'walk_in', label: 'Walk-in' }, { value: 'referral', label: 'Referral' }]} />
              </Field>
              {locations.length > 0 && (
                <PickerField
                  label="Service location"
                  value={nameOf(locations, form.service_location_id)}
                  placeholder="Not specified"
                  onPress={() => setPicker('location')}
                  error={f('service_location_id')}
                  hint={suggested && suggested.id === form.service_location_id ? `Matched from PIN code ${pin}.` : undefined}
                />
              )}
              {branches.length > 1 && <PickerField label="Branch" value={nameOf(branches, form.branch_id)} placeholder="Customer’s branch" onPress={() => setPicker('branch')} error={f('branch_id')} />}
              <Field label="External CRM call ID" error={f('external_call_id')} hint="The brand's complaint number, if any. The job number is given automatically.">
                <Input value={form.external_call_id} onChangeText={(v) => set('external_call_id', v)} maxLength={50} autoCapitalize="characters" autoCorrect={false} />
              </Field>
            </View>
          </Card>
        </>
      )}

      <Button title="Create job" size="lg" icon="checkmark" loading={saving} disabled={!customer && !(draft?.name && draft.phone)} onPress={submit} />

      <SelectSheet open={picker === 'type'} onClose={() => setPicker(null)} title="Service type" value={form.complaint_type_id ?? undefined} onSelect={(v) => setForm((x) => ({ ...x, complaint_type_id: v, complaint_summary_id: null }))} options={opts(lookups.data?.complaint_types)} />
      <SelectSheet open={picker === 'summary'} onClose={() => setPicker(null)} title="Complaint summary" value={form.complaint_summary_id ?? undefined} onSelect={(v) => set('complaint_summary_id', v)} options={opts(summaries)} />
      <SelectSheet open={picker === 'location'} onClose={() => setPicker(null)} title="Service location" value={form.service_location_id ?? undefined} onSelect={(v) => set('service_location_id', v)} options={locations.map((l) => ({ value: l.id, label: l.name, detail: l.city ?? undefined }))} />
      <SelectSheet open={picker === 'branch'} onClose={() => setPicker(null)} title="Branch" value={form.branch_id ?? undefined} onSelect={(v) => set('branch_id', v)} options={opts(branches)} />
      <SelectSheet open={picker === 'customer-branch'} onClose={() => setPicker(null)} title="Customer’s branch" value={draft?.branch_id ?? undefined} onSelect={(v) => draft && setDraft({ ...draft, branch_id: v })} options={opts(branches)} />
      <SelectSheet open={picker === 'tech'} onClose={() => setPicker(null)} title="Technician" value={form.tech ?? undefined} onSelect={(v) => set('tech', v)} options={techList} />
    </Screen>
  );
}

function UnitChip({ on, title, detail, dashed, onPress }: { on: boolean; title: string; detail?: string; dashed?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.sm, borderWidth: 1, borderStyle: dashed ? 'dashed' : 'solid', borderColor: on ? colors.brand : colors.border, backgroundColor: on ? (dashed ? colors.brandSoft : colors.brand) : '#fff' }}
    >
      <Text style={{ fontSize: 13, fontWeight: '600', color: on && !dashed ? '#fff' : on ? colors.brand : colors.text }}>{title}</Text>
      {!!detail && <Text style={{ fontSize: 11, color: on ? '#DBEAFE' : colors.muted }}>{detail}</Text>}
    </Pressable>
  );
}

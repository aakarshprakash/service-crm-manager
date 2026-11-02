import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { api, ApiError, type Envelope, type Paginated } from '@/lib/api';
import { useDebounced, useLookups, useStaffOptions } from '@/lib/hooks';
import type { Customer, Job } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Card, Field, Icon, Input, Muted, Screen, Segmented } from '@/components/ui';
import { Chip, DateField, DateTimeField, PickerField, SelectSheet, type Option } from '@/components/pickers';
import { toast } from '@/components/toast';
import { colors, radius } from '@/components/theme';

type Picker = 'product' | 'model' | 'dealer' | 'warranty' | 'service' | 'type' | 'summary' | 'tech' | 'location' | 'branch' | null;
const emptyCustomer = { name: '', phone: '', alt_phone: '', email: '', crm_id: '', address: '', city: '', pincode: '' };
const emptyProduct = { product_id: null as number | null, serial_no: '', outdoor_serial_no: '', purchase_date: '', warranty_type: '', warranty_expiry: '', dealer_id: null as number | null };
type ProductDraft = typeof emptyProduct;
const WARRANTY: Option<string>[] = [{ value: 'in_warranty', label: 'In warranty' }, { value: 'extended', label: 'Extended warranty' }, { value: 'amc', label: 'AMC' }, { value: 'out_of_warranty', label: 'Out of warranty' }];
const SERVICE_TYPES: Option<string>[] = [{ value: 'on_site', label: 'On site' }, { value: 'tele_call', label: 'Tele call' }, { value: 'office', label: 'Office' }];
const productPayload = (p: ProductDraft) => ({ product_id: p.product_id, dealer_id: p.dealer_id, serial_no: p.serial_no || null, outdoor_serial_no: p.outdoor_serial_no || null, purchase_date: p.purchase_date || null, warranty_type: p.warranty_type || null, warranty_expiry: p.warranty_expiry || null });

/** Log a customer complaint as a job, pick the visit time and the technician. */
export default function NewJob() {
  const preset = useLocalSearchParams<{ customer_id?: string }>().customer_id;
  const lookups = useLookups();
  const techs = useStaffOptions('technician');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [draft, setDraft] = useState<typeof emptyCustomer | null>(null);
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim(), 300);
  const [form, setForm] = useState({ customer_product_id: null as number | null, complaint_type_id: null as number | null, complaint_summary_id: null as number | null, complaint_details: '', summary: '', product_category: '', priority: 'medium' as 'low' | 'medium' | 'high', call_type: 'crm_call' as 'crm_call' | 'walk_in' | 'referral', service_type: null as string | null, service_location_id: null as number | null, branch_id: null as number | null, crm_call_id: '', tech: null as number | null });
  // Corrections to the existing customer and product on record, saved with the job.
  const [contact, setContact] = useState({ alt_phone: '', email: '', crm_id: '', address: '', city: '', pincode: '' });
  const [details, setDetails] = useState<ProductDraft>(emptyProduct);
  // A product that isn't on the customer's record yet.
  const [newProduct, setNewProduct] = useState<ProductDraft | null>(null);
  // Keeps a retry after a failed job save from creating the product twice.
  const createdProduct = useRef<number | null>(null);
  const [when, setWhen] = useState<Date | null>(null);
  const [auto, setAuto] = useState(false);
  const [picker, setPicker] = useState<Picker>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const f = (n: string) => error?.field(n);

  const choose = async (id: number) => {
    const r = await api.get<Envelope<{ customer: Customer }>>(`/customers/${id}`);
    setCustomer(r.data.customer);
    set('customer_product_id', r.data.customer.products?.length === 1 ? r.data.customer.products[0]!.id : null);
  };
  useEffect(() => {
    if (preset) choose(Number(preset)).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  const results = useQuery({
    queryKey: ['customer-search', q],
    queryFn: () => api.get<Paginated<Customer>>('/customers', { search: q, per_page: 8 }),
    enabled: q.length >= 2 && !customer && !draft,
  });

  // Suggest the service location whose PIN codes include the customer's PIN.
  const locations = lookups.data?.service_locations ?? [];
  const pin = (customer ? contact.pincode : draft?.pincode ?? '').replace(/\D/g, '');
  useEffect(() => {
    setContact({ alt_phone: customer?.alt_phone ?? '', email: customer?.email ?? '', crm_id: customer?.crm_id ?? '', address: customer?.address ?? '', city: customer?.city ?? '', pincode: customer?.pincode ?? '' });
  }, [customer?.id]);
  const pickedProduct = customer?.products?.find((p) => p.id === form.customer_product_id);
  useEffect(() => {
    setDetails({
      product_id: pickedProduct?.product_id ?? pickedProduct?.product?.id ?? null,
      serial_no: pickedProduct?.serial_no ?? '',
      outdoor_serial_no: pickedProduct?.outdoor_serial_no ?? '',
      purchase_date: pickedProduct?.purchase_date ?? '',
      warranty_type: pickedProduct?.warranty_type ?? '',
      warranty_expiry: pickedProduct?.warranty_expiry ?? '',
      dealer_id: pickedProduct?.dealer_id ?? pickedProduct?.dealer?.id ?? null,
    });
  }, [pickedProduct?.id]);
  useEffect(() => {
    if (pin.length < 6 || form.service_location_id) return;
    const match = locations.find((l) => (l.pincodes ?? '').split(/[\s,]+/).includes(pin));
    if (match) set('service_location_id', match.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pin, locations.length]);

  const summaries = (lookups.data?.complaint_summaries ?? []).filter((s) => !form.complaint_type_id || !s.complaint_type_id || s.complaint_type_id === form.complaint_type_id);
  const products = customer?.products ?? [];
  const productLabel = (id: number | null) => {
    const p = products.find((x) => x.id === id);
    return p ? [p.product?.brand?.name, p.product?.model_name].filter(Boolean).join(' ') + (p.serial_no ? ` · SN ${p.serial_no}` : '') || 'Product' : null;
  };
  const nameOf = <T extends { id: number; name: string }>(list: T[] | undefined, id: number | null) => list?.find((x) => x.id === id)?.name ?? null;
  const modelName = (m: { model_name: string; brand?: { name: string } | null }) => [m.brand?.name, m.model_name].filter(Boolean).join(' ');
  // The product being filled in: a new one, or the existing one that was picked.
  const activeProduct = newProduct ?? details;
  const patchProduct = (patch: Partial<ProductDraft>) => (newProduct ? setNewProduct({ ...newProduct, ...patch }) : setDetails({ ...details, ...patch }));
  const pickedModel = lookups.data?.products.find((m) => m.id === activeProduct.product_id);
  const productForm = (onCancel?: () => void) => (
    <>
      <PickerField label="Product model" value={pickedModel ? modelName(pickedModel) : null} placeholder="Select…" onPress={() => setPicker('model')} error={f('product_id')} />
      <Field label="Serial no." error={f('serial_no')}>
        <Input value={activeProduct.serial_no} onChangeText={(v) => patchProduct({ serial_no: v })} autoCapitalize="characters" maxLength={100} />
      </Field>
      <Field label="Outdoor unit serial" error={f('outdoor_serial_no')}>
        <Input value={activeProduct.outdoor_serial_no} onChangeText={(v) => patchProduct({ outdoor_serial_no: v })} autoCapitalize="characters" maxLength={100} />
      </Field>
      <DateField label="Purchase date" value={activeProduct.purchase_date} onChange={(v) => patchProduct({ purchase_date: v })} error={f('purchase_date')} maxToday />
      <PickerField label="Dealer" value={nameOf(lookups.data?.dealers, activeProduct.dealer_id)} placeholder="Select…" onPress={() => setPicker('dealer')} error={f('dealer_id')} />
      <PickerField label="Warranty" value={WARRANTY.find((w) => w.value === activeProduct.warranty_type)?.label ?? null} placeholder="Select…" onPress={() => setPicker('warranty')} error={f('warranty_type')} />
      <DateField label="Warranty expiry" value={activeProduct.warranty_expiry} onChange={(v) => patchProduct({ warranty_expiry: v })} error={f('warranty_expiry')} />
      {onCancel && <Button title="Don’t add a product" variant="ghost" size="sm" onPress={onCancel} />}
    </>
  );

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      let customerId = customer?.id;
      let productId = form.customer_product_id;
      if (!customerId && draft) {
        const created = await api.post<Envelope<Customer>>('/customers', { ...draft, alt_phone: draft.alt_phone || null, email: draft.email || null, crm_id: draft.crm_id || null, products: newProduct ? [productPayload(newProduct)] : [] });
        customerId = created.data.id;
        createdProduct.current = created.data.products?.[0]?.id ?? null;
        setCustomer(created.data);
        setDraft(null);
      }
      if (!customerId) {
        setError(new ApiError(422, 'Select or add a customer.', { customer_id: ['Select or add a customer.'] }));
        return;
      }
      if (newProduct) {
        if (!createdProduct.current) {
          const added = await api.post<Envelope<{ id: number }>>(`/customers/${customerId}/products`, productPayload(newProduct));
          createdProduct.current = added.data.id;
        }
        productId = createdProduct.current;
      }
      const res = await api.post<Envelope<Job> & { message?: string; meta?: { auto_assign?: { assigned: boolean } } }>('/jobs', {
        customer_id: customerId,
        customer_product_id: productId,
        ...(customer ? { alt_phone: contact.alt_phone || null, email: contact.email || null, crm_id: contact.crm_id || null, address: contact.address || null, city: contact.city || null, pincode: contact.pincode || null } : {}),
        ...(pickedProduct && !newProduct ? productPayload(details) : {}),
        summary: form.summary || null,
        product_category: form.product_category || null,
        crm_call_id: form.crm_call_id || null,
        branch_id: form.branch_id,
        complaint_type_id: form.complaint_type_id,
        complaint_summary_id: form.complaint_summary_id,
        complaint_details: form.complaint_details || null,
        priority: form.priority,
        call_type: form.call_type,
        service_type: form.service_type,
        scheduled_at: when?.toISOString() ?? null,
        assigned_technician_id: auto ? null : form.tech,
        auto_assign: auto,
        service_location_id: form.service_location_id,
      });
      if (res.meta?.auto_assign && !res.meta.auto_assign.assigned) toast.info(res.message ?? 'Job created but not assigned.');
      else toast.success(res.message ?? 'Job created.');
      router.replace(`/job/${res.data.id}`);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, (e as Error).message);
      setError(err);
      if (!Object.keys(err.errors).length) toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const opts = (list: { id: number; name: string }[] | undefined): Option<number>[] => (list ?? []).map((x) => ({ value: x.id, label: x.name }));

  return (
    <Screen>
      <Card title="Customer">
        {customer ? (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: radius.sm, backgroundColor: colors.bg }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{customer.name}</Text>
                <Muted>
                  {customer.phone}
                  {customer.city ? ` · ${customer.city}` : ''}
                </Muted>
              </View>
              <Pressable onPress={() => { setCustomer(null); set('customer_product_id', null); setNewProduct(null); createdProduct.current = null; }} hitSlop={10} accessibilityLabel="Change customer">
                <Icon name="close" color={colors.muted} />
              </Pressable>
            </View>
            {newProduct ? (
              productForm(() => setNewProduct(null))
            ) : (
              <>
                {products.length > 0 && <PickerField label="Product" value={productLabel(form.customer_product_id)} placeholder="Not specified" onPress={() => setPicker('product')} error={f('customer_product_id')} />}
                {pickedProduct && productForm()}
                <Button title="Add another product" icon="add" variant="ghost" size="sm" onPress={() => { setNewProduct({ ...emptyProduct }); set('customer_product_id', null); }} />
              </>
            )}
            <Field label="Address" error={f('address')} hint="Changes here update the customer’s record when you create the job.">
              <Input value={contact.address} onChangeText={(v) => setContact({ ...contact, address: v })} multiline maxLength={500} />
            </Field>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Field label="City" error={f('city')}>
                  <Input value={contact.city} onChangeText={(v) => setContact({ ...contact, city: v })} maxLength={100} />
                </Field>
              </View>
              <View style={{ width: 120 }}>
                <Field label="PIN code" error={f('pincode')}>
                  <Input value={contact.pincode} onChangeText={(v) => setContact({ ...contact, pincode: v.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={6} />
                </Field>
              </View>
            </View>
            <Field label="Alternate number" error={f('alt_phone')}>
              <Input value={contact.alt_phone} onChangeText={(v) => setContact({ ...contact, alt_phone: v.replace(/[^\d+]/g, '') })} keyboardType="phone-pad" maxLength={15} />
            </Field>
            <Field label="Email" error={f('email')}>
              <Input value={contact.email} onChangeText={(v) => setContact({ ...contact, email: v })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={150} />
            </Field>
            <Field label="CRM ID" error={f('crm_id')} hint="From your brand / OEM CRM, if any.">
              <Input value={contact.crm_id} onChangeText={(v) => setContact({ ...contact, crm_id: v })} autoCorrect={false} maxLength={50} />
            </Field>
          </View>
        ) : draft ? (
          <View style={{ gap: 12 }}>
            <Field label="Name" required error={f('name')}>
              <Input value={draft.name} onChangeText={(v) => setDraft({ ...draft, name: v })} autoCapitalize="words" />
            </Field>
            <Field label="Mobile number" required error={f('phone')}>
              <Input value={draft.phone} onChangeText={(v) => setDraft({ ...draft, phone: v.replace(/[^\d+]/g, '') })} keyboardType="phone-pad" maxLength={15} />
            </Field>
            <Field label="Alternate number" error={f('alt_phone')}>
              <Input value={draft.alt_phone} onChangeText={(v) => setDraft({ ...draft, alt_phone: v.replace(/[^\d+]/g, '') })} keyboardType="phone-pad" maxLength={15} />
            </Field>
            <Field label="Email" error={f('email')}>
              <Input value={draft.email} onChangeText={(v) => setDraft({ ...draft, email: v })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} maxLength={150} />
            </Field>
            <Field label="CRM ID" error={f('crm_id')} hint="From your brand / OEM CRM, if any.">
              <Input value={draft.crm_id} onChangeText={(v) => setDraft({ ...draft, crm_id: v })} autoCorrect={false} maxLength={50} />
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
                  <Input value={draft.pincode} onChangeText={(v) => setDraft({ ...draft, pincode: v.replace(/\D/g, '') })} keyboardType="number-pad" maxLength={6} />
                </Field>
              </View>
            </View>
            {newProduct ? productForm(() => setNewProduct(null)) : <Button title="Add a product" icon="add" variant="ghost" size="sm" onPress={() => setNewProduct({ ...emptyProduct })} />}
            <Button title="Search existing customers instead" variant="ghost" size="sm" onPress={() => { setDraft(null); setNewProduct(null); }} />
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

      <Card title="Complaint">
        <View style={{ gap: 12 }}>
          <Field label="Job summary" error={f('summary')} hint="One line that says what this job is about.">
            <Input value={form.summary} onChangeText={(v) => set('summary', v)} placeholder="e.g. AC not cooling in the bedroom" maxLength={255} />
          </Field>
          <Field label="Product category" error={f('product_category')} hint="Type or pick one. Left blank, it comes from the product.">
            <Input value={form.product_category} onChangeText={(v) => set('product_category', v)} maxLength={100} />
          </Field>
          {(lookups.data?.categories.length ?? 0) > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
              {lookups.data?.categories.map((c) => (
                <Chip key={c.id} label={c.name} on={form.product_category === c.name} onPress={() => set('product_category', c.name)} />
              ))}
            </ScrollView>
          )}
          <PickerField label="Complaint type" value={nameOf(lookups.data?.complaint_types, form.complaint_type_id)} onPress={() => setPicker('type')} error={f('complaint_type_id')} />
          {summaries.length > 0 && <PickerField label="Summary" value={nameOf(summaries, form.complaint_summary_id)} placeholder="Optional" onPress={() => setPicker('summary')} />}
          <Field label="Details" error={f('complaint_details')}>
            <Input value={form.complaint_details} onChangeText={(v) => set('complaint_details', v)} multiline placeholder="What does the customer report?" maxLength={2000} />
          </Field>
          <Field label="Priority">
            <Segmented value={form.priority} onChange={(v) => set('priority', v)} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} />
          </Field>
          <Field label="Call type" error={f('call_type')}>
            <Segmented value={form.call_type} onChange={(v) => set('call_type', v)} options={[{ value: 'crm_call', label: 'CRM call' }, { value: 'walk_in', label: 'Walk-in' }, { value: 'referral', label: 'Referral' }]} />
          </Field>
        </View>
      </Card>

      <Card title="Visit & technician">
        <View style={{ gap: 12 }}>
          <PickerField label="Service type" value={SERVICE_TYPES.find((t) => t.value === form.service_type)?.label ?? null} placeholder="Decide later" onPress={() => setPicker('service')} error={f('service_type')} />
          <DateTimeField label="Visit date & time" value={when} onChange={setWhen} allowClear error={f('scheduled_at')} />
          {locations.length > 0 && <PickerField label="Service location" value={nameOf(locations, form.service_location_id)} placeholder="Not specified" onPress={() => setPicker('location')} hint={pin.length === 6 && form.service_location_id ? `Suggested from PIN ${pin}` : undefined} />}
          {(lookups.data?.branches.length ?? 0) > 1 && <PickerField label="Branch" value={nameOf(lookups.data?.branches, form.branch_id)} placeholder="Customer’s branch" onPress={() => setPicker('branch')} error={f('branch_id')} />}
          <Field label="External CRM call ID" error={f('crm_call_id')} hint="Leave blank to auto-generate.">
            <Input value={form.crm_call_id} onChangeText={(v) => set('crm_call_id', v)} autoCorrect={false} maxLength={50} />
          </Field>
          <Segmented value={auto ? 'auto' : 'pick'} onChange={(v) => setAuto(v === 'auto')} options={[{ value: 'pick', label: 'Choose technician', icon: 'person-outline' }, { value: 'auto', label: 'Auto-assign', icon: 'flash-outline' }]} />
          {auto ? (
            <Muted>Picks the technician covering this location (or branch) with the fewest open jobs.</Muted>
          ) : (
            <PickerField label="Technician" value={nameOf(techs.data, form.tech)} placeholder="Assign later" onPress={() => setPicker('tech')} error={f('assigned_technician_id')} icon="person-outline" />
          )}
        </View>
      </Card>

      <Button title="Create job" size="lg" icon="checkmark" loading={saving} disabled={!customer && !(draft?.name && draft.phone)} onPress={submit} />

      <SelectSheet open={picker === 'product'} onClose={() => setPicker(null)} title="Product" value={form.customer_product_id ?? undefined} onSelect={(v) => set('customer_product_id', v)} options={products.map((p) => ({ value: p.id, label: productLabel(p.id) ?? 'Product', detail: p.under_warranty === undefined ? undefined : p.under_warranty ? 'Under warranty' : 'Out of warranty' }))} />
      <SelectSheet open={picker === 'model'} onClose={() => setPicker(null)} title="Product model" value={activeProduct.product_id ?? undefined} onSelect={(v) => patchProduct({ product_id: v })} options={(lookups.data?.products ?? []).map((m) => ({ value: m.id, label: modelName(m), detail: m.category?.name ?? undefined }))} />
      <SelectSheet open={picker === 'dealer'} onClose={() => setPicker(null)} title="Dealer" value={activeProduct.dealer_id ?? undefined} onSelect={(v) => patchProduct({ dealer_id: v })} options={opts(lookups.data?.dealers)} />
      <SelectSheet open={picker === 'warranty'} onClose={() => setPicker(null)} title="Warranty" value={activeProduct.warranty_type || undefined} onSelect={(v) => patchProduct({ warranty_type: v })} options={WARRANTY} />
      <SelectSheet open={picker === 'branch'} onClose={() => setPicker(null)} title="Branch" value={form.branch_id ?? undefined} onSelect={(v) => set('branch_id', v)} options={opts(lookups.data?.branches)} />
      <SelectSheet open={picker === 'service'} onClose={() => setPicker(null)} title="Service type" value={form.service_type ?? undefined} onSelect={(v) => set('service_type', v)} options={SERVICE_TYPES} />
      <SelectSheet open={picker === 'type'} onClose={() => setPicker(null)} title="Complaint type" value={form.complaint_type_id ?? undefined} onSelect={(v) => { set('complaint_type_id', v); set('complaint_summary_id', null); }} options={opts(lookups.data?.complaint_types)} />
      <SelectSheet open={picker === 'summary'} onClose={() => setPicker(null)} title="Complaint summary" value={form.complaint_summary_id ?? undefined} onSelect={(v) => set('complaint_summary_id', v)} options={opts(summaries)} />
      <SelectSheet open={picker === 'location'} onClose={() => setPicker(null)} title="Service location" value={form.service_location_id ?? undefined} onSelect={(v) => set('service_location_id', v)} options={locations.map((l) => ({ value: l.id, label: l.name, detail: l.city ?? undefined }))} />
      <SelectSheet
        open={picker === 'tech'}
        onClose={() => setPicker(null)}
        title="Technician"
        value={form.tech ?? undefined}
        onSelect={(v) => set('tech', v)}
        options={(techs.data ?? []).slice().sort((a, b) => Number(b.punch_status === 'in') - Number(a.punch_status === 'in')).map((t) => ({ value: t.id, label: t.name, detail: t.punch_status === 'in' ? 'On duty now' : 'Off duty', tone: t.punch_status === 'in' ? colors.green : undefined }))}
      />
    </Screen>
  );
}

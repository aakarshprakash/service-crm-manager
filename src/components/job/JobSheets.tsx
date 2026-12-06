import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiError, type Envelope } from '@/lib/api';
import { fieldError, useApiMutation, useLookups } from '@/lib/hooks';
import type { Customer, CustomerProduct, Job } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Field, Input, Muted, Segmented, Sheet } from '@/components/ui';
import { PickerField, SelectSheet, type Option } from '@/components/pickers';
import { UnitFields, emptyProduct, productPayload, unitDraft, unitLabel, type ProductDraft } from '@/components/UnitFields';
import { colors, radius } from '@/components/theme';

const jobKeys = (job: Job) => [['job', String(job.id)], ['jobs'], ['dashboard']];

/** The job waits for a part: say which. Also used to change the note on a part-pending job. */
export function PartPendingSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const changing = job.status === 'part_pending';
  const [note, setNote] = useState(changing ? job.part_pending_note ?? '' : '');
  const m = useApiMutation(() => api.post(`/jobs/${job.id}/part-pending`, { note: note.trim() }), { invalidate: jobKeys(job), toastValidation: false, onSuccess: onClose });
  return (
    <Sheet
      open
      onClose={onClose}
      title={changing ? 'Change part pending note' : 'Mark part pending'}
      footer={<Button title={changing ? 'Save note' : 'Mark part pending'} loading={m.isPending} disabled={!note.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
    >
      <Muted>{changing ? 'Update which part the job is waiting for.' : 'The job waits until the part arrives. Use Order part to track the order, then Part received when it can go ahead.'}</Muted>
      <Field label="Which part is it waiting for?" required error={fieldError(m.error, 'note')}>
        <Input value={note} onChangeText={setNote} multiline maxLength={500} placeholder="e.g. PCB for indoor unit, ordered from Lloyd" autoFocus />
      </Field>
    </Sheet>
  );
}

/** A completed job is changed by reopening it, with the user's own password. */
export function ReopenSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const [status, setStatus] = useState<'part_pending' | 'pending'>('part_pending');
  const [note, setNote] = useState('');
  const [password, setPassword] = useState('');
  const m = useApiMutation(() => api.post(`/jobs/${job.id}/reopen`, { status, note: note.trim(), password }), { invalidate: jobKeys(job), toastValidation: false, onSuccess: onClose });
  const err = (k: string) => fieldError(m.error, k);
  return (
    <Sheet
      open
      onClose={onClose}
      title={`Reopen ${job.crm_call_id}`}
      footer={<Button title="Reopen job" loading={m.isPending} disabled={!note.trim() || !password} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
    >
      <Muted>This job is completed. To change it, reopen it. The bill and payments already taken stay as they are.</Muted>
      <Field label="Reopen as" error={err('status')}>
        <Segmented value={status} onChange={setStatus} options={[{ value: 'part_pending', label: 'Part pending' }, { value: 'pending', label: 'Pending' }]} />
      </Field>
      <Field label={status === 'part_pending' ? 'Which part is it waiting for?' : 'Why is it being reopened?'} required error={err('note')}>
        <Input value={note} onChangeText={setNote} multiline maxLength={500} />
      </Field>
      <Field label="Your password" required error={err('password')} hint="Reopening changes a closed job, so it needs your password.">
        <Input value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="password" />
      </Field>
    </Sheet>
  );
}

/** The office records the customer's feedback on a completed job and marks it collected. */
export function FeedbackSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const [code, setCode] = useState(job.customer_satisfaction_code ?? '');
  const [note, setNote] = useState(job.feedback_note ?? '');
  const m = useApiMutation(() => api.post(`/jobs/${job.id}/feedback`, { customer_satisfaction_code: code.trim() || null, note: note.trim() || null }), {
    invalidate: jobKeys(job),
    toastValidation: false,
    onSuccess: onClose,
  });
  const collected = !!job.feedback_taken_by;
  return (
    <Sheet
      open
      onClose={onClose}
      title={collected ? 'Update feedback' : 'Customer feedback'}
      footer={<Button title={collected ? 'Save feedback' : 'Mark feedback collected'} variant="success" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
    >
      <Muted>Call the customer, note what they said and mark the feedback collected. The job then leaves the technician’s app.</Muted>
      <Field label="Customer Satisfaction Code" error={fieldError(m.error, 'customer_satisfaction_code')} hint="Given by the customer. The technician usually enters it on site.">
        <Input value={code} onChangeText={setCode} maxLength={50} autoCapitalize="characters" autoCorrect={false} />
      </Field>
      <Field label="Remarks" error={fieldError(m.error, 'note')}>
        <Input value={note} onChangeText={setNote} multiline maxLength={500} placeholder="What the customer said about the service" />
      </Field>
    </Sheet>
  );
}

/** Save a customer's location from a WhatsApp or Google Maps link they sent. */
export function LocationLinkSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const qc = useQueryClient();
  const [link, setLink] = useState('');
  const m = useApiMutation(() => api.post(`/jobs/${job.id}/location`, { link: link.trim() }), {
    invalidate: jobKeys(job),
    toastValidation: false,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['customer', String(job.customer_id)] });
      onClose();
    },
  });
  return (
    <Sheet open onClose={onClose} title="Set location from a link" footer={<Button title="Save location" loading={m.isPending} disabled={!link.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>Paste the location the customer shared on WhatsApp, or a Google Maps link. It is saved on the customer and the technician is told.</Muted>
      <Field label="Map link" required error={fieldError(m.error, 'link') ?? fieldError(m.error, 'lat')}>
        <Input value={link} onChangeText={setLink} placeholder="https://maps.app.goo.gl/…" autoCapitalize="none" autoCorrect={false} keyboardType="url" multiline />
      </Field>
    </Sheet>
  );
}

/** Fill in the unit's model number on its own (the job card shows "Set model" when it's missing). */
export function SetModelSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const unit = job.customer_product!;
  const [model, setModel] = useState(unit.model_no ?? '');
  const m = useApiMutation(() => api.patch(`/customers/${job.customer_id}/products/${unit.id}`, { model_no: model.trim() || null }), {
    invalidate: [...jobKeys(job), ['lookups']],
    toastValidation: false,
    onSuccess: onClose,
  });
  return (
    <Sheet open onClose={onClose} title="Model number" footer={<Button title="Save model" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Field label="Model" error={fieldError(m.error, 'model_no')} hint="Type it as shown on the unit.">
        <Input value={model} onChangeText={setModel} autoCapitalize="characters" autoCorrect={false} maxLength={150} autoFocus />
      </Field>
    </Sheet>
  );
}

type Picker = 'type' | 'summary' | 'location' | 'branch' | null;

/**
 * Edit a job (not its visit time or technician): the brand's call ID, which unit and its details, the complaint,
 * priority, call type, service location and branch. Same rules as the web's Edit job.
 */
export function EditJobSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const lookups = useLookups();
  const qc = useQueryClient();
  const customer = useQuery({
    queryKey: ['customer', String(job.customer_id)],
    queryFn: () => api.get<Envelope<{ customer: Customer & { products?: CustomerProduct[] } }>>(`/customers/${job.customer_id}`).then((r) => r.data),
  });
  const units = customer.data?.customer.products ?? (job.customer_product ? [job.customer_product] : []);
  const [unitId, setUnitId] = useState<number | null>(job.customer_product_id ?? job.customer_product?.id ?? null);
  const [product, setProduct] = useState<ProductDraft>(unitDraft(job.customer_product));
  const [form, setForm] = useState({
    external_call_id: job.external_call_id ?? '',
    complaint_type_id: job.complaint_type_id ?? job.complaint_type?.id ?? null,
    complaint_summary_id: job.complaint_summary_id ?? job.complaint_summary?.id ?? null,
    complaint_details: job.complaint_details ?? '',
    product_category: job.product_category ?? '',
    customer_satisfaction_code: job.customer_satisfaction_code ?? '',
    priority: job.priority,
    call_type: job.call_type,
    service_location_id: job.service_location_id ?? job.service_location?.id ?? null,
    branch_id: job.branch_id ?? job.branch?.id ?? null,
  });
  const [picker, setPicker] = useState<Picker>(null);
  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const [unitError, setUnitError] = useState<ApiError | null>(null);

  const l = lookups.data;
  const summaries = useMemo(
    () => (l?.complaint_summaries ?? []).filter((c) => !form.complaint_type_id || !c.complaint_type_id || c.complaint_type_id === form.complaint_type_id),
    [l, form.complaint_type_id],
  );
  const nameOf = (list: { id: number; name: string }[] | undefined, id: number | null) => list?.find((x) => x.id === id)?.name ?? null;
  const opts = (list: { id: number; name: string }[] | undefined): Option<number>[] => (list ?? []).map((x) => ({ value: x.id, label: x.name }));
  const pickUnit = (u: CustomerProduct | null) => {
    setUnitId(u?.id ?? null);
    setProduct(u ? unitDraft(u) : { ...emptyProduct });
  };

  const m = useApiMutation(
    async () => {
      setUnitError(null);
      // 1. The unit: save the chosen one only if its details changed, or record a new one.
      let productId = unitId;
      const hasProduct = product.brand_id || product.model_no.trim() || product.category_id || product.serial_no.trim();
      const saved = units.find((u) => u.id === productId);
      try {
        if (productId) {
          if (!saved || JSON.stringify(unitDraft(saved)) !== JSON.stringify(product)) await api.patch(`/customers/${job.customer_id}/products/${productId}`, productPayload(product));
        } else if (hasProduct) {
          productId = (await api.post<Envelope<CustomerProduct>>(`/customers/${job.customer_id}/products`, productPayload(product))).data.id;
          setUnitId(productId);
        }
      } catch (e) {
        if (e instanceof ApiError) setUnitError(e);
        throw e;
      }
      // 2. The job.
      const ext = form.external_call_id.trim();
      return api.patch(`/jobs/${job.id}`, {
        customer_product_id: productId ?? null,
        // Sent only when changed, so saving other details never trips over the number.
        external_call_id: ext === (job.external_call_id ?? '') ? undefined : ext || null,
        complaint_type_id: form.complaint_type_id,
        complaint_summary_id: form.complaint_summary_id,
        // Sent only when changed, so formatting typed on the web is kept.
        complaint_details: form.complaint_details === (job.complaint_details ?? '') ? undefined : form.complaint_details.trim() || null,
        product_category: form.product_category.trim() || null,
        customer_satisfaction_code: form.customer_satisfaction_code.trim() || null,
        priority: form.priority,
        // Portal jobs keep their call type: it can't be picked by hand.
        call_type: form.call_type === job.call_type ? undefined : form.call_type,
        service_location_id: form.service_location_id,
        branch_id: form.branch_id,
      });
    },
    {
      invalidate: [...jobKeys(job), ['lookups']],
      toastValidation: false,
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: ['customer', String(job.customer_id)] });
        onClose();
      },
    },
  );
  const f = (k: string) => fieldError(m.error, k);
  const locations = l?.service_locations ?? [];
  const branches = l?.branches ?? [];

  return (
    <Sheet open onClose={onClose} title={`Edit ${job.crm_call_id}`} footer={<Button title="Save changes" loading={m.isPending} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>Use Reschedule to change the visit time and Assign to change the technician.</Muted>
      <Field label="External CRM call ID" error={f('external_call_id')} hint={`The brand's complaint number, if any. It must not be on another job. The job number ${job.crm_call_id} stays the same.`}>
        <Input value={form.external_call_id} onChangeText={(v) => set('external_call_id', v)} maxLength={50} autoCapitalize="characters" autoCorrect={false} />
      </Field>

      {units.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }}>Which unit is this job for?</Text>
          {units.length > 1 && <Muted style={{ fontSize: 12 }}>The customer has more than one unit: pick the right one before changing its details.</Muted>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {units.map((u) => (
              <UnitChip key={u.id} on={unitId === u.id} title={unitLabel(u)} detail={u.serial_no ? `S/N ${u.serial_no}` : undefined} onPress={() => pickUnit(u)} />
            ))}
            <UnitChip on={unitId === null} title="+ A different unit" dashed onPress={() => pickUnit(null)} />
          </View>
          {f('customer_product_id') && <Text style={{ color: colors.red, fontSize: 12 }}>{f('customer_product_id')}</Text>}
        </View>
      )}
      <UnitFields
        value={product}
        onChange={setProduct}
        fieldError={(n) => unitError?.field(n)}
        extra={
          <Field label="Product category" error={f('product_category')} hint="You can search jobs by this.">
            <Input value={form.product_category} onChangeText={(v) => set('product_category', v)} maxLength={100} placeholder="e.g. Split AC" />
          </Field>
        }
      />

      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.muted, letterSpacing: 0.5, marginTop: 4 }}>COMPLAINT</Text>
      <PickerField label="Service type" value={nameOf(l?.complaint_types, form.complaint_type_id)} onPress={() => setPicker('type')} error={f('complaint_type_id')} />
      <PickerField
        label="Breakdown / complaint summary"
        value={nameOf(summaries, form.complaint_summary_id)}
        placeholder={summaries.length ? 'Select…' : 'None configured'}
        disabled={!summaries.length}
        onPress={() => setPicker('summary')}
        error={f('complaint_summary_id')}
      />
      <Field label="Job summary" error={f('complaint_details')}>
        <Input value={form.complaint_details} onChangeText={(v) => set('complaint_details', v)} multiline maxLength={5000} />
      </Field>
      <Field label="Customer Satisfaction Code" error={f('customer_satisfaction_code')} hint="Given by the customer. The technician usually enters it.">
        <Input value={form.customer_satisfaction_code} onChangeText={(v) => set('customer_satisfaction_code', v)} maxLength={50} autoCapitalize="characters" autoCorrect={false} />
      </Field>
      <Field label="Priority" error={f('priority')}>
        <Segmented value={form.priority} onChange={(v) => set('priority', v)} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} />
      </Field>
      {form.call_type === 'portal' ? (
        <Field label="Call type" hint="Raised by the customer on the portal; this can't be changed.">
          <Text style={{ color: colors.text }}>Customer portal</Text>
        </Field>
      ) : (
        <Field label="Call type" error={f('call_type')}>
          <Segmented value={form.call_type} onChange={(v) => set('call_type', v)} options={[{ value: 'crm_call', label: 'CRM call' }, { value: 'walk_in', label: 'Walk-in' }, { value: 'referral', label: 'Referral' }]} />
        </Field>
      )}
      {locations.length > 0 && (
        <PickerField label="Service location" value={nameOf(locations, form.service_location_id)} placeholder="Not specified" onPress={() => setPicker('location')} error={f('service_location_id')} />
      )}
      {branches.length > 1 && <PickerField label="Branch" value={nameOf(branches, form.branch_id)} onPress={() => setPicker('branch')} error={f('branch_id')} />}

      <SelectSheet open={picker === 'type'} onClose={() => setPicker(null)} title="Service type" value={form.complaint_type_id ?? undefined} onSelect={(v) => setForm((x) => ({ ...x, complaint_type_id: v, complaint_summary_id: null }))} options={opts(l?.complaint_types)} />
      <SelectSheet open={picker === 'summary'} onClose={() => setPicker(null)} title="Complaint summary" value={form.complaint_summary_id ?? undefined} onSelect={(v) => set('complaint_summary_id', v)} options={opts(summaries)} />
      <SelectSheet
        open={picker === 'location'}
        onClose={() => setPicker(null)}
        title="Service location"
        value={form.service_location_id ?? undefined}
        onSelect={(v) => set('service_location_id', v)}
        options={locations.map((x) => ({ value: x.id, label: x.name, detail: x.city ?? undefined }))}
      />
      <SelectSheet open={picker === 'branch'} onClose={() => setPicker(null)} title="Branch" value={form.branch_id ?? undefined} onSelect={(v) => set('branch_id', v)} options={opts(branches)} />
    </Sheet>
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

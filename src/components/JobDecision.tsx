import { useState } from 'react';
import { View } from 'react-native';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { dateTime } from '@/lib/format';
import { fieldError, useApiMutation } from '@/lib/hooks';
import type { Job } from '@/lib/types';
import { Text } from '@/components/Text';
import { Button, Field, Icon, Input, Muted, Sheet } from '@/components/ui';
import { colors, radius } from '@/components/theme';

/** What the technician is waiting on the office to decide, if anything (same rules as the web job page). */
export function decisionOf(job: Job): 'cancel' | 'resume' | null {
  if (job.status === 'cancel_requested') return 'cancel';
  if (job.needs_resume_approval) return 'resume';
  return null;
}

const invalidate = (job: Job) => [['job', String(job.id)], ['jobs'], ['dashboard'], ['job-requests']];

/**
 * The technician asked to cancel the job, or needs approval before going back to it.
 * Shows who asked and why, with the decision buttons for roles that may decide.
 */
export function JobDecision({ job, compact }: { job: Job; compact?: boolean }) {
  const { can } = useAuth();
  const [sheet, setSheet] = useState<'approve-cancel' | 'reject-cancel' | 'reject-resume' | null>(null);
  const resume = useApiMutation(() => api.post(`/jobs/${job.id}/resume/approve`), { invalidate: invalidate(job), success: 'Approved. The technician can go back to the job.' });
  const kind = decisionOf(job);
  if (!kind) return null;

  const tech = job.technician?.name ?? 'The technician';
  const title =
    kind === 'cancel'
      ? `${job.cancel_requester?.name ?? tech} asked to cancel this job`
      : job.resume_requested_at
        ? `${tech} asked to go back to this job`
        : `${tech} needs approval before the next visit`;
  const detail =
    kind === 'cancel'
      ? [job.cancel_reason && `Reason: ${job.cancel_reason}`, job.cancel_requested_at && `Asked ${dateTime(job.cancel_requested_at)}.`].filter(Boolean).join(' ')
      : job.resume_request_note
        ? `“${job.resume_request_note}”`
        : job.resume_requested_at
          ? `Asked ${dateTime(job.resume_requested_at)}.`
          : 'The job was left pending and stays with them. Approve when it can go ahead.';
  const allowed = kind === 'cancel' ? can('jobs.approve_cancel') : can('jobs.approve_resume');

  return (
    <View style={{ gap: 10, padding: compact ? 0 : 14, borderRadius: radius.md, backgroundColor: compact ? undefined : kind === 'cancel' ? colors.redSoft : colors.amberSoft }}>
      {!compact && (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Icon name={kind === 'cancel' ? 'close-circle' : 'hourglass'} color={kind === 'cancel' ? colors.red : colors.amber} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>{title}</Text>
            {!!detail && <Muted>{detail}</Muted>}
          </View>
        </View>
      )}
      {allowed ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {kind === 'cancel' ? (
            <>
              <Button title="Reject" variant="secondary" size="sm" icon="close" style={{ flex: 1 }} onPress={() => setSheet('reject-cancel')} />
              <Button title="Approve & cancel" variant="danger" size="sm" icon="checkmark" style={{ flex: 1.3 }} onPress={() => setSheet('approve-cancel')} />
            </>
          ) : (
            <>
              <Button title="Not yet" variant="secondary" size="sm" icon="time-outline" style={{ flex: 1 }} onPress={() => setSheet('reject-resume')} />
              <Button title="Approve to resume" size="sm" icon="checkmark" loading={resume.isPending} style={{ flex: 1.3 }} onPress={() => resume.mutate(undefined)} />
            </>
          )}
        </View>
      ) : (
        !compact && <Muted style={{ fontSize: 12 }}>Waiting for an admin, coordinator or head engineer.</Muted>
      )}
      {sheet === 'approve-cancel' && <ApproveCancelSheet job={job} onClose={() => setSheet(null)} />}
      {(sheet === 'reject-cancel' || sheet === 'reject-resume') && <RejectSheet job={job} kind={sheet === 'reject-cancel' ? 'cancel' : 'resume'} onClose={() => setSheet(null)} />}
    </View>
  );
}

/** Closes the job as cancelled; the reason starts from the technician's. */
function ApproveCancelSheet({ job, onClose }: { job: Job; onClose: () => void }) {
  const [reason, setReason] = useState(job.cancel_reason ?? '');
  const m = useApiMutation(() => api.post(`/jobs/${job.id}/cancel/approve`, { reason: reason.trim() }), { invalidate: invalidate(job), toastValidation: false, onSuccess: onClose });
  return (
    <Sheet open onClose={onClose} title="Approve the cancellation?" footer={<Button title="Approve & cancel job" variant="danger" loading={m.isPending} disabled={!reason.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}>
      <Muted>The job closes as cancelled and the technician is told. This can’t be undone.</Muted>
      <Field label="Reason for cancelling" required error={fieldError(m.error, 'reason') ?? fieldError(m.error, 'status')}>
        <Input value={reason} onChangeText={setReason} multiline maxLength={500} placeholder="e.g. Customer has sold the unit" />
      </Field>
    </Sheet>
  );
}

/** Keeps the job: a rejected cancellation goes back to Pending; a held resume stays with the technician. Either way they're told why. */
function RejectSheet({ job, kind, onClose }: { job: Job; kind: 'cancel' | 'resume'; onClose: () => void }) {
  const [note, setNote] = useState('');
  const m = useApiMutation(() => api.post(`/jobs/${job.id}/${kind}/reject`, { note: note.trim() }), { invalidate: invalidate(job), toastValidation: false, onSuccess: onClose });
  return (
    <Sheet
      open
      onClose={onClose}
      title={kind === 'cancel' ? 'Reject the cancellation?' : 'Not ready to resume?'}
      footer={<Button title={kind === 'cancel' ? 'Reject cancellation' : 'Tell the technician'} loading={m.isPending} disabled={!note.trim()} onPress={() => m.mutate(undefined)} style={{ flex: 1 }} />}
    >
      <Muted>{kind === 'cancel' ? 'The job goes back to Pending and the technician is told why.' : 'The job stays pending with the same technician, and they’re told why.'}</Muted>
      <Field label={kind === 'cancel' ? 'Why does the job stay open?' : 'Why not yet?'} required error={fieldError(m.error, 'note') ?? fieldError(m.error, 'status')}>
        <Input value={note} onChangeText={setNote} multiline maxLength={500} placeholder={kind === 'cancel' ? 'e.g. Customer still wants the repair' : 'e.g. The part arrives on Monday'} />
      </Field>
    </Sheet>
  );
}
